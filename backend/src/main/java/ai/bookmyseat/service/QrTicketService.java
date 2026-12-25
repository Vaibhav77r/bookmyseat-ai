package ai.bookmyseat.service;

import ai.bookmyseat.entity.*;
import ai.bookmyseat.infra.MetricsService;
import ai.bookmyseat.repository.AppUserRepository;
import ai.bookmyseat.repository.TicketCheckInRepository;
import ai.bookmyseat.repository.TicketRepository;
import ai.bookmyseat.repository.TicketTransferRepository;
import ai.bookmyseat.security.SecuritySecrets;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.client.j2se.MatrixToImageWriter;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;

@Service
public class QrTicketService {
    private final byte[] secretBytes;
    private final TicketRepository ticketRepo;
    private final TicketTransferRepository transferRepo;
    private final TicketCheckInRepository checkInRepo;
    private final AppUserRepository userRepo;
    private final MetricsService metrics;

    public QrTicketService(
            SecuritySecrets secrets,
            TicketRepository ticketRepo,
            TicketTransferRepository transferRepo,
            TicketCheckInRepository checkInRepo,
            AppUserRepository userRepo,
            MetricsService metrics) {
        this.secretBytes = secrets.qrSecretBytes();
        this.ticketRepo = ticketRepo;
        this.transferRepo = transferRepo;
        this.checkInRepo = checkInRepo;
        this.userRepo = userRepo;
        this.metrics = metrics;
    }

    /** Generates compact HMAC-SHA256 signed token with NO personal information inside QR payload. */
    public String signPayload(String ticketCode, String showtimeId, String seatLabel, int nonce) {
        String raw = "{\"v\":2,\"tkt\":\"" + ticketCode + "\",\"st\":\"" + showtimeId + "\",\"seat\":\"" + seatLabel + "\",\"n\":" + nonce + "}";
        String encoded = Base64.getUrlEncoder().withoutPadding().encodeToString(raw.getBytes(StandardCharsets.UTF_8));
        String sig = hmacHex(encoded).substring(0, 24);
        return "BMS2." + encoded + "." + sig;
    }

    public boolean verifySignature(String qrPayload) {
        if (qrPayload == null || !qrPayload.startsWith("BMS2.")) return false;
        String[] parts = qrPayload.trim().split("\\.");
        if (parts.length != 3) return false;
        String expected = hmacHex(parts[1]).substring(0, 24);
        return MessageDigest.isEqual(
                parts[2].getBytes(StandardCharsets.UTF_8),
                expected.getBytes(StandardCharsets.UTF_8)
        );
    }

    public BitMatrix encodeQrMatrix(String payload, int size) {
        try {
            QRCodeWriter writer = new QRCodeWriter();
            Map<EncodeHintType, Object> hints = Map.of(EncodeHintType.MARGIN, 1);
            return writer.encode(payload, BarcodeFormat.QR_CODE, size, size, hints);
        } catch (Exception e) {
            throw new IllegalStateException("Failed to encode QR matrix", e);
        }
    }

    public String renderQrBase64Png(String payload) {
        try {
            BitMatrix matrix = encodeQrMatrix(payload, 260);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            MatrixToImageWriter.writeToStream(matrix, "PNG", out);
            return "data:image/png;base64," + Base64.getEncoder().encodeToString(out.toByteArray());
        } catch (Exception e) {
            throw new IllegalStateException("Failed to generate ZXing QR code", e);
        }
    }

    /** Requires a cryptographically signed pass (BMS2.*) for admission check-in. */
    @Transactional
    public Map<String, Object> verifyAndOptionallyCheckIn(String input, boolean checkIn, String verifier, String gate) {
        metrics.increment("bms_qr_verifications_total");
        String trimmed = input == null ? "" : input.trim();
        if (trimmed.isEmpty()) {
            return Map.of("valid", false, "status", "INVALID", "signatureVerified", false, "message", "Missing signed QR payload.");
        }

        if (checkIn && !trimmed.startsWith("BMS2.")) {
            return Map.of("valid", false, "status", "SIGNATURE_REQUIRED", "signatureVerified", false,
                    "message", "Gate check-in requires the full cryptographically signed QR pass (BMS2.*).");
        }

        boolean sigOk;
        Optional<Ticket> opt;
        if (trimmed.startsWith("BMS2.")) {
            sigOk = verifySignature(trimmed);
            if (!sigOk) {
                return Map.of("valid", false, "status", "FORGED", "signatureVerified", false,
                        "message", "Cryptographic HMAC-SHA256 signature mismatch.");
            }
            opt = checkIn ? ticketRepo.findByQrPayloadForUpdate(trimmed) : ticketRepo.findByQrPayload(trimmed);
        } else {
            opt = ticketRepo.findByTicketCodeIgnoreCase(trimmed);
            sigOk = opt.map(t -> verifySignature(t.getQrPayload())).orElse(false);
        }

        if (opt.isEmpty()) {
            return Map.of("valid", false, "status", "NOT_FOUND", "signatureVerified", sigOk,
                    "message", "Ticket record not found (or QR invalidated by transfer).");
        }

        Ticket t = opt.get();
        String resultStatus;
        String message;
        boolean valid = false;

        if ("USED".equals(t.getStatus())) {
            resultStatus = "DUPLICATE_ENTRY";
            message = "Ticket already redeemed at " + t.getCheckedInAt() + ".";
        } else if ("CANCELLED".equals(t.getStatus())) {
            resultStatus = "CANCELLED";
            message = "Ticket was cancelled and refunded.";
        } else if ("TRANSFERRED".equals(t.getStatus())) {
            resultStatus = "TRANSFERRED";
            message = "Old QR invalidated after ownership transfer.";
        } else if ("EXPIRED".equals(t.getStatus())) {
            resultStatus = "EXPIRED";
            message = "Ticket has expired.";
        } else if (t.getExpiresAt() != null && t.getExpiresAt().isBefore(Instant.now())) {
            t.setStatus("EXPIRED");
            ticketRepo.save(t);
            resultStatus = "EXPIRED";
            message = "Ticket validity window elapsed.";
        } else if (checkIn) {
            t.setStatus("USED");
            t.setCheckedInAt(Instant.now());
            ticketRepo.save(t);
            valid = true;
            resultStatus = "CHECKED_IN";
            message = "Entry approved! Ticket atomically marked USED.";
        } else {
            valid = true;
            resultStatus = "ACTIVE";
            message = "Authentic active ticket verified.";
        }

        TicketCheckIn log = new TicketCheckIn();
        log.setId("chk_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12));
        log.setTicketId(t.getId());
        log.setVerifiedBy(verifier == null ? "GateScanner" : verifier);
        log.setGateName(gate == null ? "Gate A" : gate);
        log.setResult(resultStatus);
        log.setDetails(message);
        log.setCheckedInAt(Instant.now());
        checkInRepo.save(log);

        Map<String, Object> ticketMap = new LinkedHashMap<>();
        ticketMap.put("id", t.getId());
        ticketMap.put("ticketCode", t.getTicketCode());
        ticketMap.put("seatLabel", t.getSeatLabel());
        ticketMap.put("zone", t.getZone());
        ticketMap.put("status", t.getStatus());
        ticketMap.put("checkedInAt", t.getCheckedInAt());

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("valid", valid);
        out.put("status", resultStatus);
        out.put("signatureVerified", sigOk);
        out.put("message", message);
        out.put("ticket", ticketMap);
        return out;
    }

    @Transactional
    public Map<String, Object> transferTicket(String ticketId, String requesterUserId, String targetEmail) {
        Ticket t = ticketRepo.findByIdForUpdate(ticketId)
                .orElseThrow(() -> new NoSuchElementException("Ticket not found."));

        if (!t.getOwnerUserId().equals(requesterUserId)) {
            throw new SecurityException("Unauthorized: only the current ticket owner can transfer this ticket.");
        }
        if (!"ACTIVE".equals(t.getStatus())) {
            throw new IllegalStateException("Only ACTIVE tickets can be transferred (current status: " + t.getStatus() + ").");
        }
        String normalizedEmail = targetEmail == null ? "" : targetEmail.trim().toLowerCase(Locale.ROOT);
        if (normalizedEmail.isEmpty()) {
            throw new IllegalArgumentException("Recipient email is required.");
        }
        var recipient = userRepo.findByEmailIgnoreCase(normalizedEmail)
                .orElseThrow(() -> new NoSuchElementException("Recipient account not found."));
        if (recipient.getId().equals(requesterUserId)) {
            throw new IllegalArgumentException("Cannot transfer a ticket to yourself.");
        }

        String oldPayload = t.getQrPayload();
        int nonce = Math.abs(UUID.randomUUID().hashCode() % 1_000_000) + 2;
        String newPayload = signPayload(t.getTicketCode(), t.getShowtimeId(), t.getSeatLabel(), nonce);

        t.setOwnerUserId(recipient.getId());
        t.setQrPayload(newPayload);
        t.setTransferredAt(Instant.now());
        t.setStatus("ACTIVE");
        ticketRepo.save(t);

        TicketTransfer transfer = new TicketTransfer();
        transfer.setId("trf_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12));
        transfer.setTicketId(t.getId());
        transfer.setFromUserId(requesterUserId);
        transfer.setToUserId(recipient.getId());
        transfer.setPreviousQrPayload(oldPayload);
        transfer.setNewQrPayload(newPayload);
        transfer.setStatus("COMPLETED");
        transfer.setCreatedAt(Instant.now());
        transferRepo.save(transfer);

        return Map.of(
                "transferId", transfer.getId(),
                "ticketId", t.getId(),
                "newOwnerEmail", recipient.getEmail(),
                "previousQrInvalidated", true
        );
    }

    private String hmacHex(String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secretBytes, "HmacSHA256"));
            byte[] raw = mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(raw.length * 2);
            for (byte b : raw) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) {
            throw new IllegalStateException("HMAC signing failure", e);
        }
    }
}

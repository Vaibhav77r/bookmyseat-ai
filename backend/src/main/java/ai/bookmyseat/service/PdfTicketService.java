package ai.bookmyseat.service;

import ai.bookmyseat.entity.*;
import com.google.zxing.common.BitMatrix;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Pure-Java PDF 1.4 ticket renderer with vector ZXing QR code rectangles (crisp at any zoom).
 * Includes event, venue, showtime, seat, category, price, ticket code, and explicit non-live labeling.
 */
@Service
public class PdfTicketService {
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final DateTimeFormatter SHOW_FMT = DateTimeFormatter.ofPattern("EEE, dd MMM yyyy · hh:mm a 'IST'", Locale.ENGLISH);

    private final QrTicketService qrService;

    public PdfTicketService(QrTicketService qrService) {
        this.qrService = qrService;
    }

    public byte[] renderTicketPdf(Ticket ticket, Booking booking, EventEntity event, Showtime showtime, Venue venue) {
        String providerMode = booking != null && booking.getProviderMode() != null
                ? booking.getProviderMode().toUpperCase(Locale.ROOT)
                : "LEGACY";
        boolean isLive = "LIVE".equals(providerMode);
        String title = event != null ? event.getTitle() : "BookMySeat AI Event";
        String venueName = venue != null ? venue.getName() + ", " + venue.getCity() : "Venue";
        String screen = showtime != null ? showtime.getScreenName() + " · " + showtime.getFormat() : "";
        String startText = showtime != null && showtime.getStartTime() != null
                ? SHOW_FMT.format(showtime.getStartTime().atZone(IST))
                : "Scheduled Show";

        StringBuilder stream = new StringBuilder();
        // Dark cinema header card on crisp A4 ticket sheet (595 x 842 pt)
        stream.append("0.043 0.043 0.063 rg 36 520 523 286 re f\n"); // #0b0b10 header panel
        stream.append("1.000 0.337 0.396 rg 36 798 523 8 re f\n");   // #ff5665 accent bar

        // Brand & mode badge
        appendText(stream, "F2", 18, 56, 766, 0.980, 0.976, 0.988, "BOOKMYSEAT AI  |  DIGITAL PASS");
        if (!isLive) {
            String badge = "DEMO".equals(providerMode)
                    ? "DEMO SIMULATION - NO REAL CHARGE"
                    : "TEST".equals(providerMode)
                    ? "TEST SANDBOX - NO REAL CHARGE"
                    : providerMode + " RECORD - NOT FOR LIVE ADMISSION";
            stream.append("1.000 0.337 0.396 rg 56 734 300 20 re f\n");
            appendText(stream, "F2", 10, 64, 740, 1.0, 1.0, 1.0, badge);
        } else {
            appendText(stream, "F2", 10, 56, 740, 0.45, 0.90, 0.60, "VERIFIED LIVE ADMISSION PASS");
        }

        // Event & show details
        appendText(stream, "F2", 22, 56, 696, 0.980, 0.976, 0.988, clip(title, 44));
        appendText(stream, "F1", 12, 56, 668, 0.72, 0.72, 0.78, clip(venueName, 64));
        appendText(stream, "F1", 11, 56, 648, 0.72, 0.72, 0.78, clip(screen, 64));
        appendText(stream, "F2", 12, 56, 624, 0.980, 0.976, 0.988, startText);

        // Divider
        stream.append("0.169 0.169 0.216 RG 1 w 56 604 m 539 604 l S\n");

        // Seat & price grid
        appendText(stream, "F1", 9, 56, 584, 0.667, 0.667, 0.729, "SEAT");
        appendText(stream, "F2", 20, 56, 560, 0.980, 0.976, 0.988, ticket.getSeatLabel());

        appendText(stream, "F1", 9, 170, 584, 0.667, 0.667, 0.729, "CATEGORY");
        appendText(stream, "F2", 14, 170, 562, 0.980, 0.976, 0.988, clip(ticket.getZone(), 20));

        appendText(stream, "F1", 9, 320, 584, 0.667, 0.667, 0.729, "SEAT PRICE");
        appendText(stream, "F2", 14, 320, 562, 0.980, 0.976, 0.988, "INR " + ticket.getSeatPrice());

        appendText(stream, "F1", 9, 430, 584, 0.667, 0.667, 0.729, "STATUS");
        appendText(stream, "F2", 14, 430, 562, 0.980, 0.976, 0.988, ticket.getStatus());

        appendText(stream, "F1", 10, 56, 535, 0.667, 0.667, 0.729,
                "Booking Ref: " + (booking != null ? booking.getBookingRef() : "N/A")
                        + "    |    Ticket Code: " + ticket.getTicketCode());

        // Crisp white QR frame + vector ZXing modules
        stream.append("0.96 0.96 0.98 rg 192 248 211 235 re f\n");
        stream.append("0.169 0.169 0.216 RG 1 w 192 248 211 235 re S\n");
        BitMatrix matrix = qrService.encodeQrMatrix(ticket.getQrPayload(), 41);
        int w = matrix.getWidth();
        int h = matrix.getHeight();
        double qrBox = 180.0;
        double cell = qrBox / w;
        double originX = 207.5;
        double originY = 278.0;
        stream.append("0 0 0 rg\n");
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                if (matrix.get(x, y)) {
                    double px = originX + x * cell;
                    double py = originY + (h - 1 - y) * cell;
                    stream.append(String.format(Locale.ROOT, "%.2f %.2f %.2f %.2f re f\n", px, py, cell + 0.08, cell + 0.08));
                }
            }
        }
        appendText(stream, "F2", 10, 224, 260, 0.08, 0.08, 0.12, "Present this signed QR at entry");
        appendText(stream, "F1", 9, 56, 206, 0.28, 0.28, 0.34,
                "Anti-counterfeit notice: QR payload is HMAC-SHA256 signed and contains no personal contact information.");
        appendText(stream, "F1", 9, 56, 190, 0.28, 0.28, 0.34,
                "Transferring this ticket rotates the QR signature and immediately invalidates this copy.");

        return assemblePdf(stream.toString().getBytes(StandardCharsets.ISO_8859_1));
    }

    private void appendText(StringBuilder sb, String font, int size, double x, double y,
                            double r, double g, double b, String text) {
        sb.append(String.format(Locale.ROOT, "BT %.3f %.3f %.3f rg /%s %d Tf %.2f %.2f Td (%s) Tj ET\n",
                r, g, b, font, size, x, y, escapePdf(text)));
    }

    private String escapePdf(String s) {
        if (s == null) return "";
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '\\' || c == '(' || c == ')') {
                out.append('\\').append(c);
            } else if (c >= 32 && c <= 126) {
                out.append(c);
            } else if (c == '·') {
                out.append('-');
            } else if (c == '₹') {
                out.append("INR ");
            } else {
                out.append(' ');
            }
        }
        return out.toString();
    }

    private String clip(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max - 3) + "...";
    }

    private byte[] assemblePdf(byte[] contentBytes) {
        List<byte[]> objects = new ArrayList<>();
        objects.add("<< /Type /Catalog /Pages 2 0 R >>".getBytes(StandardCharsets.ISO_8859_1));
        objects.add("<< /Type /Pages /Kids [3 0 R] /Count 1 >>".getBytes(StandardCharsets.ISO_8859_1));
        objects.add("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>".getBytes(StandardCharsets.ISO_8859_1));
        objects.add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".getBytes(StandardCharsets.ISO_8859_1));
        objects.add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>".getBytes(StandardCharsets.ISO_8859_1));
        ByteArrayOutputStream obj6 = new ByteArrayOutputStream();
        try {
            obj6.write(("<< /Length " + contentBytes.length + " >>\nstream\n").getBytes(StandardCharsets.ISO_8859_1));
            obj6.write(contentBytes);
            obj6.write("\nendstream".getBytes(StandardCharsets.ISO_8859_1));
        } catch (Exception e) {
            throw new IllegalStateException("PDF stream assembly failed", e);
        }
        objects.add(obj6.toByteArray());

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        List<Integer> offsets = new ArrayList<>();
        try {
            out.write("%PDF-1.4\n".getBytes(StandardCharsets.ISO_8859_1));
            for (int i = 0; i < objects.size(); i++) {
                offsets.add(out.size());
                out.write(((i + 1) + " 0 obj\n").getBytes(StandardCharsets.ISO_8859_1));
                out.write(objects.get(i));
                out.write("\nendobj\n".getBytes(StandardCharsets.ISO_8859_1));
            }
            int xrefPos = out.size();
            out.write(("xref\n0 " + (objects.size() + 1) + "\n").getBytes(StandardCharsets.ISO_8859_1));
            out.write("0000000000 65535 f \n".getBytes(StandardCharsets.ISO_8859_1));
            for (int off : offsets) {
                out.write(String.format(Locale.ROOT, "%010d 00000 n \n", off).getBytes(StandardCharsets.ISO_8859_1));
            }
            out.write(("trailer\n<< /Size " + (objects.size() + 1) + " /Root 1 0 R >>\nstartxref\n" + xrefPos + "\n%%EOF\n")
                    .getBytes(StandardCharsets.ISO_8859_1));
            return out.toByteArray();
        } catch (Exception e) {
            throw new IllegalStateException("PDF serialization failed", e);
        }
    }
}

package ai.bookmyseat.service;

import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import org.json.JSONObject;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.*;

/**
 * Authenticated server-side Razorpay Standard Checkout integration.
 * Enforces explicit modes: DEMO (local only), DISABLED (prod without keys), TEST, and LIVE.
 * Rejects partial, placeholder, or mismatched credentials at startup.
 */
@Service
public class PaymentGatewayService {
    public enum Mode { DEMO, DISABLED, TEST, LIVE }

    private final Mode mode;
    private final String keyId;
    private final String keySecret;
    private final String webhookSecret;
    private final String apiBaseUrl;
    private final HttpClient http;

    public PaymentGatewayService(
            @Value("${app.razorpay.key-id:}") String rawKeyId,
            @Value("${app.razorpay.key-secret:}") String rawKeySecret,
            @Value("${app.razorpay.webhook-secret:}") String rawWebhookSecret,
            @Value("${app.razorpay.payments-live:false}") boolean paymentsLive,
            @Value("${app.razorpay.api-base-url:https://api.razorpay.com}") String apiBaseUrl,
            Environment env) {
        String kid = clean(rawKeyId);
        String ksec = clean(rawKeySecret);
        String wsec = clean(rawWebhookSecret);
        boolean isProd = env.acceptsProfiles(Profiles.of("prod", "cloud"));
        boolean isLocal = env.acceptsProfiles(Profiles.of("local")) && !isProd;

        boolean anySet = !kid.isEmpty() || !ksec.isEmpty() || !wsec.isEmpty();
        if (!anySet) {
            if (paymentsLive) {
                throw new IllegalStateException("PAYMENTS_LIVE=true requires matching Razorpay live credentials.");
            }
            this.mode = isLocal ? Mode.DEMO : Mode.DISABLED;
            this.keyId = "";
            this.keySecret = "";
            this.webhookSecret = "";
        } else {
            if (kid.isEmpty() || ksec.isEmpty() || wsec.isEmpty()) {
                throw new IllegalStateException("Partial Razorpay configuration rejected: provide RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET together.");
            }
            if (isPlaceholder(kid) || isPlaceholder(ksec) || isPlaceholder(wsec)) {
                throw new IllegalStateException("Razorpay credentials contain placeholder values.");
            }
            if (MessageDigest.isEqual(ksec.getBytes(StandardCharsets.UTF_8), wsec.getBytes(StandardCharsets.UTF_8))) {
                throw new IllegalStateException("RAZORPAY_WEBHOOK_SECRET must be independent from RAZORPAY_KEY_SECRET.");
            }
            if (kid.startsWith("rzp_live_")) {
                if (!isProd || !paymentsLive) {
                    throw new IllegalStateException("Live Razorpay keys are only permitted with prod/cloud profile and PAYMENTS_LIVE=true.");
                }
                this.mode = Mode.LIVE;
            } else if (kid.startsWith("rzp_test_")) {
                if (paymentsLive) {
                    throw new IllegalStateException("PAYMENTS_LIVE=true cannot be combined with a rzp_test_ key ID.");
                }
                this.mode = Mode.TEST;
            } else {
                throw new IllegalStateException("Invalid RAZORPAY_KEY_ID prefix: expected rzp_test_ or rzp_live_.");
            }
            this.keyId = kid;
            this.keySecret = ksec;
            this.webhookSecret = wsec;
        }

        String normalizedBase = apiBaseUrl == null || apiBaseUrl.isBlank()
                ? "https://api.razorpay.com"
                : apiBaseUrl.trim().replaceAll("/+$", "");
        this.apiBaseUrl = normalizedBase;
        this.http = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .build();
    }

    public Mode getMode() {
        return mode;
    }

    public String mode() {
        return mode.name();
    }

    public boolean isLiveConfigured() {
        return mode == Mode.TEST || mode == Mode.LIVE;
    }

    public boolean isDemoMode() {
        return mode == Mode.DEMO;
    }

    public boolean isDisabled() {
        return mode == Mode.DISABLED;
    }

    public String getPublicKeyId() {
        return isLiveConfigured() ? keyId : "";
    }

    public Map<String, Object> publicConfig() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("mode", mode.name());
        m.put("enabled", mode == Mode.TEST || mode == Mode.LIVE || mode == Mode.DEMO);
        m.put("providerConfigured", isLiveConfigured());
        m.put("razorpayKeyId", getPublicKeyId());
        m.put("liveChargesEnabled", mode == Mode.LIVE);
        return m;
    }

    /** Creates an order in integer INR converted to paise at the provider boundary and verifies the returned fields. */
    @CircuitBreaker(name = "paymentGateway")
    public Map<String, Object> createOrder(String bookingRef, int amountInr) {
        if (mode == Mode.DISABLED) {
            throw new IllegalStateException("Online payments are currently disabled on this environment.");
        }
        int expectedPaise = Math.multiplyExact(amountInr, 100);
        if (mode == Mode.DEMO) {
            return Map.of(
                    "orderId", "order_demo_" + UUID.randomUUID().toString().replace("-", "").substring(0, 14),
                    "mode", Mode.DEMO.name(),
                    "amountInr", amountInr,
                    "amountPaise", expectedPaise,
                    "currency", "INR",
                    "keyId", ""
            );
        }
        try {
            JSONObject payload = new JSONObject();
            payload.put("amount", expectedPaise);
            payload.put("currency", "INR");
            payload.put("receipt", bookingRef);
            payload.put("payment_capture", 1);

            HttpResponse<String> res = sendPost("/v1/orders", payload.toString());
            if (res.statusCode() < 200 || res.statusCode() >= 300) {
                throw new IllegalStateException("Payment provider rejected order creation (HTTP " + res.statusCode() + ").");
            }
            JSONObject obj = new JSONObject(res.body());
            String orderId = obj.optString("id", "");
            int returnedAmount = obj.optInt("amount", -1);
            String returnedCurrency = obj.optString("currency", "");
            String returnedReceipt = obj.optString("receipt", "");
            if (orderId.isBlank() || returnedAmount != expectedPaise
                    || !"INR".equalsIgnoreCase(returnedCurrency)
                    || !bookingRef.equals(returnedReceipt)) {
                throw new IllegalStateException("Payment provider returned mismatched order parameters.");
            }
            return Map.of(
                    "orderId", orderId,
                    "mode", mode.name(),
                    "amountInr", amountInr,
                    "amountPaise", returnedAmount,
                    "currency", "INR",
                    "keyId", keyId
            );
        } catch (IllegalStateException ex) {
            throw ex;
        } catch (Exception e) {
            throw new IllegalStateException("Payment provider unavailable during order creation.", e);
        }
    }

    /** Server-side verification fetch: GET /v1/payments/{paymentId} validating amount, currency, order ID and capture status. */
    @CircuitBreaker(name = "paymentGateway")
    public Map<String, Object> fetchPayment(String paymentId) {
        if (!isLiveConfigured()) {
            throw new IllegalStateException("Provider payment fetch is unavailable in mode " + mode.name());
        }
        try {
            HttpResponse<String> res = sendGet("/v1/payments/" + paymentId.trim());
            if (res.statusCode() < 200 || res.statusCode() >= 300) {
                throw new IllegalStateException("Payment provider returned HTTP " + res.statusCode() + " for payment lookup.");
            }
            JSONObject obj = new JSONObject(res.body());
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("id", obj.optString("id", ""));
            out.put("orderId", obj.optString("order_id", ""));
            out.put("amount", obj.optInt("amount", -1));
            out.put("currency", obj.optString("currency", ""));
            out.put("status", obj.optString("status", ""));
            out.put("method", obj.optString("method", "RAZORPAY"));
            return out;
        } catch (IllegalStateException ex) {
            throw ex;
        } catch (Exception e) {
            throw new IllegalStateException("Payment provider unavailable during verification lookup.", e);
        }
    }

    /** Executes an authenticated refund request. In DEMO mode returns a labeled simulated refund. */
    @CircuitBreaker(name = "paymentGateway")
    public Map<String, Object> createRefund(String paymentId, int amountInr, String bookingRef) {
        if (mode == Mode.DISABLED) {
            throw new IllegalStateException("Payment provider is disabled; refund queued for manual review.");
        }
        int amountPaise = Math.multiplyExact(amountInr, 100);
        if (mode == Mode.DEMO) {
            return Map.of(
                    "refundId", "rfnd_demo_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12),
                    "status", "processed",
                    "amountInr", amountInr,
                    "providerMode", Mode.DEMO.name()
            );
        }
        try {
            JSONObject req = new JSONObject();
            req.put("amount", amountPaise);
            req.put("notes", new JSONObject().put("bookingRef", bookingRef));
            HttpResponse<String> res = sendPost("/v1/payments/" + paymentId.trim() + "/refund", req.toString());
            if (res.statusCode() < 200 || res.statusCode() >= 300) {
                throw new IllegalStateException("Refund rejected by provider (HTTP " + res.statusCode() + ").");
            }
            JSONObject obj = new JSONObject(res.body());
            String refundId = obj.optString("id", "");
            if (refundId.isBlank()) {
                throw new IllegalStateException("Refund response missing refund identifier.");
            }
            return Map.of(
                    "refundId", refundId,
                    "status", obj.optString("status", "pending"),
                    "amountInr", amountInr,
                    "providerMode", mode.name()
            );
        } catch (IllegalStateException ex) {
            throw ex;
        } catch (Exception e) {
            throw new IllegalStateException("Payment provider unavailable during refund.", e);
        }
    }

    /** Official Razorpay Checkout HMAC-SHA256 verification: HMAC_SHA256(orderId + "|" + paymentId, keySecret). */
    public boolean verifyCheckoutSignature(String orderId, String paymentId, String signature) {
        if (!isLiveConfigured() || orderId == null || paymentId == null || signature == null || signature.isBlank()) {
            return false;
        }
        String payload = orderId.trim() + "|" + paymentId.trim();
        return verifyHmac(payload.getBytes(StandardCharsets.UTF_8), signature.trim(), keySecret);
    }

    /** Independent verification over the exact raw HTTP webhook request bytes. */
    public boolean verifyWebhookSignature(byte[] rawBody, String providedSignature) {
        if (!isLiveConfigured() || rawBody == null || providedSignature == null || providedSignature.isBlank()) {
            return false;
        }
        return verifyHmac(rawBody, providedSignature.trim(), webhookSecret);
    }

    private HttpResponse<String> sendPost(String path, String jsonBody) throws Exception {
        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(apiBaseUrl + path))
                .timeout(Duration.ofSeconds(8))
                .header("Authorization", basicAuthHeader())
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(jsonBody, StandardCharsets.UTF_8))
                .build();
        return http.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
    }

    private HttpResponse<String> sendGet(String path) throws Exception {
        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(apiBaseUrl + path))
                .timeout(Duration.ofSeconds(8))
                .header("Authorization", basicAuthHeader())
                .GET()
                .build();
        return http.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
    }

    private String basicAuthHeader() {
        String creds = keyId + ":" + keySecret;
        return "Basic " + Base64.getEncoder().encodeToString(creds.getBytes(StandardCharsets.UTF_8));
    }

    private boolean verifyHmac(byte[] payload, String providedHex, String secret) {
        String expected = computeHmacHex(payload, secret);
        return MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.UTF_8),
                providedHex.toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8)
        );
    }

    private String computeHmacHex(byte[] payload, String secret) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] raw = mac.doFinal(payload);
            StringBuilder sb = new StringBuilder(raw.length * 2);
            for (byte b : raw) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) {
            throw new IllegalStateException("HMAC calculation failed", e);
        }
    }

    private String clean(String v) {
        return v == null ? "" : v.trim();
    }

    private boolean isPlaceholder(String v) {
        String lower = v.toLowerCase(Locale.ROOT);
        return lower.contains("your_key_id") || lower.contains("your_razorpay") || lower.contains("change-me") || lower.contains("replace-with");
    }
}

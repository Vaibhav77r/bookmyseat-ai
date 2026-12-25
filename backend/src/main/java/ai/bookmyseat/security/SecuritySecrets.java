package ai.bookmyseat.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Locale;

/**
 * Resolves and validates independent cryptographic signing secrets for JWTs and QR tickets.
 * Fails fast in non-local/production profiles if secrets are missing, weak, equal, or placeholders.
 */
@Component
public class SecuritySecrets {
    private static final SecureRandom RNG = new SecureRandom();
    private final byte[] jwtSecretBytes;
    private final byte[] qrSecretBytes;
    private final boolean localOnly;

    public SecuritySecrets(
            @Value("${app.jwt.secret:}") String jwtSecret,
            @Value("${app.qr.secret:}") String qrSecret,
            Environment env) {
        boolean isProd = env.acceptsProfiles(Profiles.of("prod", "cloud"));
        boolean isLocal = env.acceptsProfiles(Profiles.of("local")) && !isProd;
        this.localOnly = isLocal;

        String resolvedJwt = resolve("JWT_SECRET", jwtSecret, isLocal);
        String resolvedQr = resolve("QR_SECRET", qrSecret, isLocal);

        byte[] jBytes = resolvedJwt.getBytes(StandardCharsets.UTF_8);
        byte[] qBytes = resolvedQr.getBytes(StandardCharsets.UTF_8);

        if (MessageDigest.isEqual(jBytes, qBytes)) {
            throw new IllegalStateException("JWT_SECRET and QR_SECRET must be independent distinct values.");
        }
        if (jBytes.length < 32 || qBytes.length < 32) {
            throw new IllegalStateException("JWT_SECRET and QR_SECRET must each be at least 32 UTF-8 bytes.");
        }
        this.jwtSecretBytes = jBytes;
        this.qrSecretBytes = qBytes;
    }

    private String resolve(String name, String supplied, boolean allowEphemeral) {
        String trimmed = supplied == null ? "" : supplied.trim();
        if (!trimmed.isEmpty()) {
            if (isWeakOrPlaceholder(trimmed)) {
                throw new IllegalStateException(name + " contains a placeholder or insecure default value.");
            }
            return trimmed;
        }
        if (!allowEphemeral) {
            throw new IllegalStateException(name + " is required outside the local profile (minimum 32 random bytes).");
        }
        byte[] buf = new byte[48];
        RNG.nextBytes(buf);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(buf);
    }

    private boolean isWeakOrPlaceholder(String value) {
        String lower = value.toLowerCase(Locale.ROOT);
        return lower.contains("change-me")
                || lower.contains("replace-with")
                || lower.contains("your_secret")
                || lower.contains("your-secret")
                || lower.contains("dev-secret")
                || lower.contains("default-secret")
                || lower.contains("bookmyseat-local-dev");
    }

    public byte[] jwtSecretBytes() {
        return jwtSecretBytes.clone();
    }

    public byte[] qrSecretBytes() {
        return qrSecretBytes.clone();
    }

    public boolean isLocalOnly() {
        return localOnly;
    }
}

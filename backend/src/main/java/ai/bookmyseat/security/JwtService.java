package ai.bookmyseat.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.util.Date;

@Service
public class JwtService {
    private static final long MAX_EXPIRATION_MS = 3_600_000L; // 1 hour hard cap

    private final SecretKey key;
    private final long expirationMs;

    public JwtService(
            SecuritySecrets secrets,
            @Value("${app.jwt.expiration-ms:3600000}") long expirationMs) {
        this.key = Keys.hmacShaKeyFor(secrets.jwtSecretBytes());
        this.expirationMs = (expirationMs > 0 && expirationMs <= MAX_EXPIRATION_MS)
                ? expirationMs
                : MAX_EXPIRATION_MS;
    }

    public String generateToken(String userId, String email, String role, String name) {
        long now = System.currentTimeMillis();
        return Jwts.builder()
                .subject(userId)
                .claim("email", email)
                .claim("role", role)
                .claim("name", name)
                .issuedAt(new Date(now))
                .expiration(new Date(now + expirationMs))
                .signWith(key)
                .compact();
    }

    public Claims parseToken(String token) {
        return Jwts.parser()
                .verifyWith(key)
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }

    public long getExpirationMs() {
        return expirationMs;
    }
}

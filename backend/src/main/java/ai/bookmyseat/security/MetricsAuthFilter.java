package ai.bookmyseat.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;

/**
 * Allows Prometheus scraper access to /actuator/prometheus using a dedicated METRICS_TOKEN bearer secret
 * without granting general ADMIN API permissions.
 */
@Component
public class MetricsAuthFilter extends OncePerRequestFilter {
    private final byte[] metricsTokenBytes;

    public MetricsAuthFilter(@Value("${app.metrics-token:}") String metricsToken) {
        String trimmed = metricsToken == null ? "" : metricsToken.trim();
        this.metricsTokenBytes = trimmed.isEmpty() ? null : trimmed.getBytes(StandardCharsets.UTF_8);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        if ("/actuator/prometheus".equals(req.getRequestURI())
                && SecurityContextHolder.getContext().getAuthentication() == null
                && metricsTokenBytes != null) {
            String header = req.getHeader("Authorization");
            if (header != null && header.startsWith("Bearer ")) {
                byte[] supplied = header.substring(7).trim().getBytes(StandardCharsets.UTF_8);
                if (MessageDigest.isEqual(metricsTokenBytes, supplied)) {
                    var auth = new UsernamePasswordAuthenticationToken(
                            "metrics-scraper",
                            null,
                            List.of(new SimpleGrantedAuthority("ROLE_METRICS"))
                    );
                    SecurityContextHolder.getContext().setAuthentication(auth);
                }
            }
        }
        chain.doFilter(req, res);
    }
}

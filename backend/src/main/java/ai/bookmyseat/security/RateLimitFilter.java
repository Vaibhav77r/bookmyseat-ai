package ai.bookmyseat.security;

import ai.bookmyseat.infra.DistributedStore;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Duration;

@Component
public class RateLimitFilter extends OncePerRequestFilter {
    private final DistributedStore store;
    private final int loginLimit;
    private final int bookingLimit;
    private final int paymentLimit;
    private final int searchLimit;
    private final int verifyLimit;
    private final boolean trustProxyHeaders;

    public RateLimitFilter(
            DistributedStore store,
            @Value("${app.rate-limit.login-per-min:30}") int loginLimit,
            @Value("${app.rate-limit.booking-per-min:60}") int bookingLimit,
            @Value("${app.rate-limit.payment-per-min:40}") int paymentLimit,
            @Value("${app.rate-limit.search-per-min:90}") int searchLimit,
            @Value("${app.rate-limit.verify-per-min:60}") int verifyLimit,
            @Value("${app.trust-proxy-headers:false}") boolean trustProxyHeaders) {
        this.store = store;
        this.loginLimit = loginLimit;
        this.bookingLimit = bookingLimit;
        this.paymentLimit = paymentLimit;
        this.searchLimit = searchLimit;
        this.verifyLimit = verifyLimit;
        this.trustProxyHeaders = trustProxyHeaders;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        String path = req.getRequestURI();
        // Signed provider webhooks are verified cryptographically and handled separately so retries are never dropped.
        if ("/api/v1/payments/webhook".equals(path)) {
            chain.doFilter(req, res);
            return;
        }
        String clientIp = resolveClientIp(req);
        int limit = -1;
        String bucket = null;

        if (path.startsWith("/api/v1/auth/login") || path.startsWith("/api/v1/auth/register")
                || path.startsWith("/api/v1/auth/demo-login")) {
            limit = loginLimit;
            bucket = "rl:login:" + clientIp;
        } else if (path.startsWith("/api/v1/bookings") || path.startsWith("/api/v1/seats/lock")) {
            limit = bookingLimit;
            bucket = "rl:book:" + clientIp;
        } else if (path.startsWith("/api/v1/payments")) {
            limit = paymentLimit;
            bucket = "rl:pay:" + clientIp;
        } else if (path.startsWith("/api/v1/ai/search") || path.startsWith("/api/v1/events")) {
            limit = searchLimit;
            bucket = "rl:search:" + clientIp;
        } else if (path.startsWith("/api/v1/tickets/verify")) {
            limit = verifyLimit;
            bucket = "rl:verify:" + clientIp;
        }

        if (bucket != null && !store.allowRateLimit(bucket, limit, Duration.ofMinutes(1))) {
            res.setStatus(429);
            res.setContentType("application/json");
            res.setHeader("Retry-After", "60");
            res.getWriter().write("{\"error\":\"Rate limit exceeded. Please retry shortly.\"}");
            return;
        }
        chain.doFilter(req, res);
    }

    private String resolveClientIp(HttpServletRequest req) {
        if (trustProxyHeaders) {
            String fwd = req.getHeader("X-Forwarded-For");
            if (fwd != null && !fwd.isBlank()) {
                int comma = fwd.indexOf(',');
                String first = (comma > 0 ? fwd.substring(0, comma) : fwd).trim();
                if (!first.isEmpty() && first.length() <= 64) {
                    return first;
                }
            }
            String realIp = req.getHeader("X-Real-IP");
            if (realIp != null && !realIp.isBlank() && realIp.trim().length() <= 64) {
                return realIp.trim();
            }
        }
        return req.getRemoteAddr();
    }
}

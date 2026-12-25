package ai.bookmyseat.config;

import ai.bookmyseat.security.JwtAuthFilter;
import ai.bookmyseat.security.MetricsAuthFilter;
import ai.bookmyseat.security.RateLimitFilter;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.Arrays;
import java.util.List;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {
    private final JwtAuthFilter jwtAuthFilter;
    private final MetricsAuthFilter metricsAuthFilter;
    private final RateLimitFilter rateLimitFilter;
    private final List<String> allowedOrigins;
    private final boolean localOnly;

    public SecurityConfig(
            JwtAuthFilter jwtAuthFilter,
            MetricsAuthFilter metricsAuthFilter,
            RateLimitFilter rateLimitFilter,
            @Value("${app.origins:http://localhost:3000,http://127.0.0.1:3000}") String origins,
            Environment env) {
        this.jwtAuthFilter = jwtAuthFilter;
        this.metricsAuthFilter = metricsAuthFilter;
        this.rateLimitFilter = rateLimitFilter;
        this.allowedOrigins = Arrays.stream(origins.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList();
        this.localOnly = env.acceptsProfiles(Profiles.of("local"))
                && !env.acceptsProfiles(Profiles.of("prod", "cloud"));
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
            // CSRF is disabled intentionally: this API is strictly stateless and authenticates
            // requests solely via explicit Authorization: Bearer JWT headers (never cookies).
            .csrf(csrf -> csrf.disable())
            .cors(cors -> cors.configurationSource(corsConfigurationSource()))
            .sessionManagement(sm -> sm.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .headers(headers -> headers
                .contentTypeOptions(c -> {})
                .frameOptions(f -> f.deny())
                .referrerPolicy(r -> r.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN))
                .permissionsPolicyHeader(p -> p.policy("camera=(self), microphone=(), geolocation=()"))
                .contentSecurityPolicy(csp -> csp.policyDirectives(
                    "default-src 'self'; img-src 'self' data: https:; frame-ancestors 'none'; base-uri 'self'"
                ))
            )
            .exceptionHandling(eh -> eh
                .authenticationEntryPoint((req, res, ex) -> {
                    res.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                    res.setContentType("application/json");
                    res.getWriter().write("{\"error\":\"Authentication required.\"}");
                })
                .accessDeniedHandler((req, res, ex) -> {
                    res.setStatus(HttpServletResponse.SC_FORBIDDEN);
                    res.setContentType("application/json");
                    res.getWriter().write("{\"error\":\"You do not have permission to perform this action.\"}");
                })
            )
            .authorizeHttpRequests(auth -> {
                auth.requestMatchers(HttpMethod.OPTIONS, "/**").permitAll();
                // Public catalog, search, demand, and payment config
                auth.requestMatchers(HttpMethod.GET,
                    "/api/v1/events",
                    "/api/v1/events/*",
                    "/api/v1/events/*/seats",
                    "/api/v1/events/*/reviews",
                    "/api/v1/showtimes/*/smart-seats",
                    "/api/v1/ai/search",
                    "/api/v1/ai/recommendations",
                    "/api/v1/ai/demand-prediction",
                    "/api/v1/flash-sales",
                    "/api/v1/payments/config"
                ).permitAll();

                // Auth public endpoints (demo routes are additionally gated inside AuthController)
                auth.requestMatchers(HttpMethod.POST, "/api/v1/auth/login", "/api/v1/auth/register", "/api/v1/auth/logout").permitAll();
                if (localOnly) {
                    auth.requestMatchers(HttpMethod.GET, "/api/v1/auth/demo-accounts").permitAll();
                    auth.requestMatchers(HttpMethod.POST, "/api/v1/auth/demo-login").permitAll();
                    auth.requestMatchers("/swagger-ui/**", "/swagger-ui.html", "/v3/api-docs/**").permitAll();
                } else {
                    auth.requestMatchers("/api/v1/auth/demo-accounts", "/api/v1/auth/demo-login",
                            "/swagger-ui/**", "/swagger-ui.html", "/v3/api-docs/**").denyAll();
                }

                // Signed provider webhook & public health probes / public inventory WebSocket
                auth.requestMatchers(HttpMethod.POST, "/api/v1/payments/webhook").permitAll();
                auth.requestMatchers(HttpMethod.GET, "/actuator/health", "/actuator/health/liveness", "/actuator/health/readiness").permitAll();
                auth.requestMatchers("/ws/live").permitAll();

                // Prometheus metrics: dedicated METRICS_TOKEN or ADMIN role
                auth.requestMatchers("/actuator/prometheus").hasAnyRole("METRICS", "ADMIN");
                auth.requestMatchers("/actuator/**").hasRole("ADMIN");

                // Staff routes
                auth.requestMatchers(HttpMethod.POST, "/api/v1/tickets/verify").hasAnyRole("ORGANIZER", "ADMIN");
                auth.requestMatchers("/api/v1/organizer/**").hasAnyRole("ORGANIZER", "ADMIN");

                // Administrator routes
                auth.requestMatchers("/api/v1/admin/**").hasRole("ADMIN");
                auth.requestMatchers(HttpMethod.POST, "/api/v1/integrations/tmdb/sync").hasRole("ADMIN");
                auth.requestMatchers(HttpMethod.GET, "/api/v1/integrations/status").hasRole("ADMIN");
                auth.requestMatchers(HttpMethod.GET, "/api/v1/system/health").hasRole("ADMIN");
                auth.requestMatchers(HttpMethod.POST, "/api/v1/waitlist/showtime/*/promote").hasRole("ADMIN");
                auth.requestMatchers(HttpMethod.GET, "/api/v1/waitlist/showtime/*").hasAnyRole("ORGANIZER", "ADMIN");
                auth.requestMatchers(HttpMethod.POST, "/api/v1/fraud/analyze").hasRole("ADMIN");

                // Authenticated customer routes
                auth.requestMatchers("/api/v1/**").authenticated();
                auth.anyRequest().denyAll();
            })
            .addFilterBefore(rateLimitFilter, UsernamePasswordAuthenticationFilter.class)
            .addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class)
            .addFilterAfter(metricsAuthFilter, JwtAuthFilter.class);
        return http.build();
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(10);
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration cfg = new CorsConfiguration();
        cfg.setAllowedOrigins(allowedOrigins);
        cfg.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        cfg.setAllowedHeaders(List.of("Authorization", "Content-Type", "Idempotency-Key", "X-Requested-With"));
        cfg.setExposedHeaders(List.of("Content-Disposition", "Retry-After"));
        cfg.setAllowCredentials(false);
        cfg.setMaxAge(3600L);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", cfg);
        return source;
    }
}

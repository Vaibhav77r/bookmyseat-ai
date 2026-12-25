package ai.bookmyseat.controller;

import ai.bookmyseat.entity.AppUser;
import ai.bookmyseat.entity.Referral;
import ai.bookmyseat.repository.AppUserRepository;
import ai.bookmyseat.repository.ReferralRepository;
import ai.bookmyseat.security.JwtService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {
    private static final Set<String> FIXTURE_EMAILS = Set.of(
            "aarav@bookmyseat.ai",
            "priya@bookmyseat.ai",
            "rohan@bookmyseat.ai",
            "staff@bookmyseat.ai",
            "organizer@bookmyseat.ai"
    );

    public record LoginRequest(
            @NotBlank(message = "Email is required.") @Email(message = "Valid email is required.") @Size(max = 160) String email,
            @NotBlank(message = "Password is required.") @Size(max = 128) String password
    ) {}

    public record DemoLoginRequest(
            @NotBlank(message = "Email is required.") @Email(message = "Valid email is required.") String email
    ) {}

    public record RegisterRequest(
            @NotBlank(message = "Display name is required.") @Size(min = 2, max = 80, message = "Display name must be 2–80 characters.") String name,
            @NotBlank(message = "Email is required.") @Email(message = "Valid email is required.") @Size(max = 160) String email,
            @NotBlank(message = "Password is required.") @Size(min = 10, max = 72, message = "Password must be at least 10 characters.") String password,
            @Size(max = 80) String city,
            @Size(max = 240) String interests,
            @Size(max = 240) String preferredGenres,
            @Size(max = 32) String referralCode
    ) {}

    private final AppUserRepository userRepo;
    private final ReferralRepository referralRepo;
    private final PasswordEncoder encoder;
    private final JwtService jwtService;
    private final boolean demoEnabled;
    private final boolean prodActive;

    public AuthController(
            AppUserRepository userRepo,
            ReferralRepository referralRepo,
            PasswordEncoder encoder,
            JwtService jwtService,
            Environment env) {
        this.userRepo = userRepo;
        this.referralRepo = referralRepo;
        this.encoder = encoder;
        this.jwtService = jwtService;
        this.prodActive = env.acceptsProfiles(Profiles.of("prod", "cloud"));
        this.demoEnabled = env.acceptsProfiles(Profiles.of("local")) && !this.prodActive;
    }

    @GetMapping("/demo-accounts")
    public Map<String, Object> demoAccounts() {
        requireDemoEnabled();
        List<Map<String, Object>> list = userRepo.findAll().stream()
                .filter(u -> FIXTURE_EMAILS.contains(u.getEmail().toLowerCase(Locale.ROOT)))
                .map(this::toPublic)
                .toList();
        return Map.of("accounts", list);
    }

    @PostMapping("/demo-login")
    public ResponseEntity<Map<String, Object>> demoLogin(@Valid @RequestBody DemoLoginRequest body) {
        requireDemoEnabled();
        String email = body.email().trim().toLowerCase(Locale.ROOT);
        if (!FIXTURE_EMAILS.contains(email)) {
            throw new SecurityException("Demo login is restricted to designated local fixture accounts.");
        }
        AppUser u = userRepo.findByEmailIgnoreCase(email)
                .orElseThrow(() -> new NoSuchElementException("Demo account not found."));
        String token = jwtService.generateToken(u.getId(), u.getEmail(), u.getRole(), u.getName());
        return ResponseEntity.ok(Map.of("token", token, "expiresInSeconds", jwtService.getExpirationMs() / 1000, "user", toPublic(u)));
    }

    @PostMapping("/login")
    public ResponseEntity<Map<String, Object>> login(@Valid @RequestBody LoginRequest body) {
        String email = body.email().trim().toLowerCase(Locale.ROOT);
        // Disable fixture password sign-in in production/cloud profiles.
        if (prodActive && FIXTURE_EMAILS.contains(email)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "Fixture accounts are disabled in production."));
        }
        String password = body.password();
        if (password.getBytes(StandardCharsets.UTF_8).length > 72) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Invalid email or password."));
        }
        Optional<AppUser> opt = userRepo.findByEmailIgnoreCase(email);
        if (opt.isEmpty() || !encoder.matches(password, opt.get().getPasswordHash())) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Invalid email or password."));
        }
        AppUser u = opt.get();
        String token = jwtService.generateToken(u.getId(), u.getEmail(), u.getRole(), u.getName());
        return ResponseEntity.ok(Map.of("token", token, "expiresInSeconds", jwtService.getExpirationMs() / 1000, "user", toPublic(u)));
    }

    @PostMapping("/register")
    @Transactional
    public ResponseEntity<Map<String, Object>> register(@Valid @RequestBody RegisterRequest body) {
        String email = body.email().trim().toLowerCase(Locale.ROOT);
        String name = body.name().trim();
        String password = body.password();
        int utf8Bytes = password.getBytes(StandardCharsets.UTF_8).length;
        if (password.length() < 10) {
            throw new IllegalArgumentException("Password must be at least 10 characters.");
        }
        if (utf8Bytes > 72) {
            throw new IllegalArgumentException("Password must not exceed 72 UTF-8 bytes.");
        }
        if (userRepo.existsByEmailIgnoreCase(email)) {
            throw new IllegalStateException("Email is already registered.");
        }

        String city = (body.city() == null || body.city().isBlank()) ? "Mumbai" : body.city().trim();
        String rawInterests = (body.interests() != null && !body.interests().isBlank())
                ? body.interests()
                : (body.preferredGenres() != null ? body.preferredGenres() : "");
        String genresJson = normalizeGenresJson(rawInterests);

        AppUser u = new AppUser();
        u.setId("usr_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12));
        u.setName(name);
        u.setEmail(email);
        u.setPasswordHash(encoder.encode(password));
        u.setRole("USER");
        u.setCity(city);
        u.setPreferredGenres(genresJson);
        u.setPreferredLanguages("[\"English\",\"Hindi\"]");
        u.setBudgetTier("mid");
        u.setAvatarColor("#ff5665");
        u.setPersonaLabel("Member");
        u.setReferralCode(generateUniqueReferralCode(name));
        u.setCreatedAt(Instant.now());
        userRepo.save(u);

        String submittedCode = body.referralCode() == null ? "" : body.referralCode().trim().toUpperCase(Locale.ROOT);
        boolean referralApplied = false;
        if (!submittedCode.isEmpty()) {
            if (submittedCode.equalsIgnoreCase(u.getReferralCode())) {
                throw new IllegalArgumentException("You cannot refer yourself.");
            }
            AppUser referrer = findByReferralCode(submittedCode)
                    .orElseThrow(() -> new IllegalArgumentException("Referral code not found."));
            if (referrer.getId().equals(u.getId())) {
                throw new IllegalArgumentException("You cannot refer yourself.");
            }
            Referral ref = new Referral();
            ref.setId("ref_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12));
            ref.setReferrerUserId(referrer.getId());
            ref.setReferredUserId(u.getId());
            ref.setReferralCode(submittedCode);
            ref.setQualified(false);
            ref.setCreatedAt(Instant.now());
            referralRepo.save(ref);
            referralApplied = true;
        }

        String token = jwtService.generateToken(u.getId(), u.getEmail(), u.getRole(), u.getName());
        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("token", token);
        resp.put("expiresInSeconds", jwtService.getExpirationMs() / 1000);
        resp.put("referralApplied", referralApplied);
        resp.put("user", toPublic(u));
        return ResponseEntity.status(HttpStatus.CREATED).body(resp);
    }

    @PostMapping("/logout")
    public Map<String, Object> logout() {
        // Stateless bearer-token API; client clears sessionStorage token and private query cache.
        return Map.of("ok", true);
    }

    @GetMapping("/me")
    public ResponseEntity<Map<String, Object>> me(Authentication auth) {
        if (auth == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Not authenticated."));
        }
        AppUser u = userRepo.findById(auth.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Session expired."));
        return ResponseEntity.ok(Map.of("user", toPublic(u)));
    }

    private void requireDemoEnabled() {
        if (!demoEnabled) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Endpoint not available.");
        }
    }

    private Optional<AppUser> findByReferralCode(String code) {
        return userRepo.findByReferralCodeIgnoreCase(code);
    }

    private String generateUniqueReferralCode(String name) {
        String prefix = name.replaceAll("[^A-Za-z0-9]", "").toUpperCase(Locale.ROOT);
        if (prefix.length() > 4) prefix = prefix.substring(0, 4);
        if (prefix.isEmpty()) prefix = "BMS";
        for (int i = 0; i < 10; i++) {
            String code = prefix + "-" + UUID.randomUUID().toString().replace("-", "").substring(0, 5).toUpperCase(Locale.ROOT);
            if (findByReferralCode(code).isEmpty()) return code;
        }
        return "BMS-" + UUID.randomUUID().toString().replace("-", "").substring(0, 8).toUpperCase(Locale.ROOT);
    }

    private String normalizeGenresJson(String raw) {
        if (raw == null || raw.isBlank()) return "[]";
        List<String> parts = Arrays.stream(raw.split(","))
                .map(s -> s.trim().replaceAll("[\"\\\\\\[\\]]", ""))
                .filter(s -> !s.isEmpty() && s.length() <= 32)
                .distinct()
                .limit(8)
                .toList();
        if (parts.isEmpty()) return "[]";
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < parts.size(); i++) {
            if (i > 0) sb.append(',');
            sb.append('"').append(parts.get(i)).append('"');
        }
        sb.append(']');
        return sb.toString();
    }

    public Map<String, Object> toPublic(AppUser u) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", u.getId());
        m.put("name", u.getName());
        m.put("email", u.getEmail());
        m.put("role", u.getRole());
        m.put("city", u.getCity());
        m.put("preferredGenres", u.getPreferredGenres());
        m.put("preferredLanguages", u.getPreferredLanguages());
        m.put("budgetTier", u.getBudgetTier());
        m.put("avatarColor", u.getAvatarColor());
        m.put("personaLabel", u.getPersonaLabel());
        m.put("referralCode", u.getReferralCode());
        return m;
    }
}

package ai.bookmyseat.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Optional post-commit SMTP notification sender with bounded timeouts.
 * Disabled by default (EMAIL_ENABLED=false). Failures are logged cleanly and never roll back a booking.
 */
@Service
public class EmailNotificationService {
    private static final Logger log = LoggerFactory.getLogger(EmailNotificationService.class);

    private final ObjectProvider<JavaMailSender> mailSenderProvider;
    private final boolean enabled;
    private final String from;

    public EmailNotificationService(
            ObjectProvider<JavaMailSender> mailSenderProvider,
            @Value("${app.email.enabled:false}") boolean enabled,
            @Value("${app.email.from:no-reply@bookmyseat.local}") String from) {
        this.mailSenderProvider = mailSenderProvider;
        this.enabled = enabled;
        this.from = from;
    }

    public boolean isEnabled() {
        return enabled && mailSenderProvider.getIfAvailable() != null;
    }

    public void sendAfterCommit(String toEmail, String subject, String body) {
        if (!enabled || toEmail == null || toEmail.isBlank()) return;
        Runnable task = () -> sendSafely(toEmail, subject, body);
        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    task.run();
                }
            });
        } else {
            task.run();
        }
    }

    private void sendSafely(String toEmail, String subject, String body) {
        JavaMailSender sender = mailSenderProvider.getIfAvailable();
        if (sender == null) {
            log.warn("EMAIL_ENABLED=true but JavaMailSender bean is unavailable; keeping in-app notification only.");
            return;
        }
        try {
            SimpleMailMessage msg = new SimpleMailMessage();
            msg.setFrom(from);
            msg.setTo(toEmail);
            msg.setSubject(subject);
            msg.setText(body);
            sender.send(msg);
        } catch (Exception ex) {
            log.warn("SMTP delivery failed (in-app notice preserved): {}", ex.getClass().getSimpleName());
        }
    }
}

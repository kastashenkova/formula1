package org.streaming.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Objects;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.streaming.enums.DeadLetterStatus;

@Entity
@Table(name = "telemetry_dead_letters")
@Getter
@Setter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@AllArgsConstructor
public class TelemetryDeadLetterEntity {
    private static final int MAX_ERROR_LENGTH = 1000;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "driver_id", nullable = false)
    private DriverEntity driver;
    @Column(nullable = false)
    private String status;
    @Column(nullable = false)
    private int attempts;
    @Column(length = 1000)
    private String lastError;
    @Column(nullable = false)
    private LocalDateTime nextRetryAt;
    @Column(nullable = false, updatable = false)
    private LocalDateTime createdAt;
    @Column(nullable = false)
    private LocalDateTime updatedAt;

    public static TelemetryDeadLetterEntity pending(DriverEntity driver,
                                                    int attempts,
                                                    String error,
                                                    LocalDateTime now,
                                                    LocalDateTime nextRetryAt) {
        return new TelemetryDeadLetterEntity(null, driver, DeadLetterStatus.PENDING.name(), attempts,
                truncate(error), nextRetryAt, now, now);
    }

    public static TelemetryDeadLetterEntity dead(DriverEntity driver,
                                                 int attempts,
                                                 String error,
                                                 LocalDateTime now) {
        return new TelemetryDeadLetterEntity(null, driver, DeadLetterStatus.DEAD.name(), attempts,
                truncate(error), now, now, now);
    }

    public void markResolved(LocalDateTime now) {
        this.attempts++;
        this.status = DeadLetterStatus.RESOLVED.name();
        this.updatedAt = now;
    }

    public void markDead(String error, LocalDateTime now) {
        this.attempts++;
        this.status = DeadLetterStatus.DEAD.name();
        this.lastError = truncate(error);
        this.updatedAt = now;
    }

    public void markFailed(String error, LocalDateTime now, int maxAttempts, Duration backoff) {
        this.attempts++;
        this.lastError = truncate(error);
        this.updatedAt = now;

        if (attempts >= maxAttempts) {
            this.status = DeadLetterStatus.DEAD.name();
            return;
        }

        this.nextRetryAt = now.plus(backoff);
    }

    private static String truncate(String error) {
        if (error == null || error.length() <= MAX_ERROR_LENGTH) {
            return error;
        }
        return error.substring(0, MAX_ERROR_LENGTH);
    }

    @Override
    public boolean equals(Object o) {
        if (o == null || getClass() != o.getClass()) return false;
        var that = (TelemetryDeadLetterEntity) o;
        return Objects.equals(id, that.id);
    }

    @Override
    public int hashCode() {
        return Objects.hashCode(id);
    }
}

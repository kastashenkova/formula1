package org.streaming.service.internal;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import org.streaming.clients.RaceHTTPClient;
import org.streaming.config.AppTime;
import org.streaming.entity.TelemetryDeadLetterEntity;
import org.streaming.enums.DeadLetterStatus;
import org.streaming.enums.RaceImportStatus;
import org.streaming.exception.ExternalHTTPError;
import org.streaming.exception.RaceNotFound;
import org.streaming.repository.RaceRepository;
import org.streaming.repository.TelemetryDeadLetterRepository;
import org.streaming.scheduler.OpenF1HealthCheckScheduler;

@Component
public class TelemetryDeadLetterRetrier {
    private static final Logger log = LoggerFactory.getLogger(TelemetryDeadLetterRetrier.class);

    private final TelemetryDeadLetterRepository deadLetterRepository;
    private final RaceRepository raceRepository;
    private final RaceHTTPClient raceHTTPClient;
    private final TransactionTemplate transactionTemplate;
    private final ObjectProvider<OpenF1HealthCheckScheduler> openF1Health;
    private final int batchSize;
    private final int maxAttempts;
    private final Duration backoff;
    private final long requestDelayMs;

    public TelemetryDeadLetterRetrier(TelemetryDeadLetterRepository deadLetterRepository,
                                      RaceRepository raceRepository,
                                      RaceHTTPClient raceHTTPClient,
                                      TransactionTemplate transactionTemplate,
                                      ObjectProvider<OpenF1HealthCheckScheduler> openF1Health,
                                      @Value("${app.scheduling.telemetry-dlt-retry.batch-size:20}") int batchSize,
                                      @Value("${app.scheduling.telemetry-dlt-retry.max-attempts:6}") int maxAttempts,
                                      @Value("${app.dlt.backoff:5m}") Duration backoff,
                                      @Value("${openf1.request-delay-ms:400}") long requestDelayMs) {
        this.deadLetterRepository = deadLetterRepository;
        this.raceRepository = raceRepository;
        this.raceHTTPClient = raceHTTPClient;
        this.transactionTemplate = transactionTemplate;
        this.openF1Health = openF1Health;
        this.batchSize = batchSize;
        this.maxAttempts = maxAttempts;
        this.backoff = backoff;
        this.requestDelayMs = requestDelayMs;
    }

    public int retryDue() {
        var health = openF1Health.getIfAvailable();
        if (health != null && health.getLastStatus() == OpenF1HealthCheckScheduler.Status.DOWN) {
            log.info("OpenF1 API is DOWN, telemetry dead letters retry is skipped");
            return 0;
        }

        var due = deadLetterRepository.findByStatusAndNextRetryAtLessThanEqualOrderByNextRetryAt(
                DeadLetterStatus.PENDING.name(), AppTime.now(), Limit.of(batchSize));

        var resolved = 0;
        for (var deadLetter : due) {
            if (!pause()) {
                break;
            }
            if (Boolean.TRUE.equals(transactionTemplate.execute(status -> retry(deadLetter.getId())))) {
                resolved++;
            }
        }
        return resolved;
    }

    private boolean retry(Long deadLetterId) {
        var deadLetter = deadLetterRepository.findById(deadLetterId).orElse(null);
        if (deadLetter == null || !DeadLetterStatus.PENDING.name().equals(deadLetter.getStatus())) {
            return false;
        }

        var driver = deadLetter.getDriver();
        var now = AppTime.now();
        try {
            var locations = raceHTTPClient.fetchLocations(driver.getRace().getSessionKey(), driver.getDriverNumber());
            locations.forEach(location -> driver.addTelemetryPoint(location.toEntity()));
            deadLetter.markResolved(now);
            completeRaceIfResolved(driver.getRace().getRaceId());
            log.info("Telemetry dead letter {} resolved with {} points for driver {} on attempt {}",
                    deadLetter.getId(), locations.size(), driver.getDriverNumber(), deadLetter.getAttempts());
        } catch (RaceNotFound e) {
            deadLetter.markDead(e.getMessage(), now);
            log.warn("Telemetry dead letter {} is dead, telemetry is not found: {}", deadLetter.getId(), e.getMessage());
        } catch (ExternalHTTPError e) {
            fail(deadLetter, e, now);
        }

        return DeadLetterStatus.RESOLVED.name().equals(deadLetter.getStatus());
    }

    private void completeRaceIfResolved(UUID raceId) {
        if (!deadLetterRepository.existsByDriverRaceRaceIdAndStatusNot(raceId, DeadLetterStatus.RESOLVED.name())) {
            raceRepository.updateImportStatus(raceId, RaceImportStatus.COMPLETED.name());
            log.info("All telemetry dead letters of race {} resolved, import completed", raceId);
        }
    }

    private void fail(TelemetryDeadLetterEntity deadLetter, ExternalHTTPError error, LocalDateTime now) {
        if (error.isRetryable()) {
            deadLetter.markFailed(error.getMessage(), now, maxAttempts, backoff);
        } else {
            deadLetter.markDead(error.getMessage(), now);
        }
        log.warn("Telemetry dead letter {} failed attempt {}/{}, status {}: {}", deadLetter.getId(),
                deadLetter.getAttempts(), maxAttempts, deadLetter.getStatus(), error.getMessage());
    }

    private boolean pause() {
        try {
            Thread.sleep(requestDelayMs);
            return true;
        } catch (InterruptedException _) {
            Thread.currentThread().interrupt();
            return false;
        }
    }
}

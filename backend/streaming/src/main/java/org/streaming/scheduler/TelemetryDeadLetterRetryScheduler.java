package org.streaming.scheduler;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import org.streaming.clients.RaceHTTPClient;
import org.streaming.dto.LocationApiResponseDto;
import org.streaming.entity.TelemetryDeadLetterEntity;
import org.streaming.enums.DeadLetterStatus;
import org.streaming.exception.ExternalHTTPError;
import org.streaming.repository.TelemetryDeadLetterRepository;

@Component
public class TelemetryDeadLetterRetryScheduler {
    private static final Logger log = LoggerFactory.getLogger(TelemetryDeadLetterRetryScheduler.class);
    private static final String DELETE_EXISTING_POINTS_SQL =
            "DELETE FROM telemetry_points WHERE driver_id = ?";
    private static final String INSERT_POINT_SQL =
            "INSERT INTO telemetry_points (id, x, y, timestamp, driver_id) VALUES (?, ?, ?, ?, ?)";

    private final TelemetryDeadLetterRepository deadLetterRepository;
    private final RaceHTTPClient raceHTTPClient;
    private final JdbcTemplate jdbcTemplate;
    private final TransactionTemplate transactionTemplate;
    private final Duration deadLetterBackoff;
    private final int maxAttempts;
    private final int batchSize;
    private final long requestDelayMs;

    public TelemetryDeadLetterRetryScheduler(
            TelemetryDeadLetterRepository deadLetterRepository,
            RaceHTTPClient raceHTTPClient,
            JdbcTemplate jdbcTemplate,
            TransactionTemplate transactionTemplate,
            @Value("${app.dlt.backoff:5m}") Duration deadLetterBackoff,
            @Value("${app.dlt.max-attempts:5}") int maxAttempts,
            @Value("${app.dlt.batch-size:10}") int batchSize,
            @Value("${openf1.request-delay-ms:400}") long requestDelayMs) {
        this.deadLetterRepository = deadLetterRepository;
        this.raceHTTPClient = raceHTTPClient;
        this.jdbcTemplate = jdbcTemplate;
        this.transactionTemplate = transactionTemplate;
        this.deadLetterBackoff = deadLetterBackoff;
        this.maxAttempts = maxAttempts;
        this.batchSize = batchSize;
        this.requestDelayMs = requestDelayMs;
    }

    @Scheduled(cron = "${app.scheduling.dead-letter-retry.cron:0 * * * * *}")
    @SchedulerLock(
            name = "telemetryDeadLetterRetry",
            lockAtLeastFor = "${app.scheduling.dead-letter-retry.lock-at-least:30s}",
            lockAtMostFor = "${app.scheduling.dead-letter-retry.lock-at-most:5m}"
    )
    public void retryPendingDeadLetters() {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        List<TelemetryDeadLetterEntity> pending = deadLetterRepository.findReadyForRetry(
                DeadLetterStatus.PENDING.name(),
                now,
                PageRequest.of(0, batchSize)
        );

        if (pending.isEmpty()) {
            return;
        }

        log.info("Found {} pending telemetry dead-letter records ready for retry", pending.size());

        for (TelemetryDeadLetterEntity item : pending) {
            pause();
            retrySingleItem(item);
        }
    }

    private void retrySingleItem(TelemetryDeadLetterEntity item) {
        UUID driverId = item.getDriver().getId();
        Long driverNumber = item.getDriver().getDriverNumber();
        Integer sessionKey = item.getDriver().getRace().getSessionKey();

        try {
            var validLocations = raceHTTPClient.fetchLocations(sessionKey, driverNumber).stream()
                    .filter(loc -> loc.x() != null && loc.y() != null && loc.date() != null)
                    .toList();

            transactionTemplate.executeWithoutResult(status -> {
                jdbcTemplate.update(DELETE_EXISTING_POINTS_SQL, driverId);

                if (!validLocations.isEmpty()) {
                    updateBatch(driverId, validLocations, jdbcTemplate, INSERT_POINT_SQL);
                }

                deadLetterRepository.deleteById(item.getId());
            });

            log.info("Successfully retried telemetry import for driver {} (session {}), inserted {} points",
                    driverNumber, sessionKey, validLocations.size());

        } catch (RuntimeException ex) {
            transactionTemplate.executeWithoutResult(status ->
                    deadLetterRepository.findById(item.getId()).ifPresent(managed -> {
                        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
                        int nextAttempts = managed.getAttempts() + 1;
                        boolean retryable = !(ex instanceof ExternalHTTPError httpError) || httpError.isRetryable();
                        String errorMsg = truncateError(ex.getMessage());

                        managed.setAttempts(nextAttempts);
                        managed.setLastError(errorMsg);
                        managed.setUpdatedAt(now);

                        if (!retryable || nextAttempts >= maxAttempts) {
                            managed.setStatus(DeadLetterStatus.DEAD.name());
                            managed.setNextRetryAt(now);
                            log.warn("Telemetry dead-letter {} for driver {} marked DEAD after {} attempts: {}",
                                    managed.getId(), driverNumber, nextAttempts, errorMsg);
                        } else {
                            long multiplier = 1L << Math.min(nextAttempts - 1, 5);
                            managed.setNextRetryAt(now.plus(deadLetterBackoff.multipliedBy(multiplier)));
                            log.warn("Telemetry dead-letter {} for driver {} failed attempt {}/{}, next retry at {}: {}",
                                    managed.getId(), driverNumber, nextAttempts, maxAttempts,
                                    managed.getNextRetryAt(), errorMsg);
                        }

                        deadLetterRepository.save(managed);
                    })
            );
        }
    }

    public static void updateBatch(UUID driverId, List<LocationApiResponseDto> validLocations, JdbcTemplate jdbcTemplate, String insertPointSql) {
        jdbcTemplate.batchUpdate(
                insertPointSql,
                validLocations,
                1000,
                (ps, loc) -> {
                    ps.setObject(1, UUID.randomUUID());
                    ps.setInt(2, loc.x());
                    ps.setInt(3, loc.y());
                    ps.setTimestamp(4, Timestamp.valueOf(
                            loc.date().withOffsetSameInstant(ZoneOffset.UTC).toLocalDateTime()
                    ));
                    ps.setObject(5, driverId);
                }
        );
    }

    private void pause() {
        try {
            Thread.sleep(requestDelayMs);
        } catch (InterruptedException _) {
            Thread.currentThread().interrupt();
        }
    }

    private static String truncateError(String error) {
        if (error == null || error.length() <= 1000) {
            return error;
        }
        return error.substring(0, 1000);
    }
}

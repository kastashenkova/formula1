package org.streaming.batch;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import org.jspecify.annotations.NonNull;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.batch.core.scope.context.ChunkContext;
import org.springframework.batch.core.step.StepContribution;
import org.springframework.batch.core.step.tasklet.Tasklet;
import org.springframework.batch.infrastructure.repeat.RepeatStatus;
import org.springframework.core.retry.RetryException;
import org.springframework.core.retry.RetryTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.streaming.clients.RaceHTTPClient;
import org.streaming.entity.TelemetryDeadLetterEntity;
import org.streaming.exception.ExternalHTTPError;
import org.streaming.repository.DriverRepository;
import org.streaming.repository.TelemetryDeadLetterRepository;

public class DriverTelemetryTasklet implements Tasklet {
    private static final Logger log = LoggerFactory.getLogger(DriverTelemetryTasklet.class);
    private static final String INSERT_SQL =
            "INSERT INTO telemetry_points (id, x, y, timestamp, driver_id) VALUES (?, ?, ?, ?, ?)";

    private final RaceHTTPClient raceHTTPClient;
    private final JdbcTemplate jdbcTemplate;
    private final DriverRepository driverRepository;
    private final TelemetryDeadLetterRepository deadLetterRepository;
    private final RetryTemplate retryTemplate;
    private final Integer sessionKey;
    private final UUID driverId;
    private final Long driverNumber;
    private final long requestDelayMs;
    private final Duration deadLetterBackoff;

    public DriverTelemetryTasklet(RaceHTTPClient raceHTTPClient,
                                  JdbcTemplate jdbcTemplate,
                                  DriverRepository driverRepository,
                                  TelemetryDeadLetterRepository deadLetterRepository,
                                  RetryTemplate retryTemplate,
                                  Integer sessionKey,
                                  UUID driverId,
                                  Long driverNumber,
                                  long requestDelayMs,
                                  Duration deadLetterBackoff) {
        this.raceHTTPClient = raceHTTPClient;
        this.jdbcTemplate = jdbcTemplate;
        this.driverRepository = driverRepository;
        this.deadLetterRepository = deadLetterRepository;
        this.retryTemplate = retryTemplate;
        this.sessionKey = sessionKey;
        this.driverId = driverId;
        this.driverNumber = driverNumber;
        this.requestDelayMs = requestDelayMs;
        this.deadLetterBackoff = deadLetterBackoff;
    }

    @Override
    public RepeatStatus execute(@NonNull StepContribution contribution, @NonNull ChunkContext chunkContext) {
        pause();

        try {
            var validLocations = retryTemplate.execute(
                            () -> raceHTTPClient.fetchLocations(sessionKey, driverNumber)
                    ).stream()
                    .filter(loc -> loc.x() != null && loc.y() != null && loc.date() != null)
                    .toList();

            if (!validLocations.isEmpty()) {
                jdbcTemplate.batchUpdate(
                        INSERT_SQL,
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
                contribution.incrementWriteCount(validLocations.size());
            }

            log.info("Imported {} telemetry points for driver {} (session {})",
                    validLocations.size(), driverNumber, sessionKey);
        } catch (RetryException e) {
            e.getCause();
            Throwable cause = e.getCause();

            log.warn("Failed to import telemetry for driver {} (session {}), recording dead letter: {}",
                    driverNumber, sessionKey, cause.getMessage());

            var driverRef = driverRepository.getReferenceById(driverId);
            var now = LocalDateTime.now(ZoneOffset.UTC);
            boolean retryable = cause instanceof ExternalHTTPError error && error.isRetryable();

            var deadLetter = retryable
                    ? TelemetryDeadLetterEntity.pending(driverRef, 1, cause.getMessage(), now, now.plus(deadLetterBackoff))
                    : TelemetryDeadLetterEntity.dead(driverRef, 1, cause.getMessage(), now);

            deadLetterRepository.save(deadLetter);
        }

        return RepeatStatus.FINISHED;
    }

    private void pause() {
        try {
            Thread.sleep(requestDelayMs);
        } catch (InterruptedException _) {
            Thread.currentThread().interrupt();
            throw new ExternalHTTPError("Race data import was interrupted");
        }
    }
}

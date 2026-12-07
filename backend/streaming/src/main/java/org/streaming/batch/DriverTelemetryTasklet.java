package org.streaming.batch;

import java.sql.Timestamp;
import java.time.ZoneOffset;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.batch.core.scope.context.ChunkContext;
import org.springframework.batch.core.step.StepContribution;
import org.springframework.batch.core.step.tasklet.Tasklet;
import org.springframework.batch.infrastructure.repeat.RepeatStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.streaming.clients.RaceHTTPClient;
import org.streaming.exception.ExternalHTTPError;

public class DriverTelemetryTasklet implements Tasklet {
    private static final Logger log = LoggerFactory.getLogger(DriverTelemetryTasklet.class);
    private static final String INSERT_SQL =
            "INSERT INTO telemetry_points (id, x, y, timestamp, driver_id) VALUES (?, ?, ?, ?, ?)";

    private final RaceHTTPClient raceHTTPClient;
    private final JdbcTemplate jdbcTemplate;
    private final Integer sessionKey;
    private final UUID driverId;
    private final Long driverNumber;
    private final long requestDelayMs;

    public DriverTelemetryTasklet(RaceHTTPClient raceHTTPClient,
                                  JdbcTemplate jdbcTemplate,
                                  Integer sessionKey,
                                  UUID driverId,
                                  Long driverNumber,
                                  long requestDelayMs) {
        this.raceHTTPClient = raceHTTPClient;
        this.jdbcTemplate = jdbcTemplate;
        this.sessionKey = sessionKey;
        this.driverId = driverId;
        this.driverNumber = driverNumber;
        this.requestDelayMs = requestDelayMs;
    }

    @Override
    public RepeatStatus execute(StepContribution contribution, ChunkContext chunkContext) {
        pause();
        var validLocations = raceHTTPClient.fetchLocations(sessionKey, driverNumber).stream()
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

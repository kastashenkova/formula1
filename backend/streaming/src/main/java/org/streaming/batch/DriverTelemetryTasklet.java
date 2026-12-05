package org.streaming.batch;

import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.batch.core.scope.context.ChunkContext;
import org.springframework.batch.core.step.StepContribution;
import org.springframework.batch.core.step.tasklet.Tasklet;
import org.springframework.batch.infrastructure.repeat.RepeatStatus;
import org.streaming.clients.RaceHTTPClient;
import org.streaming.exception.ExternalHTTPError;
import org.streaming.repository.DriverRepository;

public class DriverTelemetryTasklet implements Tasklet {
    private static final Logger log = LoggerFactory.getLogger(DriverTelemetryTasklet.class);
    private final RaceHTTPClient raceHTTPClient;
    private final DriverRepository driverRepository;
    private final Integer sessionKey;
    private final UUID driverId;
    private final Long driverNumber;
    private final long requestDelayMs;

    public DriverTelemetryTasklet(RaceHTTPClient raceHTTPClient,
                                  DriverRepository driverRepository,
                                  Integer sessionKey,
                                  UUID driverId,
                                  Long driverNumber,
                                  long requestDelayMs) {
        this.raceHTTPClient = raceHTTPClient;
        this.driverRepository = driverRepository;
        this.sessionKey = sessionKey;
        this.driverId = driverId;
        this.driverNumber = driverNumber;
        this.requestDelayMs = requestDelayMs;
    }

    @Override
    public RepeatStatus execute(StepContribution contribution, ChunkContext chunkContext) {
        pause();
        var locations = raceHTTPClient.fetchLocations(sessionKey, driverNumber);

        var driver = driverRepository.getReferenceById(driverId);
        locations.forEach(location -> driver.addTelemetryPoint(location.toEntity()));
        driverRepository.save(driver);
        contribution.incrementWriteCount(locations.size());

        log.info("Imported {} telemetry points for driver {} (session {})", locations.size(), driverNumber, sessionKey);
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

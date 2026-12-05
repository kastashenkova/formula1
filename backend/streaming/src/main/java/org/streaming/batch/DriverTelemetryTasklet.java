package org.streaming.batch;

import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.batch.core.scope.context.ChunkContext;
import org.springframework.batch.core.step.StepContribution;
import org.springframework.batch.core.step.tasklet.Tasklet;
import org.springframework.batch.infrastructure.repeat.RepeatStatus;
import org.springframework.transaction.support.TransactionTemplate;
import org.streaming.clients.RaceHTTPClient;
import org.streaming.dto.LocationApiResponseDto;
import org.streaming.entity.DriverEntity;
import org.streaming.exception.ExternalHTTPError;
import org.streaming.repository.DriverRepository;

public class DriverTelemetryTasklet implements Tasklet {
    private static final Logger log = LoggerFactory.getLogger(DriverTelemetryTasklet.class);
    private final RaceHTTPClient raceHTTPClient;
    private final DriverRepository driverRepository;
    private final TransactionTemplate transactionTemplate;
    private final UUID raceId;
    private final Integer sessionKey;
    private final long requestDelayMs;

    public DriverTelemetryTasklet(RaceHTTPClient raceHTTPClient,
                                  DriverRepository driverRepository,
                                  TransactionTemplate transactionTemplate,
                                  UUID raceId,
                                  Integer sessionKey,
                                  long requestDelayMs) {
        this.raceHTTPClient = raceHTTPClient;
        this.driverRepository = driverRepository;
        this.transactionTemplate = transactionTemplate;
        this.raceId = raceId;
        this.sessionKey = sessionKey;
        this.requestDelayMs = requestDelayMs;
    }

    @Override
    public RepeatStatus execute(StepContribution contribution, ChunkContext chunkContext) {
        for (var driver : driverRepository.findAllByRaceRaceIdOrderByDriverNumber(raceId)) {
            pause();
            var locations = raceHTTPClient.fetchLocations(sessionKey, driver.getDriverNumber());

            transactionTemplate.executeWithoutResult(status -> saveTelemetry(driver.getId(), locations));
            contribution.incrementWriteCount(locations.size());

            log.info("Imported {} telemetry points for driver {} (session {})",
                    locations.size(), driver.getDriverNumber(), sessionKey);
        }
        return RepeatStatus.FINISHED;
    }

    private void saveTelemetry(UUID driverId, List<LocationApiResponseDto> locations) {
        var driver = driverRepository.getReferenceById(driverId);
        locations.forEach(location -> driver.addTelemetryPoint(location.toEntity()));
        driverRepository.save(driver);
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

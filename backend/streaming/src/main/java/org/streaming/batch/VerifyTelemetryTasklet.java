package org.streaming.batch;

import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.batch.core.scope.context.ChunkContext;
import org.springframework.batch.core.step.StepContribution;
import org.springframework.batch.core.step.tasklet.Tasklet;
import org.springframework.batch.infrastructure.repeat.RepeatStatus;
import org.streaming.exception.ExternalHTTPError;
import org.streaming.repository.DriverRepository;
import org.streaming.repository.TelemetryDeadLetterRepository;

public class VerifyTelemetryTasklet implements Tasklet {
    private static final Logger log = LoggerFactory.getLogger(VerifyTelemetryTasklet.class);
    private final DriverRepository driverRepository;
    private final TelemetryDeadLetterRepository deadLetterRepository;
    private final UUID raceId;

    public VerifyTelemetryTasklet(DriverRepository driverRepository,
                                  TelemetryDeadLetterRepository deadLetterRepository,
                                  UUID raceId) {
        this.driverRepository = driverRepository;
        this.deadLetterRepository = deadLetterRepository;
        this.raceId = raceId;
    }

    @Override
    public RepeatStatus execute(StepContribution contribution, ChunkContext chunkContext) {
        var drivers = driverRepository.countByRaceRaceId(raceId);
        var skipped = deadLetterRepository.countByDriverRaceRaceId(raceId);

        if (drivers == 0) {
            throw new ExternalHTTPError("No drivers found for race " + raceId);
        }

        if (skipped == drivers) {
            throw new ExternalHTTPError(String.format("Telemetry import failed for all %d drivers", drivers));
        }

        log.info("Telemetry of race {} imported for {} of {} drivers", raceId, drivers - skipped, drivers);
        return RepeatStatus.FINISHED;
    }
}

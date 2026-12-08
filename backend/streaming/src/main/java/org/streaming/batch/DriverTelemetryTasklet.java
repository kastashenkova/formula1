package org.streaming.batch;

import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.batch.core.ExitStatus;
import org.springframework.batch.core.scope.context.ChunkContext;
import org.springframework.batch.core.step.StepContribution;
import org.springframework.batch.core.step.tasklet.Tasklet;
import org.springframework.batch.infrastructure.repeat.RepeatStatus;
import org.springframework.core.retry.RetryException;
import org.springframework.core.retry.RetryTemplate;
import org.streaming.clients.RaceHTTPClient;
import org.streaming.config.AppTime;
import org.streaming.dto.LocationApiResponseDto;
import org.streaming.entity.TelemetryDeadLetterEntity;
import org.streaming.exception.ExternalHTTPError;
import org.streaming.exception.RaceNotFound;
import org.streaming.repository.DriverRepository;
import org.streaming.repository.TelemetryDeadLetterRepository;

public class DriverTelemetryTasklet implements Tasklet {
    public static final String COMPLETED_WITH_SKIPS = "COMPLETED_WITH_SKIPS";

    private static final Logger log = LoggerFactory.getLogger(DriverTelemetryTasklet.class);
    private final RaceHTTPClient raceHTTPClient;
    private final DriverRepository driverRepository;
    private final TelemetryDeadLetterRepository deadLetterRepository;
    private final RetryTemplate retryTemplate;
    private final Integer sessionKey;
    private final UUID driverId;
    private final Long driverNumber;
    private final long requestDelayMs;
    private final Duration deadLetterBackoff;

    public DriverTelemetryTasklet(RaceHTTPClient raceHTTPClient,
                                  DriverRepository driverRepository,
                                  TelemetryDeadLetterRepository deadLetterRepository,
                                  RetryTemplate retryTemplate,
                                  Integer sessionKey,
                                  UUID driverId,
                                  Long driverNumber,
                                  long requestDelayMs,
                                  Duration deadLetterBackoff) {
        this.raceHTTPClient = raceHTTPClient;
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
    public RepeatStatus execute(StepContribution contribution, ChunkContext chunkContext) {
        pause();

        List<LocationApiResponseDto> locations;
        try {
            locations = retryTemplate.execute(() -> raceHTTPClient.fetchLocations(sessionKey, driverNumber));
        } catch (RetryException e) {
            int attempts = Math.toIntExact(e.getRetryCount() + 1);
            if (e.getLastException() instanceof RaceNotFound error) {
                skipDead(contribution, error.getMessage(), attempts);
                return RepeatStatus.FINISHED;
            }
            if (e.getLastException() instanceof ExternalHTTPError error) {
                skip(contribution, error, attempts);
                return RepeatStatus.FINISHED;
            }
            if (e.getLastException() instanceof RuntimeException runtimeException) {
                throw runtimeException;
            }
            throw new IllegalStateException(e.getLastException());
        } catch (RaceNotFound error) {
            skipDead(contribution, error.getMessage(), 1);
            return RepeatStatus.FINISHED;
        } catch (ExternalHTTPError error) {
            skip(contribution, error, 1);
            return RepeatStatus.FINISHED;
        }

        var driver = driverRepository.getReferenceById(driverId);
        locations.forEach(location -> driver.addTelemetryPoint(location.toEntity()));
        driverRepository.save(driver);
        contribution.incrementWriteCount(locations.size());

        log.info("Imported {} telemetry points for driver {} (session {})", locations.size(), driverNumber, sessionKey);
        return RepeatStatus.FINISHED;
    }

    private void skip(StepContribution contribution, ExternalHTTPError error, int attempts) {
        var now = AppTime.now();
        var driver = driverRepository.getReferenceById(driverId);
        var deadLetter = error.isRetryable()
                ? TelemetryDeadLetterEntity.pending(driver, attempts, error.getMessage(), now, now.plus(deadLetterBackoff))
                : TelemetryDeadLetterEntity.dead(driver, attempts, error.getMessage(), now);
        saveDeadLetter(contribution, deadLetter, error.getMessage(), attempts);
    }

    private void skipDead(StepContribution contribution, String errorMessage, int attempts) {
        var now = AppTime.now();
        var driver = driverRepository.getReferenceById(driverId);
        var deadLetter = TelemetryDeadLetterEntity.dead(driver, attempts, errorMessage, now);
        saveDeadLetter(contribution, deadLetter, errorMessage, attempts);
    }

    private void saveDeadLetter(StepContribution contribution,
                                TelemetryDeadLetterEntity deadLetter,
                                String errorMessage,
                                int attempts) {
        deadLetterRepository.save(deadLetter);
        contribution.incrementWriteSkipCount();
        contribution.setExitStatus(new ExitStatus(COMPLETED_WITH_SKIPS));

        log.warn("Skipped telemetry for driver {} (session {}) after {} attempts, saved as {}: {}",
                driverNumber, sessionKey, attempts, deadLetter.getStatus(), errorMessage);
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

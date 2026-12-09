package org.streaming.batch;

import formula1.notification.service.EmailSender;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.batch.core.BatchStatus;
import org.springframework.batch.core.job.JobExecution;
import org.springframework.batch.core.job.parameters.JobParameters;
import org.springframework.batch.core.listener.JobExecutionListener;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import org.streaming.dto.RaceImportedEvent;
import org.streaming.entity.RaceEntity;
import org.streaming.enums.RaceImportStatus;
import org.streaming.exception.DomainException;
import org.streaming.repository.RaceRepository;
import org.streaming.repository.TelemetryDeadLetterRepository;
import org.streaming.service.internal.RaceDataCleaner;

@Component
public class RaceImportJobListener implements JobExecutionListener {
    private static final Logger log = LoggerFactory.getLogger(RaceImportJobListener.class);
    private static final String FETCH_DRIVERS_STEP = "fetchDriversStep";
    private static final String DRIVER_TELEMETRY_STEP_PREFIX = "importDriverTelemetryStep:";
    private final RaceRepository raceRepository;
    private final TelemetryDeadLetterRepository deadLetterRepository;
    private final RaceDataCleaner raceDataCleaner;
    private final ApplicationEventPublisher eventPublisher;
    private final TransactionTemplate transactionTemplate;
    private final EmailSender emailSender;

    @Value("${app.frontend.url}")
    private String frontendUrl;

    public RaceImportJobListener(RaceRepository raceRepository,
                                 TelemetryDeadLetterRepository deadLetterRepository,
                                 RaceDataCleaner raceDataCleaner,
                                 ApplicationEventPublisher eventPublisher,
                                 TransactionTemplate transactionTemplate,
                                 EmailSender emailSender) {
        this.raceRepository = raceRepository;
        this.deadLetterRepository = deadLetterRepository;
        this.raceDataCleaner = raceDataCleaner;
        this.eventPublisher = eventPublisher;
        this.transactionTemplate = transactionTemplate;
        this.emailSender = emailSender;
    }

    @Override
    public void afterJob(JobExecution jobExecution) {
        JobParameters parameters = jobExecution.getJobParameters();
        UUID raceId = UUID.fromString(Objects.requireNonNull(parameters.getString(RaceImportJobConfig.RACE_ID)));
        String requestedBy = parameters.getString(RaceImportJobConfig.REQUESTED_BY);
        logSummary(jobExecution, raceId);

        Optional<RaceEntity> race = raceRepository.findById(raceId);
        if (race.isEmpty()) {
            log.warn("Race {} was removed during import, job finished with status {}", raceId, jobExecution.getStatus());
            return;
        }

        RaceEntity raceEntity = race.get();
        if (jobExecution.getStatus() == BatchStatus.COMPLETED) {
            var importStatus = deadLetterRepository.countByDriverRaceRaceId(raceId) > 0
                    ? RaceImportStatus.PARTIAL
                    : RaceImportStatus.COMPLETED;
            transactionTemplate.executeWithoutResult(status ->
                    raceRepository.updateImportStatus(raceId, importStatus.name()));
            log.info("Import of race {} completed with status {}", raceId, importStatus);
            publish(RaceImportedEvent.success(raceId, raceEntity.getRaceName(), raceEntity.getRaceDate(), requestedBy));
            notifyAdmin(requestedBy, raceEntity, importStatus);
            return;
        }

        String error = failureMessage(jobExecution);
        log.warn("Import of race {} finished with status {}, removing it: {}", raceId, jobExecution.getStatus(), error);
        raceDataCleaner.deleteRace(raceId);
        publish(RaceImportedEvent.failed(raceId, raceEntity.getRaceName(), raceEntity.getRaceDate(), requestedBy, error));
    }

    private void notifyAdmin(String requestedBy, RaceEntity raceEntity, RaceImportStatus importStatus) {
        if (requestedBy == null || requestedBy.isBlank()) {
            log.warn("Skipping email notification for race {}: requestedBy is empty", raceEntity.getRaceId());
            return;
        }

        String subject = importStatus == RaceImportStatus.COMPLETED
                ? "Race data imported!"
                : "Race import finished with partial data";
        String body = importStatus == RaceImportStatus.COMPLETED
                ? String.format("Data for the race %s %s is ready for streaming! See here: %s",
                raceEntity.getRaceName(), raceEntity.getRaceDate(), frontendUrl)
                : String.format("Import for the race %s %s finished with PARTIAL status (some telemetry points failed). Check admin panel: %s",
                raceEntity.getRaceName(), raceEntity.getRaceDate(), frontendUrl);

        try {
            emailSender.sendEmail(requestedBy, subject, body);
        } catch (RuntimeException e) {
            log.error("Failed to send import notification email to {} for race {}", requestedBy, raceEntity.getRaceId(), e);
        }
    }

    private static void logSummary(JobExecution jobExecution, UUID raceId) {
        var drivers = 0L;
        var partitions = 0L;
        var skipped = 0L;
        var points = 0L;

        for (var step : jobExecution.getStepExecutions()) {
            if (FETCH_DRIVERS_STEP.equals(step.getStepName())) {
                drivers = step.getWriteCount();
            } else if (step.getStepName().startsWith(DRIVER_TELEMETRY_STEP_PREFIX)) {
                partitions++;
                points += step.getWriteCount();
                if (DriverTelemetryTasklet.COMPLETED_WITH_SKIPS.equals(step.getExitStatus().getExitCode())) {
                    skipped++;
                }
            }
        }

        var startTime = jobExecution.getStartTime();
        var duration = startTime == null
                ? Duration.ZERO
                : Duration.between(startTime.atZone(ZoneId.systemDefault()).toInstant(), Instant.now());

        log.info("Race import job {} for race {} finished with status {} in {} s: drivers={}, imported={}, skipped={}, telemetry points={}",
                jobExecution.getId(), raceId, jobExecution.getStatus(), duration.toSeconds(),
                drivers, partitions - skipped, skipped, points);
    }

    private void publish(RaceImportedEvent event) {
        transactionTemplate.executeWithoutResult(status -> eventPublisher.publishEvent(event));
    }

    private static String failureMessage(JobExecution jobExecution) {
        return jobExecution.getAllFailureExceptions().stream()
                .map(RaceImportJobListener::findDomainException)
                .flatMap(Optional::stream)
                .map(Throwable::getMessage)
                .findFirst()
                .orElse("Race import finished with status " + jobExecution.getStatus());
    }

    private static Optional<DomainException> findDomainException(Throwable failure) {
        for (Throwable current = failure; current != null; current = current.getCause()) {
            if (current instanceof DomainException domainException) {
                return Optional.of(domainException);
            }
        }
        return Optional.empty();
    }
}

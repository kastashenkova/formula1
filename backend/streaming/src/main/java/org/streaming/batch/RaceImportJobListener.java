package org.streaming.batch;

import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.batch.core.BatchStatus;
import org.springframework.batch.core.job.JobExecution;
import org.springframework.batch.core.job.parameters.JobParameters;
import org.springframework.batch.core.listener.JobExecutionListener;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import org.streaming.dto.RaceImportedEvent;
import org.streaming.entity.RaceEntity;
import org.streaming.exception.DomainException;
import org.streaming.repository.RaceRepository;
import org.streaming.service.internal.RaceDataCleaner;

@Component
public class RaceImportJobListener implements JobExecutionListener {
    private static final Logger log = LoggerFactory.getLogger(RaceImportJobListener.class);
    private final RaceRepository raceRepository;
    private final RaceDataCleaner raceDataCleaner;
    private final ApplicationEventPublisher eventPublisher;
    private final TransactionTemplate transactionTemplate;

    public RaceImportJobListener(RaceRepository raceRepository,
                                 RaceDataCleaner raceDataCleaner,
                                 ApplicationEventPublisher eventPublisher,
                                 TransactionTemplate transactionTemplate) {
        this.raceRepository = raceRepository;
        this.raceDataCleaner = raceDataCleaner;
        this.eventPublisher = eventPublisher;
        this.transactionTemplate = transactionTemplate;
    }

    @Override
    public void afterJob(JobExecution jobExecution) {
        JobParameters parameters = jobExecution.getJobParameters();
        UUID raceId = UUID.fromString(parameters.getString(RaceImportJobConfig.RACE_ID));
        String requestedBy = parameters.getString(RaceImportJobConfig.REQUESTED_BY);

        Optional<RaceEntity> race = raceRepository.findById(raceId);
        if (race.isEmpty()) {
            log.warn("Race {} was removed during import, job finished with status {}", raceId, jobExecution.getStatus());
            return;
        }

        RaceEntity raceEntity = race.get();
        if (jobExecution.getStatus() == BatchStatus.COMPLETED) {
            log.info("Import of race {} completed", raceId);
            publish(RaceImportedEvent.success(raceId, raceEntity.getRaceName(), raceEntity.getRaceDate(), requestedBy));
            return;
        }

        String error = failureMessage(jobExecution);
        log.warn("Import of race {} finished with status {}, removing it: {}", raceId, jobExecution.getStatus(), error);
        raceDataCleaner.deleteRace(raceId);
        publish(RaceImportedEvent.failed(raceId, raceEntity.getRaceName(), raceEntity.getRaceDate(), requestedBy, error));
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

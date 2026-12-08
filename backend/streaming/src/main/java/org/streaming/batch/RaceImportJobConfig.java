package org.streaming.batch;

import java.time.Duration;
import java.util.UUID;
import org.springframework.batch.core.configuration.annotation.StepScope;
import org.springframework.batch.core.job.Job;
import org.springframework.batch.core.job.builder.JobBuilder;
import org.springframework.batch.core.repository.JobRepository;
import org.springframework.batch.core.step.Step;
import org.springframework.batch.core.step.builder.StepBuilder;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.batch.autoconfigure.BatchTaskExecutor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.retry.RetryPolicy;
import org.springframework.core.retry.RetryTemplate;
import org.springframework.core.task.SimpleAsyncTaskExecutor;
import org.springframework.core.task.TaskExecutor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.streaming.clients.RaceHTTPClient;
import org.streaming.exception.ExternalHTTPError;
import org.streaming.repository.DriverRepository;
import org.streaming.repository.RaceRepository;
import org.streaming.repository.TelemetryDeadLetterRepository;

@Configuration
public class RaceImportJobConfig {
    public static final String JOB_NAME = "raceImportJob";
    public static final String RACE_ID = "raceId";
    public static final String SESSION_KEY = "sessionKey";
    public static final String REQUESTED_BY = "requestedBy";

    @Bean
    @BatchTaskExecutor
    public TaskExecutor raceImportJobExecutor(@Value("${app.race-import.max-concurrent-jobs:2}") int maxConcurrentJobs) {
        SimpleAsyncTaskExecutor executor = new SimpleAsyncTaskExecutor("race-import-");
        executor.setConcurrencyLimit(maxConcurrentJobs);
        return executor;
    }

    @Bean
    public Job raceImportJob(JobRepository jobRepository,
                             Step fetchDriversStep,
                             Step importTelemetryStep,
                             Step verifyTelemetryStep,
                             RaceImportJobListener raceImportJobListener) {
        return new JobBuilder(JOB_NAME, jobRepository)
                .listener(raceImportJobListener)
                .start(fetchDriversStep)
                .next(importTelemetryStep)
                .next(verifyTelemetryStep)
                .build();
    }

    @Bean
    public Step fetchDriversStep(JobRepository jobRepository,
                                 PlatformTransactionManager transactionManager,
                                 FetchDriversTasklet fetchDriversTasklet) {
        return new StepBuilder("fetchDriversStep", jobRepository)
                .tasklet(fetchDriversTasklet, transactionManager)
                .build();
    }

    @Bean
    public Step importTelemetryStep(JobRepository jobRepository,
                                    Step importDriverTelemetryStep,
                                    DriverPartitioner driverPartitioner,
                                    @Value("${app.race-import.driver-concurrency:1}") int driverConcurrency) {
        var driverExecutor = new SimpleAsyncTaskExecutor("driver-import-");
        driverExecutor.setConcurrencyLimit(driverConcurrency);

        return new StepBuilder("importTelemetryStep", jobRepository)
                .partitioner("importDriverTelemetryStep", driverPartitioner)
                .step(importDriverTelemetryStep)
                .taskExecutor(driverExecutor)
                .build();
    }

    @Bean
    public Step importDriverTelemetryStep(JobRepository jobRepository,
                                          PlatformTransactionManager transactionManager,
                                          DriverTelemetryTasklet driverTelemetryTasklet) {
        return new StepBuilder("importDriverTelemetryStep", jobRepository)
                .tasklet(driverTelemetryTasklet, transactionManager)
                .build();
    }

    @Bean
    public Step verifyTelemetryStep(JobRepository jobRepository,
                                    PlatformTransactionManager transactionManager,
                                    VerifyTelemetryTasklet verifyTelemetryTasklet) {
        return new StepBuilder("verifyTelemetryStep", jobRepository)
                .tasklet(verifyTelemetryTasklet, transactionManager)
                .build();
    }

    @Bean
    @StepScope
    public FetchDriversTasklet fetchDriversTasklet(RaceHTTPClient raceHTTPClient,
                                                   RaceRepository raceRepository,
                                                   DriverRepository driverRepository,
                                                   @Value("#{jobParameters['" + RACE_ID + "']}") String raceId,
                                                   @Value("#{jobParameters['" + SESSION_KEY + "']}") Long sessionKey) {
        return new FetchDriversTasklet(raceHTTPClient, raceRepository, driverRepository,
                UUID.fromString(raceId), sessionKey.intValue());
    }

    @Bean
    @StepScope
    public DriverPartitioner driverPartitioner(DriverRepository driverRepository,
                                               @Value("#{jobParameters['" + RACE_ID + "']}") String raceId) {
        return new DriverPartitioner(driverRepository, UUID.fromString(raceId));
    }

    @Bean
    @StepScope
    public DriverTelemetryTasklet driverTelemetryTasklet(
            RaceHTTPClient raceHTTPClient,
            JdbcTemplate jdbcTemplate,
            DriverRepository driverRepository,
            TelemetryDeadLetterRepository deadLetterRepository,
            @Value("#{jobParameters['" + SESSION_KEY + "']}") Long sessionKey,
            @Value("#{stepExecutionContext['" + DriverPartitioner.DRIVER_ID + "']}") String driverId,
            @Value("#{stepExecutionContext['" + DriverPartitioner.DRIVER_NUMBER + "']}") Long driverNumber,
            @Value("${openf1.request-delay-ms:400}") long requestDelayMs,
            @Value("${app.race-import.retry.max-retries:2}") long maxRetries,
            @Value("${app.race-import.retry.delay:1s}") Duration retryDelay,
            @Value("${app.dlt.backoff:5m}") Duration deadLetterBackoff) {
        var retryTemplate = new RetryTemplate(RetryPolicy.builder()
                .maxRetries(maxRetries)
                .delay(retryDelay)
                .multiplier(2)
                .predicate(e -> e instanceof ExternalHTTPError error && error.isRetryable())
                .build());
        return new DriverTelemetryTasklet(raceHTTPClient, jdbcTemplate, driverRepository, deadLetterRepository,
                retryTemplate, sessionKey.intValue(), UUID.fromString(driverId), driverNumber,
                requestDelayMs, deadLetterBackoff);
    }

    @Bean
    @StepScope
    public VerifyTelemetryTasklet verifyTelemetryTasklet(DriverRepository driverRepository,
                                                         TelemetryDeadLetterRepository deadLetterRepository,
                                                         @Value("#{jobParameters['" + RACE_ID + "']}") String raceId) {
        return new VerifyTelemetryTasklet(driverRepository, deadLetterRepository, UUID.fromString(raceId));
    }
}

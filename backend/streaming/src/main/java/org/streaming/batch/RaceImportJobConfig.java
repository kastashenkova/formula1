package org.streaming.batch;

import java.util.UUID;
import org.springframework.batch.core.configuration.annotation.StepScope;
import org.springframework.batch.core.job.Job;
import org.springframework.batch.core.job.builder.JobBuilder;
import org.springframework.batch.core.repository.JobRepository;
import org.springframework.batch.core.step.Step;
import org.springframework.batch.core.step.builder.StepBuilder;
import org.springframework.batch.infrastructure.support.transaction.ResourcelessTransactionManager;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.batch.autoconfigure.BatchTaskExecutor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.task.SimpleAsyncTaskExecutor;
import org.springframework.core.task.TaskExecutor;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.streaming.clients.RaceHTTPClient;
import org.streaming.repository.DriverRepository;
import org.streaming.repository.RaceRepository;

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
                             RaceImportJobListener raceImportJobListener) {
        return new JobBuilder(JOB_NAME, jobRepository)
                .listener(raceImportJobListener)
                .start(fetchDriversStep)
                .next(importTelemetryStep)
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
    public Step importTelemetryStep(JobRepository jobRepository, DriverTelemetryTasklet driverTelemetryTasklet) {
        return new StepBuilder("importTelemetryStep", jobRepository)
                .tasklet(driverTelemetryTasklet, new ResourcelessTransactionManager())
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
    public DriverTelemetryTasklet driverTelemetryTasklet(
            RaceHTTPClient raceHTTPClient,
            DriverRepository driverRepository,
            TransactionTemplate transactionTemplate,
            @Value("#{jobParameters['" + RACE_ID + "']}") String raceId,
            @Value("#{jobParameters['" + SESSION_KEY + "']}") Long sessionKey,
            @Value("${openf1.request-delay-ms:400}") long requestDelayMs) {
        return new DriverTelemetryTasklet(raceHTTPClient, driverRepository, transactionTemplate,
                UUID.fromString(raceId), sessionKey.intValue(), requestDelayMs);
    }
}

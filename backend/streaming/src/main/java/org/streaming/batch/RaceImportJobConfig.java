package org.streaming.batch;

import java.util.UUID;
import org.springframework.batch.core.job.Job;
import org.springframework.batch.core.job.builder.JobBuilder;
import org.springframework.batch.core.job.parameters.JobParameters;
import org.springframework.batch.core.repository.JobRepository;
import org.springframework.batch.core.step.Step;
import org.springframework.batch.core.step.builder.StepBuilder;
import org.springframework.batch.infrastructure.repeat.RepeatStatus;
import org.springframework.batch.infrastructure.support.transaction.ResourcelessTransactionManager;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.batch.autoconfigure.BatchTaskExecutor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.task.SimpleAsyncTaskExecutor;
import org.springframework.core.task.TaskExecutor;
import org.streaming.service.internal.RaceDataImporter;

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
                             Step importRaceStep,
                             RaceImportJobListener raceImportJobListener) {
        return new JobBuilder(JOB_NAME, jobRepository)
                .listener(raceImportJobListener)
                .start(importRaceStep)
                .build();
    }

    @Bean
    public Step importRaceStep(JobRepository jobRepository, RaceDataImporter raceDataImporter) {
        return new StepBuilder("importRaceStep", jobRepository)
                .tasklet((contribution, chunkContext) -> {
                    JobParameters parameters = contribution.getStepExecution().getJobParameters();
                    raceDataImporter.importRaceData(
                            UUID.fromString(parameters.getString(RACE_ID)),
                            parameters.getLong(SESSION_KEY).intValue());
                    return RepeatStatus.FINISHED;
                }, new ResourcelessTransactionManager())
                .build();
    }
}

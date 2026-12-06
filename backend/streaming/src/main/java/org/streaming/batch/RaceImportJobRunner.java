package org.streaming.batch;

import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.batch.core.job.Job;
import org.springframework.batch.core.job.JobExecution;
import org.springframework.batch.core.job.parameters.JobParameters;
import org.springframework.batch.core.job.parameters.JobParametersBuilder;
import org.springframework.batch.core.launch.JobOperator;
import org.springframework.stereotype.Component;

@Component
public class RaceImportJobRunner {
    private static final Logger log = LoggerFactory.getLogger(RaceImportJobRunner.class);
    private final JobOperator jobOperator;
    private final Job raceImportJob;

    public RaceImportJobRunner(JobOperator jobOperator, Job raceImportJob) {
        this.jobOperator = jobOperator;
        this.raceImportJob = raceImportJob;
    }

    public void startImport(UUID raceId, Integer sessionKey, String requestedBy) {
        JobParameters parameters = new JobParametersBuilder()
                .addString(RaceImportJobConfig.RACE_ID, raceId.toString())
                .addLong(RaceImportJobConfig.SESSION_KEY, sessionKey.longValue())
                .addString(RaceImportJobConfig.REQUESTED_BY, requestedBy, false)
                .toJobParameters();

        JobExecution execution;
        try {
            execution = jobOperator.start(raceImportJob, parameters);
        } catch (Exception e) {
            throw new IllegalStateException("Race import job for race " + raceId + " could not be started", e);
        }

        log.info("Race import job {} for race {} (session {}) started", execution.getId(), raceId, sessionKey);
    }
}

package org.streaming.batch;

import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.batch.core.scope.context.ChunkContext;
import org.springframework.batch.core.step.StepContribution;
import org.springframework.batch.core.step.tasklet.Tasklet;
import org.springframework.batch.infrastructure.repeat.RepeatStatus;
import org.streaming.clients.RaceHTTPClient;
import org.streaming.dto.DriverApiResponseDto;
import org.streaming.entity.DriverEntity;
import org.streaming.entity.RaceEntity;
import org.streaming.repository.DriverRepository;
import org.streaming.repository.RaceRepository;

public class FetchDriversTasklet implements Tasklet {
    private static final Logger log = LoggerFactory.getLogger(FetchDriversTasklet.class);
    private final RaceHTTPClient raceHTTPClient;
    private final RaceRepository raceRepository;
    private final DriverRepository driverRepository;
    private final UUID raceId;
    private final Integer sessionKey;

    public FetchDriversTasklet(RaceHTTPClient raceHTTPClient,
                               RaceRepository raceRepository,
                               DriverRepository driverRepository,
                               UUID raceId,
                               Integer sessionKey) {
        this.raceHTTPClient = raceHTTPClient;
        this.raceRepository = raceRepository;
        this.driverRepository = driverRepository;
        this.raceId = raceId;
        this.sessionKey = sessionKey;
    }

    @Override
    public RepeatStatus execute(StepContribution contribution, ChunkContext chunkContext) {
        var drivers = raceHTTPClient.fetchDrivers(sessionKey);
        var race = raceRepository.getReferenceById(raceId);

        var entities = drivers.stream()
                .map(driver -> {
                    var entity = driver.toEntity();
                    entity.setRace(race);
                    return entity;
                })
                .toList();
        driverRepository.saveAll(entities);
        contribution.incrementWriteCount(entities.size());

        log.info("Fetched {} drivers for race {} (session {})", entities.size(), raceId, sessionKey);
        return RepeatStatus.FINISHED;
    }
}

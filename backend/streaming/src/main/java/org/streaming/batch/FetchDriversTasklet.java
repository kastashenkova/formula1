package org.streaming.batch;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.batch.core.scope.context.ChunkContext;
import org.springframework.batch.core.step.StepContribution;
import org.springframework.batch.core.step.tasklet.Tasklet;
import org.springframework.batch.infrastructure.repeat.RepeatStatus;
import org.streaming.clients.RaceHTTPClient;
import org.streaming.entity.DriverEntity;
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

        Map<Long, DriverEntity> uniqueDrivers = new LinkedHashMap<>();
        for (var driverDto : drivers) {
            var entity = driverDto.toEntity();
            if (entity.getDriverNumber() == null) {
                continue;
            }
            if (entity.getFullName() == null || entity.getFullName().isBlank()) {
                entity.setFullName("Driver #" + entity.getDriverNumber());
            }
            entity.setRace(race);
            uniqueDrivers.putIfAbsent(entity.getDriverNumber(), entity);
        }

        var entities = uniqueDrivers.values().stream().toList();
        driverRepository.saveAll(entities);
        contribution.incrementWriteCount(entities.size());

        log.info("Fetched {} unique drivers for race {} (session {})", entities.size(), raceId, sessionKey);
        return RepeatStatus.FINISHED;
    }
}

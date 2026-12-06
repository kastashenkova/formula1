package org.streaming.batch;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.batch.core.partition.Partitioner;
import org.springframework.batch.infrastructure.item.ExecutionContext;
import org.streaming.repository.DriverRepository;

public class DriverPartitioner implements Partitioner {
    public static final String DRIVER_ID = "driverId";
    public static final String DRIVER_NUMBER = "driverNumber";

    private final DriverRepository driverRepository;
    private final UUID raceId;

    public DriverPartitioner(DriverRepository driverRepository, UUID raceId) {
        this.driverRepository = driverRepository;
        this.raceId = raceId;
    }

    @Override
    public Map<String, ExecutionContext> partition(int gridSize) {
        Map<String, ExecutionContext> partitions = new LinkedHashMap<>();

        for (var driver : driverRepository.findAllByRaceRaceIdOrderByDriverNumber(raceId)) {
            var context = new ExecutionContext();
            context.putString(DRIVER_ID, driver.getId().toString());
            context.putLong(DRIVER_NUMBER, driver.getDriverNumber());
            partitions.put("driver-" + driver.getDriverNumber(), context);
        }

        return partitions;
    }
}

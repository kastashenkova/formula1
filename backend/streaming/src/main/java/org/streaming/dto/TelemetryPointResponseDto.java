package org.streaming.dto;

import java.time.LocalDateTime;
import java.util.UUID;
import org.streaming.entity.DriverEntity;
import org.streaming.entity.TelemetryPointEntity;

public record TelemetryPointResponseDto(
        UUID id,
        UUID driverId,
        Long driverNumber,
        String fullName,
        Integer x,
        Integer y,
        LocalDateTime timestamp
) {
    public static TelemetryPointResponseDto fromEntity(TelemetryPointEntity entity) {
        DriverEntity driver = entity.getDriver();
        return new TelemetryPointResponseDto(
                entity.getId(),
                driver.getId(),
                driver.getDriverNumber(),
                driver.getFullName(),
                entity.getX(),
                entity.getY(),
                entity.getTimestamp()
        );
    }
}
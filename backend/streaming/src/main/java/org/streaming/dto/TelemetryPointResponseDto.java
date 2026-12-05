package org.streaming.dto;

import java.time.LocalDateTime;
import org.streaming.entity.DriverEntity;
import org.streaming.entity.TelemetryPointEntity;

public record TelemetryPointResponseDto(
        Long driverNumber,
        Integer x,
        Integer y,
        LocalDateTime timestamp
) {
    public static TelemetryPointResponseDto fromEntity(TelemetryPointEntity entity) {
        DriverEntity driver = entity.getDriver();
        return new TelemetryPointResponseDto(
                driver.getDriverNumber(),
                entity.getX(),
                entity.getY(),
                entity.getTimestamp()
        );
    }
}
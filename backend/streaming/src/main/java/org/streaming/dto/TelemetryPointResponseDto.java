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
}
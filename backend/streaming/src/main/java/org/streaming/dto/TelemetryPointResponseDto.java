package org.streaming.dto;

import java.time.LocalDateTime;

public record TelemetryPointResponseDto(
        Long driverNumber,
        Integer x,
        Integer y,
        LocalDateTime timestamp
) {
}
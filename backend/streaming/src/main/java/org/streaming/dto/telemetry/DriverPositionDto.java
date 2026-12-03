package org.streaming.dto.telemetry;

import java.util.UUID;

public record DriverPositionDto(
        UUID driverId,
        Long driverNumber,
        String fullName,
        Integer x,
        Integer y
) {
}

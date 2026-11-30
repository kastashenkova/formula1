package org.streaming.dto.streaming;

import java.time.LocalDateTime;
import java.util.UUID;

public record TelemetryPointProjection(UUID driverId,
                                       Long driverNumber,
                                       String fullName,
                                       Integer x,
                                       Integer y,
                                       LocalDateTime timestamp) {
}


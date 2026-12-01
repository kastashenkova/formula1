package org.streaming.dto.streaming;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

public record TelemetryFrameDto(
        UUID raceId,
        LocalDateTime timestamp,
        int frameIndex,
        int totalFrames,
        boolean finished,
        List<DriverPositionDto> drivers
) {
}

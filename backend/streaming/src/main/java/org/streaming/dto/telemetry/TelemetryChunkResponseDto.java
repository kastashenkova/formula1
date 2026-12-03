package org.streaming.dto.telemetry;

import java.util.List;
import java.util.UUID;

public record TelemetryChunkResponseDto(
        UUID raceId,
        int page,
        int size,
        int totalPages,
        long totalElements,
        boolean last,
        List<TelemetryFrameDto> frames
) {
}

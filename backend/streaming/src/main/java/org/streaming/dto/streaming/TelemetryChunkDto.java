package org.streaming.dto.streaming;

import java.util.List;
import java.util.UUID;

public record TelemetryChunkDto(
        UUID raceId,
        int page,
        int size,
        int totalPages,
        long totalElements,
        boolean last,
        List<TelemetryFrameDto> frames
) {
}

package org.streaming.dto.streaming;

public record TelemetryChunkRequestDto(
        Integer page,
        Integer size
) {
    public int resolvedPage() {
        return page != null && page >= 0 ? page : 0;
    }

    public int resolvedSize() {
        if (size == null || size <= 0) {
            return 2000;
        }
        return Math.min(size, 5000);
    }
}

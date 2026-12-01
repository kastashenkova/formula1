package org.streaming.service;

import java.util.UUID;
import org.streaming.dto.streaming.TelemetryChunkDto;
import org.streaming.dto.streaming.TelemetryChunkRequestDto;

public interface TelemetryStreamService {
    TelemetryChunkDto getTelemetryChunk(UUID raceId, TelemetryChunkRequestDto request);
}

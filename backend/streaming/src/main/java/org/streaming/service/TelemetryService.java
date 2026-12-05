package org.streaming.service;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import org.streaming.dto.TelemetryPointResponseDto;

public interface TelemetryService {
    List<TelemetryPointResponseDto> getTelemetryPoints(
            UUID raceId,
            LocalDateTime from,
            Double duration
    );
}
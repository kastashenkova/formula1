package org.streaming.service;

import java.time.LocalDateTime;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.streaming.dto.TelemetryPointResponseDto;

public interface TelemetryService {
    Page<TelemetryPointResponseDto> getTelemetryPoints(
            UUID raceId,
            LocalDateTime from,
            LocalDateTime to,
            Pageable pageable
    );
}
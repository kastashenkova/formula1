package org.streaming.service.internal;

import jakarta.persistence.EntityNotFoundException;
import java.time.LocalDateTime;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.streaming.dto.TelemetryPointResponseDto;
import org.streaming.repository.RaceRepository;
import org.streaming.repository.TelemetryPointRepository;
import org.streaming.service.TelemetryService;

@Service
@RequiredArgsConstructor
public class TelemetryServiceImpl implements TelemetryService {
    private final TelemetryPointRepository telemetryRepository;
    private final RaceRepository raceRepository;

    @Override
    @Transactional(readOnly = true)
    public Page<TelemetryPointResponseDto> getTelemetryPoints(
            UUID raceId,
            LocalDateTime from,
            LocalDateTime to,
            Pageable pageable
    ) {
        if (from != null && to != null && from.isAfter(to)) {
            throw new IllegalArgumentException("'from' timestamp must not be after 'to' timestamp");
        }

        if (!raceRepository.existsById(raceId)) {
            throw new EntityNotFoundException("Race with id: " + raceId + " not found");
        }

        return telemetryRepository
                .findPageByRaceIdAndTimestampBetween(raceId, from, to, pageable)
                .map(TelemetryPointResponseDto::fromEntity);
    }
}

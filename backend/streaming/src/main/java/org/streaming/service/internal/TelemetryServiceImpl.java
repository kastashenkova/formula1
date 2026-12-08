package org.streaming.service.internal;

import jakarta.persistence.EntityNotFoundException;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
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
    public List<TelemetryPointResponseDto> getTelemetryPoints(
            UUID raceId,
            LocalDateTime from,
            Double duration
    ) {
        if (duration == null || !Double.isFinite(duration) || duration <= 0 || duration > 300) {
            throw new IllegalArgumentException("Duration must be between 0 and 300 seconds");
        }

        LocalDateTime to = from.plusNanos(Math.round(duration * 1_000_000_000L));

        var points = telemetryRepository.findAllByRaceIdAndTimestampBetween(raceId, from, to);
        if (points.isEmpty() && !raceRepository.existsById(raceId)) {
            throw new EntityNotFoundException(String.format("Race with id %s not found", raceId));
        }

        return points;
    }
}

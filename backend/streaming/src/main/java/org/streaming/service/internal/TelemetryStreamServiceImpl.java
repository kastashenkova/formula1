package org.streaming.service.internal;

import java.time.Duration;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.streaming.dto.streaming.DriverPositionDto;
import org.streaming.dto.streaming.TelemetryChunkDto;
import org.streaming.dto.streaming.TelemetryChunkRequestDto;
import org.streaming.dto.streaming.TelemetryFrameDto;
import org.streaming.dto.streaming.TelemetryPointProjection;
import org.streaming.repository.TelemetryPointRepository;
import org.streaming.service.TelemetryStreamService;

@Service
@RequiredArgsConstructor
public class TelemetryStreamServiceImpl implements TelemetryStreamService {

    private final TelemetryPointRepository telemetryRepository;

    @Override
    @Transactional(readOnly = true)
    public TelemetryChunkDto getTelemetryChunk(UUID raceId, TelemetryChunkRequestDto request) {
        TelemetryChunkRequestDto safeRequest = request != null
                ? request
                : new TelemetryChunkRequestDto(0, 2000);

        int pageNumber = safeRequest.resolvedPage();
        int pageSize = safeRequest.resolvedSize();

        Page<TelemetryPointProjection> page = telemetryRepository.findPageByRaceId(
                raceId,
                PageRequest.of(pageNumber, pageSize)
        );

        List<TelemetryFrameDto> frames = buildFrames(raceId, page);

        return new TelemetryChunkDto(
                raceId,
                page.getNumber(),
                page.getSize(),
                page.getTotalPages(),
                page.getTotalElements(),
                page.isLast(),
                frames
        );
    }

    private List<TelemetryFrameDto> buildFrames(UUID raceId, Page<TelemetryPointProjection> page) {
        List<TelemetryPointProjection> points = page.getContent();
        if (points.isEmpty()) {
            return List.of();
        }

        Map<LocalDateTime, Map<UUID, DriverPositionDto>> buckets = new LinkedHashMap<>();
        for (TelemetryPointProjection p : points) {
            LocalDateTime bucketTime = p.timestamp()
                    .truncatedTo(ChronoUnit.SECONDS)
                    .plus(Duration.ofMillis((p.timestamp().getNano() / 250_000_000) * 250L));

            buckets.computeIfAbsent(bucketTime, _ -> new LinkedHashMap<>())
                    .put(p.driverId(), new DriverPositionDto(
                            p.driverId(),
                            p.driverNumber(),
                            p.fullName(),
                            p.x(),
                            p.y()
                    ));
        }

        var entries = new ArrayList<>(buckets.entrySet());
        List<TelemetryFrameDto> frames = new ArrayList<>(entries.size());
        Map<UUID, DriverPositionDto> lastKnownPositions = new LinkedHashMap<>();

        for (int i = 0; i < entries.size(); i++) {
            var entry = entries.get(i);

            lastKnownPositions.putAll(entry.getValue());
            frames.add(new TelemetryFrameDto(
                    raceId,
                    entry.getKey(),
                    i,
                    entries.size(),
                    page.isLast() && i == entries.size() - 1,
                    new ArrayList<>(lastKnownPositions.values())
            ));
        }

        return frames;
    }
}

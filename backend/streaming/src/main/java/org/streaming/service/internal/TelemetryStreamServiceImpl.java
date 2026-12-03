package org.streaming.service.internal;

import java.time.Duration;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Queue;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.context.request.async.DeferredResult;
import org.streaming.dto.RaceImportedEvent;
import org.streaming.dto.telemetry.DriverPositionDto;
import org.streaming.dto.telemetry.TelemetryChunkRequestDto;
import org.streaming.dto.telemetry.TelemetryChunkResponseDto;
import org.streaming.dto.telemetry.TelemetryFrameDto;
import org.streaming.dto.telemetry.TelemetryPointProjection;
import org.streaming.repository.RaceRepository;
import org.streaming.repository.TelemetryPointRepository;
import org.streaming.service.TelemetryStreamService;

@Service
@RequiredArgsConstructor
public class TelemetryStreamServiceImpl implements TelemetryStreamService {

    private final TelemetryPointRepository telemetryRepository;
    private final RaceRepository raceRepository;
    private final RaceDataImporter raceDataImporter;
    protected final Map<UUID, Queue<PendingPoll>> waitingPolls = new ConcurrentHashMap<>();

    @Override
    public DeferredResult<ResponseEntity<TelemetryChunkResponseDto>> pollTelemetryChunk(UUID raceId,
                                                                                        TelemetryChunkRequestDto request) {
        if (request == null) {
            request = new TelemetryChunkRequestDto(0, 2000);
        }

        DeferredResult<ResponseEntity<TelemetryChunkResponseDto>> res = new DeferredResult<>(15000L);

        if (!raceDataImporter.isImporting(raceId)) {
            TelemetryChunkResponseDto existingChunk = getTelemetryChunk(raceId, request);
            if (!existingChunk.frames().isEmpty() || existingChunk.totalElements() > 0) {
                res.setResult(ResponseEntity.ok(existingChunk));
                return res;
            }

            if (!raceRepository.existsById(raceId)) {
                throw new EntityNotFoundException("Race with id: " + raceId + " not found");
            }
        }

        return queueThePoll(res, request, raceId);
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    @Override
    public void notifyTelemetryUpdated(RaceImportedEvent event) {
        Queue<PendingPoll> queue = waitingPolls.get(event.raceId());
        if (queue == null || queue.isEmpty()) {
            return;
        }

        var iterator = queue.iterator();
        while (iterator.hasNext()) {
            PendingPoll pending = iterator.next();
            if (event.status() == RaceImportedEvent.Status.FAILED) {
                iterator.remove();
                pending.result().setResult(ResponseEntity.unprocessableContent().build());
                continue;
            }

            if (pending.result().isSetOrExpired()) {
                iterator.remove();
                continue;
            }

            TelemetryChunkResponseDto chunk = getTelemetryChunk(event.raceId(),
                    pending.requestDto);

            if (!chunk.frames().isEmpty() || chunk.totalElements() > 0) {
                iterator.remove();
                pending.result().setResult(ResponseEntity.ok(chunk));
            }
        }
    }

    private DeferredResult<ResponseEntity<TelemetryChunkResponseDto>> queueThePoll(
            DeferredResult<ResponseEntity<TelemetryChunkResponseDto>> res,
            TelemetryChunkRequestDto request,
            UUID raceId
    ) {
        PendingPoll pending = new PendingPoll(request, res);
        Queue<PendingPoll> queue = waitingPolls.computeIfAbsent(
                raceId, _ -> new ConcurrentLinkedQueue<>());
        queue.add(pending);

        res.onTimeout(() -> {
            queue.remove(pending);
            res.setResult(ResponseEntity.noContent().build());
        });

        res.onCompletion(() -> {
            queue.remove(pending);
            if (queue.isEmpty()) {
                waitingPolls.remove(raceId, queue);
            }
        });

        if (!raceDataImporter.isImporting(raceId)) {
            TelemetryChunkResponseDto createdChunk = getTelemetryChunk(raceId, request);
            if ((!createdChunk.frames().isEmpty() || createdChunk.totalElements() > 0)
                    && queue.remove(pending)) {
                res.setResult(ResponseEntity.ok(createdChunk));
            }
        }

        return res;
    }

    private TelemetryChunkResponseDto getTelemetryChunk(UUID raceId, TelemetryChunkRequestDto request) {
        int pageNumber = request.resolvedPage();
        int pageSize = request.resolvedSize();

        Page<TelemetryPointProjection> page = telemetryRepository.findPageByRaceId(
                raceId,
                PageRequest.of(pageNumber, pageSize)
        );

        List<TelemetryFrameDto> frames = buildFrames(raceId, page);

        return new TelemetryChunkResponseDto(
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

    public record PendingPoll(
            TelemetryChunkRequestDto requestDto,
            DeferredResult<ResponseEntity<TelemetryChunkResponseDto>> result
    ) {
    }
}

package org.streaming.service.internal;

import lombok.RequiredArgsConstructor;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.streaming.dto.streaming.DriverPositionDto;
import org.streaming.dto.streaming.StreamControlDto;
import org.streaming.dto.streaming.TelemetryFrameDto;
import org.streaming.dto.streaming.TelemetryPointProjection;
import org.streaming.repository.TelemetryPointRepository;
import org.streaming.service.TelemetryStreamService;

@Service
@RequiredArgsConstructor
public class TelemetryStreamServiceImpl implements TelemetryStreamService {

    private static final Logger log = LoggerFactory.getLogger(TelemetryStreamServiceImpl.class);
    private static final long BASE_TICK_MS = 250L;

    private final TelemetryPointRepository telemetryRepository;
    private final SimpMessagingTemplate messagingTemplate;
    private final ScheduledExecutorService scheduler = Executors.newScheduledThreadPool(2);
    private final Map<UUID, PlaybackSession> sessions = new ConcurrentHashMap<>();

    @Override
    public void handleControl(UUID raceId, StreamControlDto controlDto) {
        if (controlDto == null || controlDto.action() == null) {
            return;
        }

        switch (controlDto.action()) {
            case START -> start(raceId,
                    controlDto.speed() != null && controlDto.speed() > 0 ? controlDto.speed() : 1.0);

            case PAUSE -> {
                PlaybackSession s = sessions.get(raceId);
                if (s != null) {
                    s.paused.set(true);
                }
            }

            case RESUME -> {
                PlaybackSession s = sessions.get(raceId);
                if (s != null) {
                    s.paused.set(false);
                }
            }

            case STOP -> stop(raceId);

            case SET_SPEED -> {
                PlaybackSession s = sessions.get(raceId);
                if (s != null && controlDto.speed() != null && controlDto.speed() > 0) {
                    s.speed.set(controlDto.speed());
                    reschedule(raceId, s);
                }
            }
        }
    }

    private void stop(UUID raceId) {
        PlaybackSession session = sessions.remove(raceId);

        if (session != null) {
            session.cancel();
        }
    }

    private void start(UUID raceId, double initialSpeed) {
        stop(raceId);

        List<TelemetryPointProjection> points = telemetryRepository.findAllByRaceIdOrdered(raceId);
        if (points.isEmpty()) {
            return;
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
                    i == entries.size() - 1,
                    new ArrayList<>(lastKnownPositions.values())
            ));
        }

        PlaybackSession session = new PlaybackSession(frames, initialSpeed);
        PlaybackSession previous = sessions.put(raceId, session);
        if (previous != null) {
            previous.cancel();
        }
        reschedule(raceId, session);
    }

    private void reschedule(UUID raceId, PlaybackSession session) {
        synchronized (session.lock) {
            if (session.cancelled.get()) {
                return;
            }
            if (session.future != null) {
                session.future.cancel(false);
            }
            long periodMs = Math.max(25L, Math.round(BASE_TICK_MS / session.speed.get()));
            session.future = scheduler.scheduleAtFixedRate(
                    () -> tick(raceId, session),
                    0,
                    periodMs,
                    TimeUnit.MILLISECONDS
            );
        }
    }

    private void tick(UUID raceId, PlaybackSession session) {
        try {
            if (session.paused.get() || session.cancelled.get()) {
                return;
            }

            int index = session.cursor.getAndIncrement();
            if (index >= session.frames.size()) {
                stop(raceId);
                return;
            }

            messagingTemplate.convertAndSend(
                    String.format("/topic/races/%s/telemetry", raceId),
                    session.frames.get(index));
        } catch (Exception e) {
            log.error("Failed to broadcast telemetry frame for race {}", raceId, e);
        }
    }

    @PreDestroy
    public void shutdown() {
        sessions.values().forEach(PlaybackSession::cancel);
        sessions.clear();
        scheduler.shutdownNow();
    }

    private static class PlaybackSession {
        final Object lock = new Object();
        final List<TelemetryFrameDto> frames;
        final AtomicInteger cursor = new AtomicInteger(0);
        final AtomicBoolean paused = new AtomicBoolean(false);
        final AtomicBoolean cancelled = new AtomicBoolean(false);
        final AtomicReference<Double> speed;
        ScheduledFuture<?> future;

        PlaybackSession(List<TelemetryFrameDto> frames, double speed) {
            this.frames = frames;
            this.speed = new AtomicReference<>(speed);
        }

        void cancel() {
            synchronized (lock) {
                cancelled.set(true);
                if (future != null) {
                    future.cancel(false);
                }
            }
        }
    }
}

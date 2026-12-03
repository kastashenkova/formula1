package org.streaming.service;

import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.context.request.async.DeferredResult;
import org.streaming.dto.RaceImportedEvent;
import org.streaming.dto.telemetry.TelemetryChunkResponseDto;
import org.streaming.dto.telemetry.TelemetryChunkRequestDto;

public interface TelemetryStreamService {
    DeferredResult<ResponseEntity<TelemetryChunkResponseDto>> pollTelemetryChunk(UUID raceId,
                                                                                 TelemetryChunkRequestDto request);

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void notifyTelemetryUpdated(RaceImportedEvent event);
}

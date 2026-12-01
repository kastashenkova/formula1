package org.example.controller;

import java.util.UUID;
import org.springframework.messaging.handler.annotation.DestinationVariable;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.messaging.simp.annotation.SendToUser;
import org.springframework.stereotype.Controller;
import org.streaming.dto.streaming.TelemetryChunkDto;
import org.streaming.dto.streaming.TelemetryChunkRequestDto;
import org.streaming.service.TelemetryStreamService;

@Controller
public class TelemetryWebSocketController {

    private final TelemetryStreamService streamService;

    public TelemetryWebSocketController(TelemetryStreamService streamService) {
        this.streamService = streamService;
    }

    @MessageMapping("/races/{raceId}/telemetry")
    @SendToUser("/queue/races/{raceId}/telemetry")
    public TelemetryChunkDto getTelemetryChunk(
            @DestinationVariable UUID raceId,
            @Payload(required = false) TelemetryChunkRequestDto request) {
        return streamService.getTelemetryChunk(raceId, request);
    }
}

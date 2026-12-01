package org.example.controller;

import java.util.UUID;
import org.springframework.messaging.handler.annotation.DestinationVariable;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.stereotype.Controller;
import org.streaming.dto.streaming.StreamControlDto;
import org.streaming.service.TelemetryStreamService;

@Controller
public class TelemetryWebSocketController {
    private final TelemetryStreamService streamService;

    public TelemetryWebSocketController(TelemetryStreamService streamService) {
        this.streamService = streamService;
    }

    @MessageMapping("/races/{raceId}/control")
    public void controlStream(@DestinationVariable UUID raceId, StreamControlDto command) {
        streamService.handleControl(raceId, command);
    }
}

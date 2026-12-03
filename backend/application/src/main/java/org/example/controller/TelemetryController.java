package org.example.controller;

import java.util.UUID;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.async.DeferredResult;
import org.streaming.dto.telemetry.TelemetryChunkResponseDto;
import org.streaming.dto.telemetry.TelemetryChunkRequestDto;
import org.streaming.service.TelemetryStreamService;

@RestController
@RequestMapping("/api/races/{raceId}/telemetry")
public class TelemetryController {

    private final TelemetryStreamService streamService;

    public TelemetryController(TelemetryStreamService streamService) {
        this.streamService = streamService;
    }

    @GetMapping("/poll")
    @Operation(summary = "Telemetry polling",
            description = "Poll a telemetry chunk")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Telemetry polled"),
            @ApiResponse(responseCode = "204", description = "Data is still importing"),
            @ApiResponse(responseCode = "404", description = "Telemetry not polled",
                    content = @Content(schema = @Schema(implementation = ProblemDetail.class))),
            @ApiResponse(responseCode = "422", description = "Import failed",
                    content = @Content(schema = @Schema(implementation = ProblemDetail.class))),
    })
    public DeferredResult<ResponseEntity<TelemetryChunkResponseDto>> pollTelemetry(
            @PathVariable UUID raceId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "2000") int size) {

        return streamService.pollTelemetryChunk(raceId, new TelemetryChunkRequestDto(page, size));
    }
}

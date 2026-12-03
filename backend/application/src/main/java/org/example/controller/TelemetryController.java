package org.example.controller;

import java.time.LocalDateTime;
import java.util.UUID;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.streaming.dto.TelemetryPointResponseDto;
import org.streaming.service.TelemetryService;

@RestController
@Tag(name = "Telemetry controller",
        description = "Endpoints for race telemetry")
@RequestMapping("/api/races/{raceId}/telemetry")
public class TelemetryController {

    private final TelemetryService telemetryService;

    public TelemetryController(TelemetryService telemetryService) {
        this.telemetryService = telemetryService;
    }

    @GetMapping
    @Operation(summary = "Get telemetry points",
            description = "Get paginated telemetry points for a race within an optional time range")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Telemetry points page"),
            @ApiResponse(responseCode = "400", description = "Invalid time range or pagination parameters",
                    content = @Content(schema = @Schema(implementation = ProblemDetail.class))),
            @ApiResponse(responseCode = "404", description = "Race not found",
                    content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    })
    public ResponseEntity<Page<TelemetryPointResponseDto>> getTelemetryPoints(
            @PathVariable UUID raceId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) LocalDateTime from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) LocalDateTime to,
            @ParameterObject @PageableDefault(size = 500) Pageable pageable
    ) {
        return ResponseEntity.ok(telemetryService.getTelemetryPoints(raceId, from, to, pageable));
    }
}

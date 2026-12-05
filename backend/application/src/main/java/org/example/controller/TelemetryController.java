package org.example.controller;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.Positive;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;
import org.streaming.dto.TelemetryPointResponseDto;
import org.streaming.service.TelemetryService;

@RestController
@Validated
@Tag(name = "Telemetry controller", description = "Endpoints for race telemetry")
@RequestMapping("/api/races/{raceId}/telemetry")
public class TelemetryController {

    private final TelemetryService telemetryService;

    public TelemetryController(TelemetryService telemetryService) {
        this.telemetryService = telemetryService;
    }

    @GetMapping
    @Operation(summary = "Get telemetry points",
            description = "Get telemetry points for a race within an optional time range")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Telemetry points list"),
            @ApiResponse(responseCode = "400", description = "Invalid time range or duration parameter",
                    content = @Content(schema = @Schema(implementation = ProblemDetail.class))),
            @ApiResponse(responseCode = "404", description = "Race not found",
                    content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    })
    public ResponseEntity<List<TelemetryPointResponseDto>> getTelemetryPoints(
            @PathVariable UUID raceId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) LocalDateTime from,
            @RequestParam(required = false) @Positive @DecimalMax("60.0") @DefaultValue("10.0") Double duration
    ) {
        return ResponseEntity.ok(telemetryService.getTelemetryPoints(raceId, from, duration));
    }
}

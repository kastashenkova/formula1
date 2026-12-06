package org.example.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.Positive;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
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
            description = "Get telemetry points for a race starting from a given timestamp within a duration window")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Telemetry points list"),
            @ApiResponse(responseCode = "400", description = "Invalid time range or duration parameter",
                    content = @Content(schema = @Schema(implementation = ProblemDetail.class))),
            @ApiResponse(responseCode = "404", description = "Race not found",
                    content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    })
    public ResponseEntity<List<TelemetryPointResponseDto>> getTelemetryPoints(
            @PathVariable UUID raceId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) LocalDateTime from,
            @RequestParam(defaultValue = "10.0") @Positive @DecimalMax("60.0") Double duration
    ) {
        return ResponseEntity.ok(telemetryService.getTelemetryPoints(raceId, from, duration));
    }
}

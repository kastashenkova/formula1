package org.example.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.net.URI;
import java.security.Principal;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;
import org.streaming.dto.DriverResponseDto;
import org.streaming.dto.RaceImportResponseDto;
import org.streaming.dto.RaceRequestDto;
import org.streaming.dto.RaceResponseDto;
import org.streaming.enums.RaceImportStatus;
import org.streaming.service.RaceService;

@RestController
@Tag(name = "Race controller",
        description = "Endpoints for managing races")
@RequestMapping("/api/races")
public class RaceController {

    private final RaceService raceService;

    public RaceController(RaceService raceService) {
        this.raceService = raceService;
    }

    @PostMapping
    @Operation(summary = "Race creation",
            description = "Create a new race")
    @PreAuthorize("hasRole('ADMIN')")
    @ApiResponses({
            @ApiResponse(responseCode = "202", description = "Race created, import started"),
            @ApiResponse(responseCode = "200", description = "Race already exists, its id is returned"),
            @ApiResponse(responseCode = "400", description = "Invalid data request", content = @Content(schema = @Schema(implementation = ProblemDetail.class))),
            @ApiResponse(responseCode = "404", description = "Race is not found in OpenF1", content = @Content(schema = @Schema(implementation = ProblemDetail.class))),
            @ApiResponse(responseCode = "409", description = "Race already exists", content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    })
    public ResponseEntity<RaceImportResponseDto> create(@RequestBody @Valid RaceRequestDto requestDto, Principal principal) {
        var created = raceService.addRace(requestDto, principal.getName());

        if (created.alreadyExists()) {
            return ResponseEntity.ok(created);
        }

        URI location = ServletUriComponentsBuilder
                .fromCurrentRequest()
                .path("/{id}")
                .buildAndExpand(created.raceId())
                .toUri();

        return ResponseEntity.accepted().location(location).body(created);
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get race",
            description = "Get an existing race by its id")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Race found"),
            @ApiResponse(responseCode = "404", description = "Race not found", content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    })
    public ResponseEntity<RaceResponseDto> getRace(@PathVariable UUID id) {
        RaceResponseDto race = raceService.getRace(id);

        return ResponseEntity.ok(race);
    }

    @GetMapping
    @Operation(summary = "Get races",
            description = "Get all existing races, optionally filtered by import status")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Races list"),
            @ApiResponse(responseCode = "400", description = "Invalid sort property or import status",
                    content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    })
    public ResponseEntity<Page<RaceResponseDto>> getRaces(
            @RequestParam(name = "import_status", required = false) RaceImportStatus importStatus,
            Pageable pageable) {
        Page<RaceResponseDto> races = raceService.getRaces(importStatus, pageable);

        return ResponseEntity.ok(races);
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete a certain race",
            description = "Delete a race by its id")
    @PreAuthorize("hasRole('ADMIN')")
    @ApiResponses({
            @ApiResponse(responseCode = "204", description = "Race deleted successfully"),
            @ApiResponse(responseCode = "404", description = "Race not found", content = @Content(schema = @Schema(implementation = ProblemDetail.class))),
            @ApiResponse(responseCode = "409", description = "Race import is still in progress", content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    })
    public ResponseEntity<Void> deleteRace(@PathVariable UUID id) {
        raceService.deleteRace(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id}/drivers")
    @Operation(summary = "Get drivers",
            description = "Get drivers of the existing race")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Race drivers list"),
            @ApiResponse(responseCode = "400", description = "Invalid sort property",
                    content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    })
    public ResponseEntity<Page<DriverResponseDto>> getDrivers(@PathVariable UUID id, Pageable pageable) {
        Page<DriverResponseDto> drivers = raceService.getDrivers(id, pageable);

        return ResponseEntity.ok(drivers);
    }
}

package org.example.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.streaming.dto.CarAnalysisResponseDto;
import org.streaming.dto.CarImagePayload;
import org.streaming.enums.AnalysisStatus;
import org.streaming.enums.F1Driver;
import org.streaming.enums.F1Team;
import org.streaming.service.CarRecognitionService;

@RestController
@Tag(name = "Car recognition controller",
        description = "Recognize F1 teams on car photos with a local vision model")
@RequestMapping("/api/vision/cars")
public class CarRecognitionController {

    private final CarRecognitionService carRecognitionService;

    public CarRecognitionController(CarRecognitionService carRecognitionService) {
        this.carRecognitionService = carRecognitionService;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Recognize car and persist image in DB")
    @ApiResponses({
            @ApiResponse(responseCode = "201", description = "Image analyzed and stored"),
            @ApiResponse(responseCode = "400", description = "Missing or unsupported image", content = @Content(schema = @Schema(implementation = ProblemDetail.class))),
            @ApiResponse(responseCode = "413", description = "Image is too large", content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    })
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<CarAnalysisResponseDto> analyze(@RequestPart("file") MultipartFile file,
                                                          @RequestParam(required = false) UUID raceId,
                                                          @RequestParam(required = false) Long driverNumber) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(carRecognitionService.analyze(file, raceId, driverNumber));
    }

    @GetMapping("/{id}/image")
    @Operation(summary = "Get stored car image bytes")
    public ResponseEntity<byte[]> getImage(@PathVariable UUID id) {
        CarImagePayload payload = carRecognitionService.getImage(id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(payload.contentType()))
                .cacheControl(CacheControl.maxAge(1, TimeUnit.DAYS).cachePublic())
                .body(payload.data());
    }

    @GetMapping("/race/{raceId}")
    @Operation(summary = "Get latest attached car images for all drivers of a race")
    public ResponseEntity<List<CarAnalysisResponseDto>> getRaceDriverCars(@PathVariable UUID raceId) {
        return ResponseEntity.ok(carRecognitionService.getDriverCarsForRace(raceId));
    }

    @GetMapping
    @Operation(summary = "Get analyzes",
            description = "Get paginated analysis history with optional filtering by status, team, and driver")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Analyzes list"),
            @ApiResponse(responseCode = "400", description = "Invalid filter parameter, enum value, or sort property",
                    content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    })
    public ResponseEntity<Page<CarAnalysisResponseDto>> getHistory(
            @Parameter(description = "Filter by analysis status (SUCCESS or FALLBACK)")
            @RequestParam(required = false) AnalysisStatus status,
            @Parameter(description = "Filter by recognized F1 team")
            @RequestParam(required = false) F1Team team,
            @Parameter(description = "Filter by recognized driver name")
            @RequestParam(required = false) F1Driver driver,
            @ParameterObject
            @PageableDefault(sort = "createdAt", direction = Sort.Direction.DESC) Pageable pageable) {

        return ResponseEntity.ok(carRecognitionService.getAnalyzes(status, team, driver, pageable));
    }
}

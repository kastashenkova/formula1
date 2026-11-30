package org.example.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.streaming.dto.CarAnalysisResponseDto;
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
    @Operation(summary = "Recognize car",
            description = "Upload a JPEG, PNG or WebP photo (up to 5 MB) and get the recognized team. "
                    + "If the model is unavailable the analysis is stored with status FALLBACK")
    @ApiResponses({
            @ApiResponse(responseCode = "201", description = "Image analyzed and stored"),
            @ApiResponse(responseCode = "400", description = "Missing or unsupported image", content = @Content(schema = @Schema(implementation = ProblemDetail.class))),
            @ApiResponse(responseCode = "413", description = "Image is too large", content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    })
    public ResponseEntity<CarAnalysisResponseDto> analyze(@RequestPart("file") MultipartFile file) {
        return ResponseEntity.status(HttpStatus.CREATED).body(carRecognitionService.analyze(file));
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
            @Parameter(description = "Case-insensitive substring match on driver name")
            @RequestParam(required = false) F1Driver driver,
            @ParameterObject
            @PageableDefault(sort = "createdAt", direction = Sort.Direction.DESC) Pageable pageable) {

        return ResponseEntity.ok(carRecognitionService.getAnalyzes(status, team, driver, pageable));
    }
}

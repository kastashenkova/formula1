package org.streaming.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.LocalDateTime;
import java.util.UUID;
import org.streaming.entity.CarAnalysisEntity;
import org.streaming.enums.AnalysisStatus;
import tools.jackson.databind.json.JsonMapper;

public record CarAnalysisResponseDto(
        UUID id,
        @JsonProperty("file_name")
        String fileName,
        @JsonProperty("content_type")
        String contentType,
        @JsonProperty("file_size")
        long fileSize,
        CarRecognition result,
        AnalysisStatus status,
        @JsonProperty("error_message")
        String errorMessage,
        @JsonProperty("processing_time_ms")
        long processingTimeMs,
        @JsonProperty("created_at")
        LocalDateTime createdAt,
        @JsonProperty("race_id")
        UUID raceId,
        @JsonProperty("driver_number")
        Long driverNumber,
        @JsonProperty("image_url")
        String imageUrl
) {
    public CarAnalysisResponseDto(
            UUID id,
            String fileName,
            String contentType,
            long fileSize,
            CarRecognition result,
            AnalysisStatus status,
            String errorMessage,
            long processingTimeMs,
            LocalDateTime createdAt
    ) {
        this(
                id,
                fileName,
                contentType,
                fileSize,
                result,
                status,
                errorMessage,
                processingTimeMs,
                createdAt,
                null,
                null,
                null
        );
    }

    public static CarAnalysisResponseDto fromEntityAndResult(CarAnalysisEntity entity, CarRecognition result) {
        String imageUrl = entity.getImageData() != null && entity.getImageData().length > 0
                ? "/api/vision/cars/" + entity.getId() + "/image"
                : null;

        return new CarAnalysisResponseDto(
                entity.getId(),
                entity.getFileName(),
                entity.getContentType(),
                entity.getFileSize(),
                result,
                entity.getStatus(),
                entity.getErrorMessage(),
                entity.getProcessingTimeMs(),
                entity.getCreatedAt(),
                entity.getRaceId(),
                entity.getDriverNumber(),
                imageUrl
        );
    }

    public static CarAnalysisResponseDto fromEntity(CarAnalysisEntity entity, JsonMapper jsonMapper) {
        CarRecognition result = jsonMapper.readValue(entity.getResultJson(), CarRecognition.class);
        return fromEntityAndResult(entity, result);
    }
}

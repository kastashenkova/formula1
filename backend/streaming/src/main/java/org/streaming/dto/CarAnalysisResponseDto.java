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
        LocalDateTime createdAt
) {
    public static CarAnalysisResponseDto fromEntityAndResult(CarAnalysisEntity entity, CarRecognition result) {
        return new CarAnalysisResponseDto(
                entity.getId(),
                entity.getFileName(),
                entity.getContentType(),
                entity.getFileSize(),
                result,
                entity.getStatus(),
                entity.getErrorMessage(),
                entity.getProcessingTimeMs(),
                entity.getCreatedAt()
        );
    }

    public static CarAnalysisResponseDto fromEntity(CarAnalysisEntity entity, JsonMapper jsonMapper) {
        return new CarAnalysisResponseDto(
                entity.getId(),
                entity.getFileName(),
                entity.getContentType(),
                entity.getFileSize(),
                jsonMapper.readValue(entity.getResultJson(), CarRecognition.class),
                entity.getStatus(),
                entity.getErrorMessage(),
                entity.getProcessingTimeMs(),
                entity.getCreatedAt()
        );
    }
}

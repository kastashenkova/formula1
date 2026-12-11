package org.streaming.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import java.util.Objects;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import org.streaming.enums.AnalysisStatus;
import org.streaming.enums.F1Team;

@Entity
@Getter
@Setter
@NoArgsConstructor
@Table(name = "car_analyses")
public class CarAnalysisEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "file_name", nullable = false)
    private String fileName;

    @Column(name = "content_type", nullable = false, length = 100)
    private String contentType;

    @Column(name = "file_size", nullable = false)
    private long fileSize;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private F1Team team;

    @Column(name = "car_number")
    private Integer carNumber;

    @Column(length = 100)
    private String driver;

    @Column(nullable = false)
    private double confidence;

    @Column(name = "result_json", nullable = false, columnDefinition = "text")
    private String resultJson;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private AnalysisStatus status;

    @Column(name = "error_message", length = 2048)
    private String errorMessage;

    @Column(name = "processing_time_ms", nullable = false)
    private long processingTimeMs;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @JdbcTypeCode(SqlTypes.BINARY)
    @Column(name = "image_data", columnDefinition = "bytea")
    private byte[] imageData;

    @Column(name = "race_id")
    private UUID raceId;

    @Column(name = "driver_number")
    private Long driverNumber;

    public CarAnalysisEntity(String fileName, String contentType, long fileSize, F1Team team,
                             Integer carNumber, String driver, double confidence, String resultJson,
                             AnalysisStatus status, String errorMessage, long processingTimeMs,
                             LocalDateTime createdAt, byte[] imageData, UUID raceId, Long driverNumber) {
        this.fileName = fileName;
        this.contentType = contentType;
        this.fileSize = fileSize;
        this.team = team;
        this.carNumber = carNumber;
        this.driver = driver;
        this.confidence = confidence;
        this.resultJson = resultJson;
        this.status = status;
        this.errorMessage = errorMessage;
        this.processingTimeMs = processingTimeMs;
        this.createdAt = createdAt;
        this.imageData = imageData;
        this.raceId = raceId;
        this.driverNumber = driverNumber;
    }

    @Override
    public boolean equals(Object o) {
        if (o == null || getClass() != o.getClass()) return false;
        CarAnalysisEntity that = (CarAnalysisEntity) o;
        return Objects.equals(id, that.id);
    }

    @Override
    public int hashCode() {
        return Objects.hashCode(id);
    }
}

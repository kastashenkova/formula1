package org.streaming.service;

import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.web.multipart.MultipartFile;
import org.streaming.dto.CarAnalysisResponseDto;
import org.streaming.dto.CarImagePayload;
import org.streaming.enums.AnalysisStatus;
import org.streaming.enums.F1Driver;
import org.streaming.enums.F1Team;

public interface CarRecognitionService {

    CarAnalysisResponseDto analyze(MultipartFile image);

    CarAnalysisResponseDto analyze(MultipartFile image, UUID raceId, Long driverNumber);

    Page<CarAnalysisResponseDto> getAnalyzes(
            AnalysisStatus status,
            F1Team team,
            F1Driver driver,
            Pageable pageable
    );

    CarImagePayload getImage(UUID id);

    List<CarAnalysisResponseDto> getDriverCarsForRace(UUID raceId);
}

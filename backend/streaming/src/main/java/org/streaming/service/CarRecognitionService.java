package org.streaming.service;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.web.multipart.MultipartFile;
import org.streaming.dto.CarAnalysisResponseDto;
import org.streaming.enums.AnalysisStatus;
import org.streaming.enums.F1Team;

public interface CarRecognitionService {

    CarAnalysisResponseDto analyze(MultipartFile image);

    Page<CarAnalysisResponseDto> getAnalyzes(
            AnalysisStatus status,
            F1Team team,
            String driver,
            Pageable pageable
    );
}

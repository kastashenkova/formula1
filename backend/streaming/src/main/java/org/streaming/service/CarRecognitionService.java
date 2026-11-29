package org.streaming.service;

import org.springframework.web.multipart.MultipartFile;
import org.streaming.dto.CarAnalysisResponseDto;

public interface CarRecognitionService {

    CarAnalysisResponseDto analyze(MultipartFile image);
}

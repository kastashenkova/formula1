package org.streaming.service;

import java.util.UUID;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.validation.annotation.Validated;
import org.streaming.dto.DriverResponseDto;
import org.streaming.dto.RaceImportResponseDto;
import org.streaming.dto.RaceRequestDto;
import org.streaming.dto.RaceResponseDto;
import org.streaming.enums.RaceImportStatus;
import org.streaming.validation.OnCreate;

@Validated
public interface RaceService {
    RaceResponseDto getRace(UUID raceId);
    Page<RaceResponseDto> getRaces(RaceImportStatus importStatus, Pageable pageable);

    @Validated(OnCreate.class)
    RaceImportResponseDto addRace(@Valid RaceRequestDto raceRequestDto, String requestedBy);

    void deleteRace(UUID id);

    Page<DriverResponseDto> getDrivers(UUID raceId, Pageable pageable);
}

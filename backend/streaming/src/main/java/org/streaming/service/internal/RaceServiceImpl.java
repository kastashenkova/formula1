package org.streaming.service.internal;

import jakarta.persistence.EntityNotFoundException;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import org.audit.AuditAction;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;
import org.streaming.batch.RaceImportJobRunner;
import org.streaming.clients.RaceHTTPClient;
import org.streaming.dto.DriverResponseDto;
import org.streaming.dto.RaceApiResponseDto;
import org.streaming.dto.RaceImportResponseDto;
import org.streaming.dto.RaceRequestDto;
import org.streaming.dto.RaceResponseDto;
import org.streaming.entity.RaceEntity;
import org.streaming.enums.RaceImportStatus;
import org.streaming.exception.DuplicateRaceException;
import org.streaming.exception.InvalidRaceImportDataStatusException;
import org.streaming.exception.RaceNotFound;
import org.streaming.repository.DriverRepository;
import org.streaming.repository.RaceRepository;
import org.streaming.service.RaceService;

@Service
@Transactional
@Validated
public class RaceServiceImpl implements RaceService {
    private static final String RACE_NOT_FOUND_MSG = "Race with id %s not found";
    private static final Logger log = LoggerFactory.getLogger(RaceServiceImpl.class);

    private final RaceRepository raceRepository;
    private final DriverRepository driverRepository;
    private final RaceHTTPClient raceHTTPClient;
    private final RaceImportJobRunner raceImportJobRunner;
    private final RaceDataCleaner raceDataCleaner;

    public RaceServiceImpl(RaceRepository raceRepository,
                           DriverRepository driverRepository,
                           RaceHTTPClient raceHTTPClient,
                           RaceImportJobRunner raceImportJobRunner,
                           RaceDataCleaner raceDataCleaner) {
        this.raceRepository = raceRepository;
        this.driverRepository = driverRepository;
        this.raceHTTPClient = raceHTTPClient;
        this.raceImportJobRunner = raceImportJobRunner;
        this.raceDataCleaner = raceDataCleaner;
    }

    @Override
    @Transactional(readOnly = true)
    public RaceResponseDto getRace(UUID raceId) {
        RaceEntity raceEntity = raceRepository.findByIdWithDetails(raceId)
                .orElseThrow(() -> new EntityNotFoundException(
                        String.format(RACE_NOT_FOUND_MSG, raceId)));

        return RaceResponseDto.fromEntity(raceEntity);
    }

    @Override
    @Transactional(readOnly = true)
    public Page<RaceResponseDto> getRaces(RaceImportStatus importStatus, Pageable pageable) {
        var races = importStatus == null
                ? raceRepository.findAllWithDetails(pageable)
                : raceRepository.findByImportStatus(importStatus.name(), pageable);
        return races.map(RaceResponseDto::fromEntity);
    }

    @Override
    @AuditAction(action = "RACE_CREATION")
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public RaceImportResponseDto addRace(RaceRequestDto raceRequestDto, String requestedBy) {
        RaceApiResponseDto session = raceHTTPClient.fetchSession(raceRequestDto.year(), raceRequestDto.raceName())
                .orElseThrow(() -> new RaceNotFound(String.format("Race in %s in %d is not found",
                        raceRequestDto.raceName(), raceRequestDto.year())));

        Optional<RaceEntity> existing = raceRepository.findBySessionKey(session.sessionKey());
        if (existing.isPresent()) {
            return RaceImportResponseDto.existing(existing.get());
        }

        LocalDateTime raceDate = session.startDate().withOffsetSameInstant(ZoneOffset.UTC).toLocalDateTime();
        RaceEntity saved;
        try {
            saved = raceRepository.save(new RaceEntity(raceRequestDto.raceName(), raceDate, session.sessionKey()));
        } catch (DataIntegrityViolationException _) {
            return raceRepository.findBySessionKey(session.sessionKey())
                    .map(RaceImportResponseDto::existing)
                    .orElseThrow(() -> new DuplicateRaceException(String.format("Race in %s in %d already exists",
                            raceRequestDto.raceName(), raceRequestDto.year())));
        }

        log.info("Created race {}, starting import for session {}", saved.getRaceId(), session.sessionKey());

        try {
            raceImportJobRunner.startImport(saved.getRaceId(), session.sessionKey(), requestedBy);
        } catch (RuntimeException e) {
            raceDataCleaner.deleteRace(saved.getRaceId());
            throw e;
        }

        return RaceImportResponseDto.created(saved);
    }

    @Override
    @AuditAction(action = "RACE_DELETE")
    public void deleteRace(UUID id) {
        RaceEntity raceEntity = raceRepository.findById(id).orElseThrow(() ->
                new EntityNotFoundException(String.format(RACE_NOT_FOUND_MSG, id)));

        if (RaceImportStatus.PENDING.name().equals(raceEntity.getImportStatus())) {
            throw new InvalidRaceImportDataStatusException(
                    String.format("Race with id %s cannot be deleted while import is PENDING", id));
        }

        raceDataCleaner.deleteRace(id);
    }

    @Override
    @Transactional(readOnly = true)
    public Page<DriverResponseDto> getDrivers(UUID raceId, Pageable pageable) {
        RaceEntity raceEntity = raceRepository.findById(raceId)
                .orElseThrow(() -> new EntityNotFoundException(
                        String.format(RACE_NOT_FOUND_MSG, raceId)));

        return driverRepository.findByRaceOrderByFullName(raceEntity, pageable)
                .map(DriverResponseDto::fromEntity);
    }
}

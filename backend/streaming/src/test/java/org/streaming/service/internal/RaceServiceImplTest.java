package org.streaming.service.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.streaming.batch.RaceImportJobRunner;
import org.streaming.clients.RaceHTTPClient;
import org.streaming.dto.RaceApiResponseDto;
import org.streaming.dto.RaceImportResponseDto;
import org.streaming.dto.RaceRequestDto;
import org.streaming.entity.RaceEntity;
import org.streaming.exception.RaceNotFound;
import org.streaming.repository.DriverRepository;
import org.streaming.repository.RaceRepository;

@ExtendWith(MockitoExtension.class)
class RaceServiceImplTest {

    private static final String REQUESTED_BY = "admin@ukma.edu.ua";
    private static final RaceRequestDto REQUEST = new RaceRequestDto(null, "Monaco", 2024);
    private static final RaceApiResponseDto SESSION =
            new RaceApiResponseDto(9523, OffsetDateTime.parse("2024-05-26T15:00:00+02:00"));
    private static final LocalDateTime RACE_DATE = LocalDateTime.of(2024, 5, 26, 13, 0);

    @Mock
    private RaceRepository raceRepository;

    @Mock
    private DriverRepository driverRepository;

    @Mock
    private RaceHTTPClient raceHTTPClient;

    @Mock
    private RaceImportJobRunner raceImportJobRunner;

    @Mock
    private RaceDataCleaner raceDataCleaner;

    private RaceServiceImpl service;

    @BeforeEach
    void setUp() {
        service = new RaceServiceImpl(raceRepository, driverRepository, raceHTTPClient, raceImportJobRunner,
                raceDataCleaner);
    }

    @Test
    void addRace_ShouldSaveRaceWithProviderDateAndStartImport() {
        UUID raceId = UUID.randomUUID();
        when(raceHTTPClient.fetchSession(2024, "Monaco")).thenReturn(Optional.of(SESSION));
        when(raceRepository.findBySessionKey(9523)).thenReturn(Optional.empty());
        when(raceRepository.save(any(RaceEntity.class))).thenAnswer(invocation -> {
            RaceEntity race = invocation.getArgument(0);
            race.setRaceId(raceId);
            return race;
        });

        RaceImportResponseDto response = service.addRace(REQUEST, REQUESTED_BY);

        ArgumentCaptor<RaceEntity> captor = ArgumentCaptor.forClass(RaceEntity.class);
        verify(raceRepository).save(captor.capture());
        assertThat(captor.getValue().getSessionKey()).isEqualTo(9523);
        assertThat(response).isEqualTo(new RaceImportResponseDto(raceId, 9523, "Monaco", RACE_DATE, false));
        verify(raceImportJobRunner).startImport(raceId, 9523, REQUESTED_BY);
    }

    @Test
    void addRace_ShouldThrowRaceNotFound_WhenProviderHasNoRace() {
        when(raceHTTPClient.fetchSession(2024, "Monaco")).thenReturn(Optional.empty());

        assertThrows(RaceNotFound.class, () -> service.addRace(REQUEST, REQUESTED_BY));

        verify(raceRepository, never()).save(any());
    }

    @Test
    void addRace_ShouldReturnExistingRace_WhenSessionAlreadyImported() {
        RaceEntity existing = existingRace();
        when(raceHTTPClient.fetchSession(2024, "Monaco")).thenReturn(Optional.of(SESSION));
        when(raceRepository.findBySessionKey(9523)).thenReturn(Optional.of(existing));

        RaceImportResponseDto response = service.addRace(REQUEST, REQUESTED_BY);

        assertThat(response).isEqualTo(new RaceImportResponseDto(existing.getRaceId(), 9523, "Monaco", RACE_DATE, true));
        verify(raceRepository, never()).save(any());
        verify(raceImportJobRunner, never()).startImport(any(), any(), any());
    }

    @Test
    void addRace_ShouldReturnExistingRace_WhenConcurrentRequestInsertedSameSession() {
        RaceEntity existing = existingRace();
        when(raceHTTPClient.fetchSession(2024, "Monaco")).thenReturn(Optional.of(SESSION));
        when(raceRepository.findBySessionKey(9523)).thenReturn(Optional.empty(), Optional.of(existing));
        when(raceRepository.save(any(RaceEntity.class)))
                .thenThrow(new DataIntegrityViolationException("uk_races_session_key"));

        RaceImportResponseDto response = service.addRace(REQUEST, REQUESTED_BY);

        assertThat(response.alreadyExists()).isTrue();
        assertThat(response.raceId()).isEqualTo(existing.getRaceId());
        verify(raceImportJobRunner, never()).startImport(any(), any(), any());
    }

    @Test
    void addRace_ShouldRemoveRace_WhenImportCannotBeStarted() {
        UUID raceId = UUID.randomUUID();
        when(raceHTTPClient.fetchSession(2024, "Monaco")).thenReturn(Optional.of(SESSION));
        when(raceRepository.findBySessionKey(9523)).thenReturn(Optional.empty());
        when(raceRepository.save(any(RaceEntity.class))).thenAnswer(invocation -> {
            RaceEntity race = invocation.getArgument(0);
            race.setRaceId(raceId);
            return race;
        });
        doThrow(new IllegalStateException("job could not be started"))
                .when(raceImportJobRunner).startImport(raceId, 9523, REQUESTED_BY);

        assertThrows(IllegalStateException.class, () -> service.addRace(REQUEST, REQUESTED_BY));

        verify(raceDataCleaner).deleteRace(raceId);
    }

    private static RaceEntity existingRace() {
        RaceEntity race = new RaceEntity("Monaco", RACE_DATE, 9523);
        race.setRaceId(UUID.randomUUID());
        return race;
    }
}

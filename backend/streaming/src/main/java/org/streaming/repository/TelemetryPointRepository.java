package org.streaming.repository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import org.streaming.dto.TelemetryPointResponseDto;
import org.streaming.entity.TelemetryPointEntity;

@Repository
public interface TelemetryPointRepository extends JpaRepository<TelemetryPointEntity, UUID> {

    @Modifying
    @Query("""
            DELETE FROM TelemetryPointEntity p
            WHERE p.driver.id IN (SELECT d.id FROM DriverEntity d WHERE d.race.raceId = :raceId)
            """)
    void deleteAllByRaceId(@Param("raceId") UUID raceId);

    @Query("""
        SELECT new org.streaming.dto.TelemetryPointResponseDto(
            d.driverNumber,
            p.x,
            p.y,
            p.timestamp
        )
        FROM TelemetryPointEntity p
        JOIN p.driver d
        WHERE d.race.raceId = :raceId
          AND p.timestamp >= :from
          AND p.timestamp < :to
        ORDER BY p.timestamp ASC, p.id ASC
        """)
    List<TelemetryPointResponseDto> findAllByRaceIdAndTimestampBetween(
            @Param("raceId") UUID raceId,
            @Param("from") LocalDateTime from,
            @Param("to") LocalDateTime to
    );
}

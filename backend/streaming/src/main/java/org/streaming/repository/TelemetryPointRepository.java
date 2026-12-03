package org.streaming.repository;

import java.time.LocalDateTime;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import org.streaming.entity.TelemetryPointEntity;

@Repository
public interface TelemetryPointRepository extends JpaRepository<TelemetryPointEntity, UUID> {

    @Modifying
    @Query("""
            DELETE FROM TelemetryPointEntity p
            WHERE p.driver.id IN (SELECT d.id FROM DriverEntity d WHERE d.race.raceId = :raceId)
            """)
    void deleteAllByRaceId(@Param("raceId") UUID raceId);

    @Query(
            value = """
                SELECT p
                FROM TelemetryPointEntity p
                JOIN FETCH p.driver d
                WHERE d.race.raceId = :raceId
                  AND (CAST(:from AS timestamp) IS NULL OR p.timestamp >= :from)
                  AND (CAST(:to AS timestamp) IS NULL OR p.timestamp <= :to)
                ORDER BY p.timestamp ASC, p.id ASC
                """,
            countQuery = """
                SELECT COUNT(p)
                FROM TelemetryPointEntity p
                WHERE p.driver.race.raceId = :raceId
                  AND (CAST(:from AS timestamp) IS NULL OR p.timestamp >= :from)
                  AND (CAST(:to AS timestamp) IS NULL OR p.timestamp <= :to)
                """
    )
    Page<TelemetryPointEntity> findPageByRaceIdAndTimestampBetween(
            @Param("raceId") UUID raceId,
            @Param("from") LocalDateTime from,
            @Param("to") LocalDateTime to,
            Pageable pageable
    );
}

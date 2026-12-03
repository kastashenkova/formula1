package org.streaming.repository;

import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.streaming.dto.telemetry.TelemetryPointProjection;
import org.streaming.entity.TelemetryPointEntity;

public interface TelemetryPointRepository extends JpaRepository<TelemetryPointEntity, UUID> {

    @Modifying
    @Query("""
            DELETE FROM TelemetryPointEntity p
            WHERE p.driver.id IN (SELECT d.id FROM DriverEntity d WHERE d.race.raceId = :raceId)
            """)
    void deleteAllByRaceId(@Param("raceId") UUID raceId);

    @Query(
            value = """
                    SELECT p.driver.id AS driverId,
                           p.driver.driverNumber AS driverNumber,
                           p.driver.fullName AS fullName,
                           p.x AS x,
                           p.y AS y,
                           p.timestamp AS timestamp
                    FROM TelemetryPointEntity p
                    WHERE p.driver.race.raceId = :raceId
                    ORDER BY p.timestamp, p.id ASC
                    """,
            countQuery = """
                    SELECT COUNT(p)
                    FROM TelemetryPointEntity p
                    WHERE p.driver.race.raceId = :raceId
                    """
    )
    Page<TelemetryPointProjection> findPageByRaceId(@Param("raceId") UUID raceId, Pageable pageable);
}
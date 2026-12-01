package org.streaming.repository;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import org.streaming.dto.streaming.TelemetryPointProjection;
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
            SELECT new org.streaming.dto.streaming.TelemetryPointProjection(
                d.id,
                d.driverNumber,
                d.fullName,
                t.x,
                t.y,
                t.timestamp
            )
            FROM TelemetryPointEntity t
            JOIN t.driver d
            WHERE d.race.raceId = :raceId
            ORDER BY t.timestamp ASC
            """)
    List<TelemetryPointProjection> findAllByRaceIdOrdered(@Param("raceId") UUID raceId);
}

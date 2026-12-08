package org.streaming.repository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import org.streaming.entity.TelemetryDeadLetterEntity;

@Repository
public interface TelemetryDeadLetterRepository extends JpaRepository<TelemetryDeadLetterEntity, Long> {

    long countByDriverRaceRaceId(UUID raceId);

    @Query("""
        SELECT t FROM TelemetryDeadLetterEntity t
        JOIN FETCH t.driver d
        JOIN FETCH d.race r
        WHERE t.status = :status
          AND t.nextRetryAt <= :now
        ORDER BY t.nextRetryAt ASC
        """)
    List<TelemetryDeadLetterEntity> findReadyForRetry(
            @Param("status") String status,
            @Param("now") LocalDateTime now,
            Pageable pageable
    );

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM TelemetryDeadLetterEntity t WHERE t.driver.race.raceId = :raceId")
    void deleteAllByRaceId(@Param("raceId") UUID raceId);
}

package org.streaming.repository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import org.streaming.entity.TelemetryDeadLetterEntity;

@Repository
public interface TelemetryDeadLetterRepository extends JpaRepository<TelemetryDeadLetterEntity, Long> {

    long countByDriverRaceRaceId(UUID raceId);

    boolean existsByDriverRaceRaceIdAndStatusNot(UUID raceId, String status);

    List<TelemetryDeadLetterEntity> findByStatusAndNextRetryAtLessThanEqualOrderByNextRetryAt(
            String status, LocalDateTime now, Limit limit);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM TelemetryDeadLetterEntity t WHERE t.driver.race.raceId = :raceId")
    void deleteAllByRaceId(@Param("raceId") UUID raceId);
}

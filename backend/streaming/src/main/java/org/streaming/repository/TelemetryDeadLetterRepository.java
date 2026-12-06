package org.streaming.repository;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import org.streaming.entity.TelemetryDeadLetterEntity;

@Repository
public interface TelemetryDeadLetterRepository extends JpaRepository<TelemetryDeadLetterEntity, Long> {

    long countByDriverRaceRaceId(UUID raceId);
}

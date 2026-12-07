package org.streaming.repository;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.streaming.entity.CarAnalysisEntity;

public interface CarAnalysisRepository
        extends JpaRepository<CarAnalysisEntity, UUID>, JpaSpecificationExecutor<CarAnalysisEntity> {

    List<CarAnalysisEntity> findAllByRaceIdAndDriverNumberIsNotNullAndImageDataIsNotNullOrderByCreatedAtDesc(UUID raceId);
}

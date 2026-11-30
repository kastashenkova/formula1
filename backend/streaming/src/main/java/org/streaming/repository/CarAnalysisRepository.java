package org.streaming.repository;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.stereotype.Repository;
import org.streaming.entity.CarAnalysisEntity;

@Repository
public interface CarAnalysisRepository extends JpaRepository<CarAnalysisEntity, UUID>, JpaSpecificationExecutor<CarAnalysisEntity> {
}

package org.streaming.entity;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;

@Getter
@Entity
@Table(name = "races")
public class RaceEntity {
    @Setter
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID raceId;

    @Setter
    @Column(nullable = false, length = 150)
    private String raceName;

    @Column(nullable = false)
    private LocalDateTime raceDate;

    @Column(unique = true)
    private Integer sessionKey;

    @Setter
    @OneToMany(mappedBy = "race", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<DriverEntity> drivers = new ArrayList<>();

    protected RaceEntity() {
    }

    public RaceEntity(String raceName, LocalDateTime raceDate, Integer sessionKey) {
        this.raceName = raceName;
        this.raceDate = raceDate;
        this.sessionKey = sessionKey;
    }

    @Override
    public boolean equals(Object o) {
        if (o == null || getClass() != o.getClass()) return false;
        RaceEntity that = (RaceEntity) o;
        return Objects.equals(raceId, that.raceId);
    }

    @Override
    public int hashCode() {
        return Objects.hashCode(raceId);
    }
}

package org.streaming.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.LocalDateTime;
import java.util.UUID;
import org.streaming.entity.RaceEntity;

public record RaceImportResponseDto(
        @JsonProperty("race_id")
        UUID raceId,
        @JsonProperty("session_key")
        Integer sessionKey,
        @JsonProperty("race_name")
        String raceName,
        @JsonProperty("race_date")
        LocalDateTime raceDate,
        @JsonProperty("already_exists")
        boolean alreadyExists
) {
    public static RaceImportResponseDto created(RaceEntity race) {
        return fromEntity(race, false);
    }

    public static RaceImportResponseDto existing(RaceEntity race) {
        return fromEntity(race, true);
    }

    private static RaceImportResponseDto fromEntity(RaceEntity race, boolean alreadyExists) {
        return new RaceImportResponseDto(
                race.getRaceId(),
                race.getSessionKey(),
                race.getRaceName(),
                race.getRaceDate(),
                alreadyExists
        );
    }
}

package org.streaming.dto;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.streaming.enums.F1Team;

public record CarRecognition(
        @NotNull
        @JsonPropertyDescription("Constructor that owns the car, UNKNOWN if it is not an F1 car or the team cannot be told")
        F1Team team,

        @Min(0)
        @Max(99)
        @JsonPropertyDescription("Race number painted on the car, null if it is not visible")
        Integer carNumber,

        @Size(max = 100)
        @JsonPropertyDescription("Driver of the car if the number or helmet makes it clear, otherwise null")
        String driver,

        @Size(max = 10)
        @JsonPropertyDescription("Main livery colours, e.g. [\"red\", \"white\"]")
        List<String> liveryColors,

        @NotNull
        @DecimalMin("0.0")
        @DecimalMax("1.0")
        @JsonPropertyDescription("Confidence in the team from 0.0 to 1.0")
        Double confidence,

        @NotBlank
        @Size(max = 1000)
        @JsonPropertyDescription("One or two sentences explaining which visual details identify the team")
        String summary
) {
    public static CarRecognition unknown(String reason) {
        return new CarRecognition(F1Team.UNKNOWN, null, null, List.of(), 0.0, reason);
    }
}

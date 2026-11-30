package org.streaming.dto.streaming;

public record StreamControlDto(
        Action action,
        Double speed
) {
    public enum Action {
        START, PAUSE, RESUME, STOP, SET_SPEED
    }
}

package org.streaming.dto.streaming;

public record StreamControlDto(
        Action action
) {
    public enum Action {
        START, STOP
    }
}

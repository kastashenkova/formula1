package org.streaming.dto;

public record CarImagePayload(
        byte[] data,
        String contentType,
        String fileName
) {
}
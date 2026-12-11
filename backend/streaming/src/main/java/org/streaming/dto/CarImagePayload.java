package org.streaming.dto;

import java.util.Arrays;
import java.util.Objects;

public record CarImagePayload(
        byte[] data,
        String contentType,
        String fileName
) {
    @Override
    public boolean equals(Object o) {
        if (o == null || getClass() != o.getClass()) {
            return false;
        }
        CarImagePayload that = (CarImagePayload) o;
        return Objects.deepEquals(data, that.data)
                && Objects.equals(fileName, that.fileName)
                && Objects.equals(contentType, that.contentType);
    }

    @Override
    public int hashCode() {
        return Objects.hash(Arrays.hashCode(data), contentType, fileName);
    }

    @Override
    public String toString() {
        return "CarImagePayload{" +
                "data=" + Arrays.toString(data) +
                ", contentType='" + contentType + '\'' +
                ", fileName='" + fileName + '\'' +
                '}';
    }
}
package org.streaming.service;

import java.util.UUID;
import org.streaming.dto.streaming.StreamControlDto;

public interface TelemetryStreamService {

    void handleControl(UUID raceId, StreamControlDto cmd);
}

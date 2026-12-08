package org.streaming.config;

import java.time.LocalDateTime;
import java.time.ZoneId;

public final class AppTime {
    public static final ZoneId ZONE = ZoneId.of("Europe/Kyiv");

    private AppTime() {
    }

    public static LocalDateTime now() {
        return LocalDateTime.now(ZONE);
    }
}

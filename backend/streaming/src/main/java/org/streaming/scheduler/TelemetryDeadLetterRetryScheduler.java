package org.streaming.scheduler;

import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.streaming.service.internal.TelemetryDeadLetterRetrier;

@Component
public class TelemetryDeadLetterRetryScheduler {
    private static final Logger log = LoggerFactory.getLogger(TelemetryDeadLetterRetryScheduler.class);

    private final TelemetryDeadLetterRetrier retrier;

    public TelemetryDeadLetterRetryScheduler(TelemetryDeadLetterRetrier retrier) {
        this.retrier = retrier;
    }

    @Scheduled(
            fixedDelayString = "${app.scheduling.telemetry-dlt-retry.fixed-delay:5m}",
            initialDelayString = "${app.scheduling.telemetry-dlt-retry.initial-delay:1m}"
    )
    @SchedulerLock(
            name = "TelemetryDeadLetterRetry",
            lockAtLeastFor = "${app.scheduling.telemetry-dlt-retry.lock-at-least:30s}",
            lockAtMostFor = "${app.scheduling.telemetry-dlt-retry.lock-at-most:30m}"
    )
    public void retryDeadLetters() {
        var resolved = retrier.retryDue();

        log.info("ShedLock TelemetryDeadLetterRetry: resolved {} telemetry dead letters", resolved);
    }
}

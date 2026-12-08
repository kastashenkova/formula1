package org.streaming.exception;

public class ExternalHTTPError extends DomainException {
    private final boolean retryable;

    public ExternalHTTPError(String message) {
        this(message, false);
    }

    public ExternalHTTPError(String message, boolean retryable) {
        super(message);
        this.retryable = retryable;
    }

    public boolean isRetryable() {
        return retryable;
    }
}

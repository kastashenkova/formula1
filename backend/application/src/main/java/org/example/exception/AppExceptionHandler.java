package org.example.exception;

import jakarta.persistence.EntityNotFoundException;
import java.net.URI;
import java.time.Instant;
import java.util.Arrays;
import java.util.Map;
import java.util.stream.Collectors;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.ConstraintViolationException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.InvalidDataAccessApiUsageException;
import org.springframework.data.core.PropertyReferenceException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.servlet.NoHandlerFoundException;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import org.identity.exception.DuplicateUserException;
import org.identity.exception.RegistrationException;
import org.identity.exception.InvalidTokenException;
import org.identity.exception.InvalidVerificationStrategyException;
import org.identity.exception.InvalidUserStateException;
import org.identity.exception.DuplicateWebhookException;
import org.processing.exception.DuplicateBatchException;
import org.streaming.exception.*;

@RestControllerAdvice(annotations = RestController.class)
public class AppExceptionHandler {

    private static final String RESOURCE_CONFLICT_TITLE = "Resource conflict";
    private static final String CONFLICT_ERROR = "conflict";
    private static final String IDENTITY_MODULE = "identity";
    private static final String STREAMING_MODULE = "streaming";
    private static final String VALIDATION_FAILED_TITLE = "Validation failed";
    private static final String VALIDATION_ERROR_REF = "https://api.ukma.edu.ua/errors/validation-error";
    private static final String ERRORS_PROP = "errors";

    private static final Logger log =
            LoggerFactory.getLogger(AppExceptionHandler.class);

    private ProblemDetail buildProblemDetail(
            HttpStatus status,
            String title,
            String uri,
            String detail
    ) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(
                status,
                detail != null ? detail : title
        );

        pd.setTitle(title);
        pd.setType(URI.create(uri));
        pd.setProperty("timestamp", Instant.now());

        return pd;
    }

    private ProblemDetail buildProblemDetail(
            HttpStatus status,
            String title,
            String module,
            String error,
            String detail
    ) {
        return buildProblemDetail(
                status,
                title,
                "https://" + module + ".ukma.edu.ua/errors/" + error,
                detail
        );
    }

    @ExceptionHandler({
            NoResourceFoundException.class,
            EntityNotFoundException.class,
            NoHandlerFoundException.class
    })
    public ProblemDetail handleNotFound(Exception ex) {
        return buildProblemDetail(
                HttpStatus.NOT_FOUND,
                "Entity or resource not found",
                "https://api.ukma.edu.ua/errors/not-found",
                ex.getMessage()
        );
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ProblemDetail handleValidation(
            MethodArgumentNotValidException ex
    ) {
        ProblemDetail pd = buildProblemDetail(
                HttpStatus.BAD_REQUEST,
                VALIDATION_FAILED_TITLE,
                VALIDATION_ERROR_REF,
                "Validation failed for one or more fields"
        );

        Map<String, String> errors =
                ex.getBindingResult()
                        .getFieldErrors()
                        .stream()
                        .collect(Collectors.toMap(
                                FieldError::getField,
                                fieldError ->
                                        fieldError.getDefaultMessage() != null
                                                ? fieldError.getDefaultMessage()
                                                : "Invalid value",
                                (first, second) -> first
                        ));

        pd.setProperty(ERRORS_PROP, errors);

        return pd;
    }

    @ExceptionHandler({
            IllegalArgumentException.class,
            HttpMessageNotReadableException.class,
            MissingServletRequestPartException.class,
            InvalidTokenException.class,
            InvalidVerificationStrategyException.class
    })
    public ProblemDetail handleBadRequest(Exception ex) {
        String module = ex instanceof InvalidTokenException
                || ex instanceof InvalidVerificationStrategyException
                ? IDENTITY_MODULE
                : "api";

        return buildProblemDetail(
                HttpStatus.BAD_REQUEST,
                "Bad request or business rule error",
                "https://" + module + ".ukma.edu.ua/errors/bad-request",
                ex.getMessage()
        );
    }

    @ExceptionHandler({
            DuplicateUserException.class,
            RegistrationException.class,
            DuplicateWebhookException.class
    })
    public ProblemDetail handleIdentityConflict(RuntimeException ex) {
        return buildProblemDetail(
                HttpStatus.CONFLICT,
                RESOURCE_CONFLICT_TITLE,
                IDENTITY_MODULE,
                CONFLICT_ERROR,
                ex.getMessage()
        );
    }

    @ExceptionHandler(DuplicateBatchException.class)
    public ProblemDetail handleDuplicateBatch(
            DuplicateBatchException ex
    ) {
        return buildProblemDetail(
                HttpStatus.CONFLICT,
                RESOURCE_CONFLICT_TITLE,
                "processing",
                CONFLICT_ERROR,
                ex.getMessage()
        );
    }

    @ExceptionHandler(DuplicateRaceException.class)
    public ProblemDetail handleDuplicateRace(
            DuplicateRaceException ex
    ) {
        return buildProblemDetail(
                HttpStatus.CONFLICT,
                RESOURCE_CONFLICT_TITLE,
                STREAMING_MODULE,
                CONFLICT_ERROR,
                ex.getMessage()
        );
    }

    @ExceptionHandler(InvalidUserStateException.class)
    public ProblemDetail handleInvalidState(
            InvalidUserStateException ex
    ) {
        return buildProblemDetail(
                HttpStatus.UNPROCESSABLE_CONTENT,
                "Invalid business state",
                IDENTITY_MODULE,
                "invalid-state",
                ex.getMessage()
        );
    }

    @ExceptionHandler(InvalidRaceImportDataStatusException.class)
    public ProblemDetail handleInvalidImportStatus(
            InvalidRaceImportDataStatusException ex
    ) {
        return buildProblemDetail(
                HttpStatus.UNPROCESSABLE_CONTENT,
                "Invalid business status",
                STREAMING_MODULE,
                "invalid-status",
                ex.getMessage()
        );
    }

    @ExceptionHandler({
            BadCredentialsException.class,
            DisabledException.class
    })
    public ProblemDetail handleBadCredentials(Exception ex) {
        return buildProblemDetail(
                HttpStatus.UNAUTHORIZED,
                "Bad credentials",
                IDENTITY_MODULE,
                "bad-credentials",
                ex.getMessage()
        );
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ProblemDetail handleAccessDenied(
            AccessDeniedException ex
    ) {
        return buildProblemDetail(
                HttpStatus.FORBIDDEN,
                "Access denied",
                IDENTITY_MODULE,
                "access-denied",
                ex.getMessage()
        );
    }

    @ExceptionHandler(RaceNotFound.class)
    public ProblemDetail handleRaceNotFoundOnProvider(
            RaceNotFound ex
    ) {
        return buildProblemDetail(
                HttpStatus.NOT_FOUND,
                "F1 race is not found for this info",
                STREAMING_MODULE,
                "bad-request",
                ex.getMessage()
        );
    }

    @ExceptionHandler(ExternalHTTPError.class)
    public ProblemDetail handleExternalHTTPError(
            ExternalHTTPError ex
    ) {
        log.warn("External provider request failed", ex);

        return buildProblemDetail(
                HttpStatus.BAD_GATEWAY,
                "Provider API is not responding, try again later",
                STREAMING_MODULE,
                "bad-request",
                "The external provider is temporarily unavailable"
        );
    }

    @ExceptionHandler(InvalidImageException.class)
    public ProblemDetail handleInvalidImage(InvalidImageException ex) {
        return buildProblemDetail(
                HttpStatus.BAD_REQUEST,
                "Invalid image",
                "vision",
                "invalid-image",
                ex.getMessage()
        );
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ProblemDetail handleMaxUploadSize(MaxUploadSizeExceededException ex) {
        return buildProblemDetail(
                HttpStatus.CONTENT_TOO_LARGE,
                "Invalid image",
                "vision",
                "invalid-image",
                "Image must not be larger than 5 MB"
        );
    }

    @ExceptionHandler(ConstraintViolationException.class)
    public ProblemDetail handleConstraintViolation(ConstraintViolationException ex) {
        ProblemDetail pd = buildProblemDetail(
                HttpStatus.BAD_REQUEST,
                VALIDATION_FAILED_TITLE,
                VALIDATION_ERROR_REF,
                "Validation failed for one or more fields"
        );

        Map<String, String> errors = ex.getConstraintViolations().stream()
                .collect(Collectors.toMap(
                        violation -> {
                            String propertyPath = violation.getPropertyPath().toString();
                            int lastDotIndex = propertyPath.lastIndexOf('.');
                            return lastDotIndex == -1 ? propertyPath : propertyPath.substring(lastDotIndex + 1);
                        },
                        ConstraintViolation::getMessage,
                        (first, second) -> first
                ));

        pd.setProperty(ERRORS_PROP, errors);

        return pd;
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ProblemDetail handleParameterViolation(MethodArgumentTypeMismatchException ex) {
        ProblemDetail pd = buildProblemDetail(
                HttpStatus.BAD_REQUEST,
                VALIDATION_FAILED_TITLE,
                VALIDATION_ERROR_REF,
                "Invalid request parameter"
        );

        String error;
        Class<?> requiredType = ex.getRequiredType();

        if (requiredType != null && requiredType.isEnum()) {
            String allowedValues = Arrays.stream(requiredType.getEnumConstants())
                    .map(Object::toString)
                    .collect(Collectors.joining(", "));
            error = String.format(
                    "Invalid value '%s' for parameter '%s'. Allowed values: [%s]",
                    ex.getValue(),
                    ex.getName(),
                    allowedValues
            );
        } else {
            error = String.format(
                    "Invalid value '%s' for parameter '%s'",
                    ex.getValue(),
                    ex.getName()
            );
        }

        pd.setProperty(ERRORS_PROP, Map.of(ex.getName(), error));

        return pd;
    }

    @ExceptionHandler({
            PropertyReferenceException.class,
            InvalidDataAccessApiUsageException.class
    })
    public ProblemDetail handlePropertyReferenceViolation(Exception ex) {
        String field = "sort";
        String message;

        if (ex instanceof PropertyReferenceException pre) {
            field = pre.getPropertyName();
            pre.getMessage();
            message = pre.getMessage();
        } else if (ex.getCause() instanceof PropertyReferenceException pre) {
            field = pre.getPropertyName();
            pre.getMessage();
            message = pre.getMessage();
        } else if (ex.getMessage() != null && ex.getMessage().contains("Could not resolve attribute")) {
            message = ex.getMessage();
        } else {
            throw (RuntimeException) ex;
        }

        ProblemDetail pd = buildProblemDetail(
                HttpStatus.BAD_REQUEST,
                VALIDATION_FAILED_TITLE,
                VALIDATION_ERROR_REF,
                "Invalid property reference"
        );

        pd.setProperty(ERRORS_PROP, Map.of(field, message));

        return pd;
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ProblemDetail handleMissingParameter(MissingServletRequestParameterException ex) {
        ProblemDetail pd = buildProblemDetail(
                HttpStatus.BAD_REQUEST,
                VALIDATION_FAILED_TITLE,
                VALIDATION_ERROR_REF,
                "Missing required request parameter"
        );

        pd.setProperty(ERRORS_PROP, Map.of(ex.getParameterName(), ex.getMessage()));

        return pd;
    }

    @ExceptionHandler(Exception.class)
    public ProblemDetail handleGeneral(Exception ex) {
        log.error("Unexpected application error", ex);

        return buildProblemDetail(
                HttpStatus.INTERNAL_SERVER_ERROR,
                "Internal server error",
                "https://api.ukma.edu.ua/errors/internal-server-error",
                "An unexpected internal error occurred"
        );
    }
}

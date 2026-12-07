package org.streaming.service.internal;

import jakarta.persistence.EntityNotFoundException;
import jakarta.validation.Validator;
import java.io.IOException;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.MimeType;
import org.springframework.web.multipart.MultipartFile;
import org.streaming.dto.CarAnalysisResponseDto;
import org.streaming.dto.CarImagePayload;
import org.streaming.dto.CarRecognition;
import org.streaming.entity.CarAnalysisEntity;
import org.streaming.enums.AnalysisStatus;
import org.streaming.enums.F1Driver;
import org.streaming.enums.F1Team;
import org.streaming.exception.InvalidImageException;
import org.streaming.exception.InvalidModelOutputException;
import org.streaming.repository.CarAnalysisRepository;
import org.streaming.service.CarRecognitionService;
import tools.jackson.databind.json.JsonMapper;

@Service
public class CarRecognitionServiceImpl implements CarRecognitionService {
    private static final Logger log = LoggerFactory.getLogger(CarRecognitionServiceImpl.class);

    static final String USER_PROMPT = "Identify the Formula 1 car on this photo.";

    private final ChatClient chatClient;

    private final CarAnalysisRepository repository;

    private final ImageValidator imageValidator;

    private final Validator validator;

    private final JsonMapper jsonMapper;

    public CarRecognitionServiceImpl(ChatClient carRecognitionChatClient,
                                     CarAnalysisRepository repository,
                                     ImageValidator imageValidator,
                                     Validator validator,
                                     JsonMapper jsonMapper) {
        this.chatClient = carRecognitionChatClient;
        this.repository = repository;
        this.imageValidator = imageValidator;
        this.validator = validator;
        this.jsonMapper = jsonMapper;
    }

    @Override
    @Transactional
    public CarAnalysisResponseDto analyze(MultipartFile image) {
        return analyze(image, null, null);
    }

    @Override
    @Transactional
    public CarAnalysisResponseDto analyze(MultipartFile image, UUID raceId, Long driverNumber) {
        var content = readContent(image);
        var mimeType = imageValidator.validate(image, content);

        var startedAt = System.nanoTime();
        CarRecognition recognition;
        AnalysisStatus status;
        String errorMessage = null;
        try {
            recognition = recognize(mimeType, content);
            status = AnalysisStatus.SUCCESS;
        } catch (RuntimeException e) {
            log.warn("Car recognition failed for {}, using fallback", image.getOriginalFilename(), e);
            recognition = CarRecognition.unknown("The vision model is unavailable, the car was not recognized");
            status = AnalysisStatus.FALLBACK;
            errorMessage = e.getMessage();
        }
        var processingTimeMs = (System.nanoTime() - startedAt) / 1_000_000;

        var saved = repository.save(new CarAnalysisEntity(
                image.getOriginalFilename() != null ? image.getOriginalFilename() : "unnamed",
                mimeType.toString(),
                image.getSize(),
                recognition.team(),
                recognition.carNumber(),
                recognition.driver(),
                recognition.confidence(),
                jsonMapper.writeValueAsString(recognition),
                status,
                errorMessage,
                processingTimeMs,
                LocalDateTime.now(ZoneId.of("Europe/Kyiv")),
                content,
                raceId,
                driverNumber
        ));

        return CarAnalysisResponseDto.fromEntityAndResult(saved, recognition);
    }

    @Override
    @Transactional(readOnly = true)
    public Page<CarAnalysisResponseDto> getAnalyzes(
            AnalysisStatus status,
            F1Team team,
            F1Driver driver,
            Pageable pageable) {
        Specification<CarAnalysisEntity> specification = Specification.unrestricted();

        if (status != null) {
            specification = specification.and((root, query, cb) -> cb.equal(root.get("status"), status));
        }
        if (team != null) {
            specification = specification.and((root, query, cb) -> cb.equal(root.get("team"), team));
        }
        if (driver != null) {
            specification = specification.and((root, query, cb) ->
                    cb.equal(cb.lower(root.get("driver")), driver.getFullName().toLowerCase()));
        }

        return repository.findAll(specification, pageable)
                .map(entity -> CarAnalysisResponseDto.fromEntity(entity, jsonMapper));
    }

    @Override
    @Transactional(readOnly = true)
    public CarImagePayload getImage(UUID id) {
        CarAnalysisEntity entity = repository.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("Car analysis with id " + id + " not found"));

        if (entity.getImageData() == null || entity.getImageData().length == 0) {
            throw new EntityNotFoundException("Image data for car analysis " + id + " is not stored");
        }

        return new CarImagePayload(entity.getImageData(), entity.getContentType(), entity.getFileName());
    }

    @Override
    @Transactional(readOnly = true)
    public List<CarAnalysisResponseDto> getDriverCarsForRace(UUID raceId) {
        List<CarAnalysisEntity> all = repository
                .findAllByRaceIdAndDriverNumberIsNotNullAndImageDataIsNotNullOrderByCreatedAtDesc(raceId);
        Map<Long, CarAnalysisResponseDto> latestByDriver = new LinkedHashMap<>();

        for (CarAnalysisEntity entity : all) {
            latestByDriver.putIfAbsent(
                    entity.getDriverNumber(),
                    CarAnalysisResponseDto.fromEntity(entity, jsonMapper)
            );
        }
        return List.copyOf(latestByDriver.values());
    }

    private CarRecognition recognize(MimeType mimeType, byte[] content) {
        var recognition = chatClient.prompt()
                .user(user -> user
                        .text(USER_PROMPT)
                        .media(mimeType, new ByteArrayResource(content)))
                .call()
                .entity(CarRecognition.class);
        return validated(recognition);
    }

    private CarRecognition validated(CarRecognition recognition) {
        if (recognition == null) {
            throw new InvalidModelOutputException("empty answer");
        }
        var violations = validator.validate(recognition);
        if (!violations.isEmpty()) {
            throw new InvalidModelOutputException(violations.stream()
                    .map(v -> v.getPropertyPath() + " " + v.getMessage())
                    .sorted()
                    .collect(Collectors.joining(", ")));
        }
        return recognition;
    }

    private static byte[] readContent(MultipartFile image) {
        if (image == null) {
            throw new InvalidImageException("Image file is required");
        }
        try {
            return image.getBytes();
        } catch (IOException _) {
            throw new InvalidImageException("Image could not be read");
        }
    }
}

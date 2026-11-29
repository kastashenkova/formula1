package org.streaming.service.internal;

import jakarta.validation.Validation;
import jakarta.validation.Validator;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.client.ResourceAccessException;
import org.streaming.entity.CarAnalysisEntity;
import org.streaming.enums.AnalysisStatus;
import org.streaming.enums.F1Team;
import org.streaming.exception.InvalidImageException;
import org.streaming.repository.CarAnalysisRepository;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class CarRecognitionServiceImplTest {

    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3};

    private static final String FERRARI_JSON = """
            {"team": "FERRARI", "carNumber": 16, "driver": "Charles Leclerc",
             "liveryColors": ["red", "yellow"], "confidence": 0.93,
             "summary": "Red livery with the Ferrari logo and number 16."}
            """;

    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    private final CarAnalysisRepository repository = mock(CarAnalysisRepository.class);

    private final List<Prompt> prompts = new ArrayList<>();

    @BeforeEach
    void setUp() {
        when(repository.save(any(CarAnalysisEntity.class))).thenAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void analyze_ShouldMapModelAnswerToRecordAndStoreIt() {
        var service = serviceAnswering(prompt -> FERRARI_JSON);

        var result = service.analyze(png("ferrari.png"));

        assertThat(result.status()).isEqualTo(AnalysisStatus.SUCCESS);
        assertThat(result.result().team()).isEqualTo(F1Team.FERRARI);
        assertThat(result.result().carNumber()).isEqualTo(16);
        assertThat(result.result().liveryColors()).containsExactly("red", "yellow");

        var userMessage = (UserMessage) prompts.getFirst().getUserMessage();
        assertThat(userMessage.getMedia()).singleElement()
                .satisfies(media -> assertThat(media.getMimeType().toString()).isEqualTo("image/png"));

        var saved = ArgumentCaptor.forClass(CarAnalysisEntity.class);
        verify(repository).save(saved.capture());
        assertThat(saved.getValue().getFileName()).isEqualTo("ferrari.png");
        assertThat(saved.getValue().getTeam()).isEqualTo(F1Team.FERRARI);
        assertThat(saved.getValue().getResultJson()).contains("\"FERRARI\"");
        assertThat(saved.getValue().getErrorMessage()).isNull();
    }

    @Test
    void analyze_ShouldStoreFallback_WhenModelAnswerFailsValidation() {
        var service = serviceAnswering(prompt -> FERRARI_JSON.replace("0.93", "7.5"));

        var result = service.analyze(png("ferrari.png"));

        assertThat(result.status()).isEqualTo(AnalysisStatus.FALLBACK);
        assertThat(result.result().team()).isEqualTo(F1Team.UNKNOWN);
        assertThat(result.errorMessage()).contains("confidence");
        assertThat(prompts).hasSize(1);
    }

    @Test
    void analyze_ShouldStoreFallback_WhenModelAnswerIsNotJson() {
        var service = serviceAnswering(prompt -> "I think it is a red car");

        var result = service.analyze(png("ferrari.png"));

        assertThat(result.status()).isEqualTo(AnalysisStatus.FALLBACK);
        assertThat(result.result().team()).isEqualTo(F1Team.UNKNOWN);
        assertThat(result.errorMessage()).isNotBlank();
        assertThat(prompts).hasSize(1);
    }

    @Test
    void analyze_ShouldStoreFallback_WhenModelIsUnreachable() {
        var service = serviceAnswering(prompt -> {
            throw new ResourceAccessException("Connection refused");
        });

        var result = service.analyze(png("ferrari.png"));

        assertThat(result.status()).isEqualTo(AnalysisStatus.FALLBACK);
        assertThat(result.result().confidence()).isZero();
        assertThat(result.errorMessage()).contains("Connection refused");
        assertThat(prompts).hasSize(1);
    }

    @Test
    void analyze_ShouldRejectFileThatIsNotAnImage_WithoutCallingModel() {
        var service = serviceAnswering(prompt -> FERRARI_JSON);
        var fake = new MockMultipartFile("file", "car.png", "image/png", "not an image".getBytes());

        assertThatThrownBy(() -> service.analyze(fake))
                .isInstanceOf(InvalidImageException.class)
                .hasMessageContaining("does not match");
        assertThat(prompts).isEmpty();
        verify(repository, never()).save(any());
    }

    @Test
    void analyze_ShouldRejectUnsupportedType() {
        var service = serviceAnswering(prompt -> FERRARI_JSON);
        var gif = new MockMultipartFile("file", "car.gif", "image/gif", "GIF89a".getBytes());

        assertThatThrownBy(() -> service.analyze(gif))
                .isInstanceOf(InvalidImageException.class)
                .hasMessageContaining("JPEG, PNG and WebP");
    }

    private CarRecognitionServiceImpl serviceAnswering(Function<Prompt, String> answer) {
        ChatModel stub = prompt -> {
            prompts.add(prompt);
            return new ChatResponse(List.of(new Generation(new AssistantMessage(answer.apply(prompt)))));
        };
        return new CarRecognitionServiceImpl(
                ChatClient.create(stub), repository, new ImageValidator(), validator, JsonMapper.builder().build());
    }

    private static MockMultipartFile png(String name) {
        return new MockMultipartFile("file", name, "image/png", PNG);
    }
}

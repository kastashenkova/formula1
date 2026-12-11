package org.example.integration;

import java.util.List;
import org.example.support.IntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.ChatOptions;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.test.context.support.WithAnonymousUser;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.client.ResourceAccessException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@IntegrationTest
@WithMockUser(roles = "ADMIN")
public class CarRecognitionIntegrationTest {

    private static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0x10, 'J', 'F', 'I', 'F'};

    private static final String MCLAREN_JSON = """
            {"team": "MCLAREN", "carNumber": 4, "driver": "Lando Norris",
             "liveryColors": ["papaya", "black"], "confidence": 0.9,
             "summary": "Papaya and black livery with number 4."}
            """;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JdbcClient jdbc;

    @MockitoBean
    private ChatModel chatModel;

    @BeforeEach
    void setUp() {
        when(chatModel.getOptions()).thenReturn(ChatOptions.builder().build());
    }

    @Test
    void analyze_ShouldRecognizeCarAndStoreAnalysis() throws Exception {
        when(chatModel.call(any(Prompt.class))).thenReturn(answer(MCLAREN_JSON));

        mockMvc.perform(multipart("/api/vision/cars").file(jpeg("norris.jpg")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("SUCCESS"))
                .andExpect(jsonPath("$.file_name").value("norris.jpg"))
                .andExpect(jsonPath("$.result.team").value("MCLAREN"))
                .andExpect(jsonPath("$.result.carNumber").value(4));

        var row = jdbc.sql("SELECT file_name, content_type, team, car_number, status, result_json FROM car_analyses")
                .query((rs, n) -> List.of(rs.getString(1), rs.getString(2), rs.getString(3),
                        rs.getString(4), rs.getString(5), rs.getString(6)))
                .single();
        assertThat(row).startsWith("norris.jpg", "image/jpeg", "MCLAREN", "4", "SUCCESS");
        assertThat(row.get(5)).contains("Lando Norris");
    }

    @Test
    void analyze_ShouldStoreFallback_WhenModelIsUnavailable() throws Exception {
        when(chatModel.call(any(Prompt.class))).thenThrow(new ResourceAccessException("Connection refused"));

        mockMvc.perform(multipart("/api/vision/cars").file(jpeg("car.jpg")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("FALLBACK"))
                .andExpect(jsonPath("$.result.team").value("UNKNOWN"))
                .andExpect(jsonPath("$.error_message").value("Connection refused"));

        assertThat(jdbc.sql("SELECT status FROM car_analyses").query(String.class).single())
                .isEqualTo("FALLBACK");
    }

    @Test
    void analyze_ShouldReturnBadRequest_WhenFileIsNotAnImage() throws Exception {
        var text = new MockMultipartFile("file", "notes.txt", "text/plain", "hello".getBytes());

        mockMvc.perform(multipart("/api/vision/cars").file(text))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.title").value("Invalid image"));

        verify(chatModel, never()).call(any(Prompt.class));
        assertThat(analysesCount()).isZero();
    }

    @Test
    void analyze_ShouldReturnBadRequest_WhenFileIsMissing() throws Exception {
        mockMvc.perform(multipart("/api/vision/cars"))
                .andExpect(status().isBadRequest());

        assertThat(analysesCount()).isZero();
    }

    @Test
    @WithAnonymousUser
    void analyze_ShouldRejectAnonymousUser() throws Exception {
        mockMvc.perform(multipart("/api/vision/cars").file(jpeg("car.jpg")))
                .andExpect(status().isUnauthorized());

        verify(chatModel, never()).call(any(Prompt.class));
    }

    private int analysesCount() {
        return jdbc.sql("SELECT count(*) FROM car_analyses").query(Integer.class).single();
    }

    private static MockMultipartFile jpeg(String name) {
        return new MockMultipartFile("file", name, "image/jpeg", JPEG);
    }

    private static ChatResponse answer(String json) {
        return new ChatResponse(List.of(new Generation(new AssistantMessage(json))));
    }
}

package org.streaming.config;

import org.springframework.ai.chat.client.ChatClient;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class CarRecognitionAiConfig {

    private static final String SYSTEM_PROMPT = """
            You are a Formula 1 livery expert. You look at a photo and identify the F1 car on it.
            Use the 2026 constructor names: Red Bull, Racing Bulls (also VCARB / AlphaTauri / Toro Rosso),
            Ferrari, Mercedes, McLaren, Aston Martin, Alpine, Williams, Haas,
            Audi (also Kick Sauber / Sauber / Alfa Romeo), Cadillac.
            Judge by livery colours, sponsor logos and the race number.
            If the photo has no F1 car or you cannot tell the team, answer team UNKNOWN with a low confidence.
            Never invent a car number or a driver: use null when they are not visible.
            """;

    @Bean
    public ChatClient carRecognitionChatClient(ChatClient.Builder builder) {
        return builder
                .defaultSystem(SYSTEM_PROMPT)
                .build();
    }
}

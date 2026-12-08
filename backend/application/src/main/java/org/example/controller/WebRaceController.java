package org.example.controller;

import org.example.enums.RaceView;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.streaming.dto.RaceResponseDto;
import org.streaming.service.RaceService;

@Controller
public class WebRaceController {

    private final RaceService raceService;

    public WebRaceController(RaceService raceService) {
        this.raceService = raceService;
    }

    @GetMapping("/races")
    public String races(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(defaultValue = "TABLE") RaceView view,
            Model model) {

        Page<RaceResponseDto> races = raceService.getRaces(null, PageRequest.of(page, size));

        model.addAttribute("races", races);

        return switch (view) {
            case TABLE -> "races/list";
            case CARDS -> "races/cards";
        };
    }
}

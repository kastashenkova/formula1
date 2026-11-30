package org.streaming.enums;

import lombok.Getter;

@Getter
public enum F1Driver {
    MAX_VERSTAPPEN("Max Verstappen"),
    LIAM_LAWSON("Liam Lawson"),
    YUKI_TSUNODA("Yuki Tsunoda"),
    ISACK_HADJAR("Isack Hadjar"),
    CHARLES_LECLERC("Charles Leclerc"),
    LEWIS_HAMILTON("Lewis Hamilton"),
    LANDO_NORRIS("Lando Norris"),
    OSCAR_PIASTRI("Oscar Piastri"),
    GEORGE_RUSSELL("George Russell"),
    ANDREA_KIMI_ANTONELLI("Andrea Kimi Antonelli"),
    FERNANDO_ALONSO("Fernando Alonso"),
    LANCE_STROLL("Lance Stroll"),
    PIERRE_GASLY("Pierre Gasly"),
    JACK_DOOHAN("Jack Doohan"),
    FRANCO_COLAPINTO("Franco Colapinto"),
    ALEXANDER_ALBON("Alexander Albon"),
    CARLOS_SAINZ("Carlos Sainz"),
    NICO_HULKENBERG("Nico Hulkenberg"),
    GABRIEL_BORTOLETO("Gabriel Bortoleto"),
    ESTEBAN_OCON("Esteban Ocon"),
    OLIVER_BEARMAN("Oliver Bearman"),
    SERGIO_PEREZ("Sergio Perez"),
    VALTTERI_BOTTAS("Valtteri Bottas"),
    ZHOU_GUANYU("Zhou Guanyu"),
    KEVIN_MAGNUSSEN("Kevin Magnussen"),
    DANIEL_RICCIARDO("Daniel Ricciardo"),
    LOGAN_SARGEANT("Logan Sargeant"),
    UNKNOWN("Unknown");

    private final String fullName;

    F1Driver(String fullName) {
        this.fullName = fullName;
    }
}

export interface DriverPosition {
    driverId: string;
    driverNumber: number;
    fullName: string;
    x: number;
    y: number;
}

export interface TelemetryFrame {
    raceId: string;
    timestamp: string;
    frameIndex: number;
    totalFrames: number;
    finished: boolean;
    drivers: DriverPosition[];
}

export interface TelemetryChunk {
    raceId: string;
    page: number;
    size: number;
    totalPages: number;
    totalElements: number;
    last: boolean;
    frames: TelemetryFrame[];
}

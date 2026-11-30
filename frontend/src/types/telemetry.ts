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

export type StreamAction = 'START' | 'PAUSE' | 'RESUME' | 'STOP' | 'SET_SPEED';

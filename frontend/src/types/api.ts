export interface PageResponse<T> {
    content: T[];
    number: number;
    size: number;
    totalElements: number;
    totalPages: number;
    first: boolean;
    last: boolean;
}

export interface ProblemDetail {
    type?: string;
    title?: string;
    status?: number;
    detail?: string;
    instance?: string;
}

export interface UserRegistrationRequest {
    email: string;
    password: string;
    repeatPassword: string;
    firstName: string;
    lastName: string;
    phoneNumber: string;
}

export interface UserLoginRequest {
    email: string;
    password: string;
}

export interface UserLoginResponse {
    token?: string;
    accessToken?: string;
}

export interface UserResponse {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
    phoneNumber?: string;
    status?: string;
    roles?: string[];
}

export interface UpdateUserStatusCommand {
    status: string;
}

export interface RaceRequest {
    raceName: string;
    year: number;
    sessionName?: string;
}

export interface DriverResponse {
    id?: string;
    driverId?: string;
    driverNumber: number;
    fullName: string;
}

export interface RaceResponse {
    raceId: string;
    raceName: string;
    raceDate: string;
    sessionKey: number;
    drivers?: DriverResponse[];
}

export interface TelemetryPointResponse {
    driverNumber: number;
    x: number;
    y: number;
    timestamp: string;
}

export type AnalysisStatus = 'SUCCESS' | 'FALLBACK';

export interface CarAnalysisResponse {
    id: string;
    status: AnalysisStatus;
    team?: string | null;
    driver?: string | null;
    confidence?: number | null;
    fileName?: string | null;
    createdAt?: string;
}
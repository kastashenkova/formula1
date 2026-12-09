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
    phoneNumber: string;
    role: string;
    password: string;
    repeatPassword: string;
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

export type RaceImportStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED' | string;

export interface RaceResponse {
    raceId: string;
    raceName: string;
    raceDate: string;
    sessionKey: number;
    importStatus: RaceImportStatus;
}

export type AnalysisStatus = 'SUCCESS' | 'FALLBACK';

export interface CarAnalysisResponse {
    id: string;
    status: AnalysisStatus;
    team?: string | null;
    carNumber?: number | null;
    driver?: string | null;
    driverNumber?: number | null;
    liveryColors?: string[] | null;
    confidence?: number | null;
    summary?: string | null;
    fileName?: string | null;
    processingTimeMs?: number | null;
    createdAt?: string;
    imageUrl?: string | null;
}

export interface AttachedDriverCar {
    previewUrl: string;
    team?: string | null;
    status: AnalysisStatus;
    carNumber?: number | null;
    confidence?: number | null;
    summary?: string | null;
    liveryColors?: string[] | null;
}

export interface VerificationProgress {
    email: string;
    emailConfirmed: boolean;
    phoneConfirmed: boolean;
    lastThankYouMessage?: string;
}

import type {
    AnalysisStatus,
    CarAnalysisResponse,
    DriverResponse,
    PageResponse,
    ProblemDetail,
    RaceRequest,
    RaceResponse,
    TelemetryPointResponse,
    UpdateUserStatusCommand,
    UserLoginRequest,
    UserLoginResponse,
    UserRegistrationRequest,
    UserResponse,
} from '../types/api';

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8080';

export class ApiError extends Error {
    status: number;
    problem?: ProblemDetail;

    constructor(status: number, message: string, problem?: ProblemDetail) {
        super(message);
        this.status = status;
        this.problem = problem;
    }
}

function getToken(): string | null {
    return localStorage.getItem('f1_jwt_token');
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    const token = getToken();

    if (token) {
        headers.set('Authorization', `Bearer ${token}`);
    }

    if (!(init.body instanceof FormData) && init.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
    }

    const response = await fetch(`${BASE_URL}${path}`, {
        ...init,
        headers,
    });

    if (!response.ok) {
        let problem: ProblemDetail | undefined;
        let message = `HTTP ${response.status} ${response.statusText}`;
        try {
            const data = await response.json();
            problem = data as ProblemDetail;
            if (problem.detail) {
                message = problem.detail;
            } else if (problem.title) {
                message = problem.title;
            }
        } catch {
            const text = await response.text().catch(() => '');
            if (text) {
                message = text;
            }
        }
        throw new ApiError(response.status, message, problem);
    }

    if (response.status === 204) {
        return undefined as T;
    }

    const text = await response.text();
    if (!text) {
        return undefined as T;
    }

    return JSON.parse(text) as T;
}

export const api = {
    register(payload: UserRegistrationRequest) {
        return request<UserResponse>('/api/users/registration', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
    },

    login(payload: UserLoginRequest) {
        return request<UserLoginResponse>('/api/users/login', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
    },

    confirmAccount(token: string) {
        const query = new URLSearchParams({ token });
        return request<void>(`/api/users/confirmation?${query.toString()}`, {
            method: 'POST',
        });
    },

    updateUserStatus(userId: string, payload: UpdateUserStatusCommand) {
        return request<UserResponse>(`/api/users/${encodeURIComponent(userId)}/status`, {
            method: 'PUT',
            body: JSON.stringify(payload),
        });
    },

    getRaces(page = 0, size = 10) {
        const query = new URLSearchParams({
            page: String(page),
            size: String(size),
        });
        return request<PageResponse<RaceResponse>>(`/api/races?${query.toString()}`);
    },

    getRace(id: string) {
        return request<RaceResponse>(`/api/races/${encodeURIComponent(id)}`);
    },

    createRace(payload: RaceRequest) {
        return request<RaceResponse>('/api/races', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
    },

    deleteRace(id: string) {
        return request<void>(`/api/races/${encodeURIComponent(id)}`, {
            method: 'DELETE',
        });
    },

    getRaceDrivers(id: string, page = 0, size = 30) {
        const query = new URLSearchParams({
            page: String(page),
            size: String(size),
        });
        return request<PageResponse<DriverResponse>>(
            `/api/races/${encodeURIComponent(id)}/drivers?${query.toString()}`
        );
    },

    getTelemetryPoints(raceId: string, from: string, duration: number) {
        const query = new URLSearchParams({
            from,
            duration: String(duration),
        });
        return request<TelemetryPointResponse[]>(
            `/api/races/${encodeURIComponent(raceId)}/telemetry?${query.toString()}`
        );
    },

    analyzeCarImage(file: File) {
        const formData = new FormData();
        formData.append('file', file);
        return request<CarAnalysisResponse>('/api/vision/cars', {
            method: 'POST',
            body: formData,
        });
    },

    getCarAnalyzes(params: {
        status?: AnalysisStatus | '';
        team?: string;
        driver?: string;
        page?: number;
        size?: number;
    }) {
        const query = new URLSearchParams({
            page: String(params.page ?? 0),
            size: String(params.size ?? 10),
        });
        if (params.status) {
            query.set('status', params.status);
        }
        if (params.team?.trim()) {
            query.set('team', params.team.trim());
        }
        if (params.driver?.trim()) {
            query.set('driver', params.driver.trim());
        }
        return request<PageResponse<CarAnalysisResponse>>(`/api/vision/cars?${query.toString()}`);
    },
};
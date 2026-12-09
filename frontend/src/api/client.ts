import type {
    AnalysisStatus,
    CarAnalysisResponse,
    DriverResponse,
    RaceImportStatus,
    RaceResponse,
} from '../types/api';

const BASE_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export class ApiError extends Error {
    status: number;

    constructor(status: number, message: string) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
    }
}

export interface TelemetryPointItem {
    driverNumber: number;
    x: number;
    y: number;
    timestamp: string;
}

export interface RaceImportResult {
    raceId: string;
    raceName: string;
    raceDate?: string;
    sessionKey?: number;
    importStatus?: RaceImportStatus;
    alreadyExists: boolean;
}

interface PageResult<T> {
    content: T[];
    totalElements: number;
    totalPages: number;
}

function statusFallbackMessage(status: number): string {
    switch (status) {
        case 400:
            return 'Invalid request parameters. Please, check the entered data.';
        case 401:
            return 'Authorization required. Please, sign in again.';
        case 403:
            return 'You do not have permission to perform this action.';
        case 404:
            return 'The requested resource was not found.';
        case 409:
            return 'This record already exists.';
        case 413:
            return 'Uploaded file is too large (maximum size is 5 MB).';
        case 502:
            return 'Server is temporarily unavailable. Please, wait a few seconds and try again.';
        case 503:
            return 'Service is temporarily overloaded or restarting. Please, try again shortly.';
        case 504:
            return 'The server took too long to respond. Please, try again.';
        default:
            return `Unexpected server error (${status}). Please, try again.`;
    }
}

export function extractApiErrorMessage(status: number, rawBody: string): string {
    const trimmed = rawBody.trim();
    if (!trimmed) {
        return statusFallbackMessage(status);
    }

    if (trimmed.startsWith('<')) {
        return statusFallbackMessage(status);
    }

    try {
        const parsed = JSON.parse(trimmed) as Record<string, unknown>;

        if (Array.isArray(parsed.errors) && parsed.errors.length > 0) {
            const messages = parsed.errors
                .map((item) => {
                    if (typeof item === 'string') return item;
                    if (item && typeof item === 'object') {
                        const obj = item as Record<string, unknown>;
                        const field = obj.field ? `${String(obj.field)}: ` : '';
                        const msg = obj.defaultMessage ?? obj.message ?? obj.detail;
                        return msg ? `${field}${String(msg)}` : null;
                    }
                    return null;
                })
                .filter((m): m is string => Boolean(m));
            if (messages.length > 0) {
                return messages.join('; ');
            }
        }

        const candidate =
            parsed.detail ??
            parsed.message ??
            parsed.error_description ??
            (typeof parsed.error === 'string' && parsed.error !== parsed.title ? parsed.error : null) ??
            parsed.title;

        if (typeof candidate === 'string' && candidate.trim().length > 0) {
            const clean = candidate.trim();
            if (!/^\d{3}$/.test(clean) && clean.toLowerCase() !== 'bad gateway') {
                return clean;
            }
        }
    } catch {
        if (!trimmed.startsWith('<') && trimmed.length < 300) {
            return trimmed;
        }
    }

    return statusFallbackMessage(status);
}

function parseRaceImportStatus(rawStatus: unknown): RaceImportStatus {
    const normalized =
        typeof rawStatus === 'string' && rawStatus.trim().length > 0
            ? rawStatus.trim().toUpperCase()
            : 'PENDING';
    if (normalized === 'COMPLETED' || normalized === 'PARTIAL') {
        return normalized;
    }
    return 'PENDING';
}

function normalizeRace(raw: Record<string, unknown>): RaceResponse {
    const rawStatus = raw.importStatus ?? raw.import_status ?? raw.status;

    return {
        raceId: String(raw.raceId ?? raw.race_id ?? raw.id ?? ''),
        raceName: String(raw.raceName ?? raw.race_name ?? 'Unknown Race'),
        raceDate: String(raw.raceDate ?? raw.race_date ?? ''),
        sessionKey: Number(raw.sessionKey ?? raw.session_key ?? 0),
        importStatus: parseRaceImportStatus(rawStatus),
    };
}

function normalizeDriver(raw: Record<string, unknown>): DriverResponse {
    const id = raw.id ?? raw.driverId ?? raw.driver_id;
    return {
        ...(id != null ? { id: String(id), driverId: String(id) } : {}),
        driverNumber: Number(raw.driverNumber ?? raw.driver_number ?? 0),
        fullName: String(raw.fullName ?? raw.full_name ?? `Driver #${raw.driverNumber ?? raw.driver_number ?? '?'}`),
    } as DriverResponse;
}

function parseCarAnalysisDto(raw: Record<string, unknown>): CarAnalysisResponse & {
    imageUrl: string | null;
    driverNumber: number;
} {
    const resultObj = (
        raw.result && typeof raw.result === 'object' ? raw.result : raw
    ) as Record<string, unknown>;

    const rawCarNumber = resultObj.carNumber ?? resultObj.car_number;
    const rawLiveryColors = resultObj.liveryColors ?? resultObj.livery_colors;
    const rawDriverNumber = raw.driverNumber ?? raw.driver_number;
    const rawProcessingTime = raw.processingTimeMs ?? raw.processing_time_ms;
    const rawImageUrl = raw.imageUrl ?? raw.image_url;

    const resolvedImageUrl =
        typeof rawImageUrl === 'string' && rawImageUrl.length > 0
            ? rawImageUrl.startsWith('http')
                ? rawImageUrl
                : `${BASE_URL}${rawImageUrl}`
            : null;

    const status: AnalysisStatus =
        String(raw.status ?? '').toUpperCase() === 'SUCCESS' ? 'SUCCESS' : 'FALLBACK';

    return {
        id: String(raw.id ?? ''),
        status,
        team: typeof resultObj.team === 'string' ? resultObj.team : null,
        carNumber: typeof rawCarNumber === 'number' ? rawCarNumber : null,
        driver: typeof resultObj.driver === 'string' ? resultObj.driver : null,
        confidence: typeof resultObj.confidence === 'number' ? resultObj.confidence : null,
        summary: typeof resultObj.summary === 'string' ? resultObj.summary : null,
        liveryColors: Array.isArray(rawLiveryColors) ? rawLiveryColors.map(String) : null,
        processingTimeMs: typeof rawProcessingTime === 'number' ? rawProcessingTime : null,
        driverNumber: typeof rawDriverNumber === 'number' ? rawDriverNumber : 0,
        imageUrl: resolvedImageUrl,
    };
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = localStorage.getItem('f1_jwt_token');
    const headers = new Headers(init.headers);

    const isPublicAuthEndpoint =
        path.startsWith('/api/users/login') ||
        path.startsWith('/api/users/registration') ||
        path.startsWith('/api/users/confirmation');

    if (token && !isPublicAuthEndpoint && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
    }
    if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
    }

    let response: Response;
    try {
        response = await fetch(`${BASE_URL}${path}`, { ...init, headers });
    } catch {
        throw new ApiError(0, 'Network connection failed. Check your internet connection or server availability.');
    }

    if (response.status === 204) {
        return undefined as T;
    }

    const rawText = await response.text();

    if (!response.ok) {
        if (response.status === 401 && !isPublicAuthEndpoint) {
            localStorage.removeItem('f1_jwt_token');
            window.dispatchEvent(new Event('auth:expired'));
        }
        throw new ApiError(response.status, extractApiErrorMessage(response.status, rawText));
    }

    if (!rawText) {
        return undefined as T;
    }

    return JSON.parse(rawText) as T;
}

export const api = {
    login(payload: { email: string; password: string }) {
        return request<{ token?: string; accessToken?: string }>('/api/users/login', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
    },

    register(payload: {
        email: string;
        phoneNumber: string;
        role: string;
        password: string;
        repeatPassword: string;
    }) {
        return request<{ email?: string }>('/api/users/registration', {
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

    async getRaces(page = 0, size = 100): Promise<PageResult<RaceResponse>> {
        const data = await request<Record<string, unknown>>(`/api/races?page=${page}&size=${size}`);
        const list = Array.isArray(data.content) ? data.content : [];
        return {
            content: list.map((item) => normalizeRace(item as Record<string, unknown>)),
            totalElements: Number(data.totalElements ?? data.total_elements ?? list.length),
            totalPages: Number(data.totalPages ?? data.total_pages ?? 1),
        };
    },

    async createRace(payload: { raceName: string; year: number }): Promise<RaceImportResult> {
        const raw = await request<Record<string, unknown>>('/api/races', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        const rawStatus = raw.importStatus ?? raw.import_status ?? raw.status;
        return {
            raceId: String(raw.raceId ?? raw.race_id ?? ''),
            raceName: String(raw.raceName ?? raw.race_name ?? payload.raceName),
            raceDate: raw.raceDate || raw.race_date ? String(raw.raceDate ?? raw.race_date) : undefined,
            sessionKey:
                raw.sessionKey != null || raw.session_key != null
                    ? Number(raw.sessionKey ?? raw.session_key)
                    : undefined,
            importStatus: rawStatus != null ? parseRaceImportStatus(rawStatus) : undefined,
            alreadyExists: Boolean(raw.alreadyExists ?? raw.already_exists ?? false),
        };
    },

    deleteRace(raceId: string) {
        if (!raceId || raceId === 'undefined') {
            return Promise.reject(new ApiError(400, 'Cannot delete race: missing race identifier.'));
        }
        return request<void>(`/api/races/${encodeURIComponent(raceId)}`, {
            method: 'DELETE',
        });
    },

    async getRaceDrivers(raceId: string, page = 0, size = 30): Promise<PageResult<DriverResponse>> {
        const data = await request<Record<string, unknown>>(
            `/api/races/${encodeURIComponent(raceId)}/drivers?page=${page}&size=${size}`
        );
        const list = Array.isArray(data.content) ? data.content : [];
        return {
            content: list.map((item) => normalizeDriver(item as Record<string, unknown>)),
            totalElements: Number(data.totalElements ?? data.total_elements ?? list.length),
            totalPages: Number(data.totalPages ?? data.total_pages ?? 1),
        };
    },

    async getTelemetryPoints(
        raceId: string,
        from: string,
        duration = 30
    ): Promise<TelemetryPointItem[]> {
        const data = await request<Array<Record<string, unknown>>>(
            `/api/races/${encodeURIComponent(raceId)}/telemetry?from=${encodeURIComponent(from)}&duration=${duration}`
        );
        if (!Array.isArray(data)) {
            return [];
        }
        return data.map((pt) => ({
            driverNumber: Number(pt.driverNumber ?? pt.driver_number ?? 0),
            x: Number(pt.x),
            y: Number(pt.y),
            timestamp: String(pt.timestamp ?? ''),
        }));
    },

    async analyzeCarImage(
        file: File,
        raceId?: string,
        driverNumber?: number
    ): Promise<CarAnalysisResponse & { imageUrl?: string | null; driverNumber?: number | null }> {
        const formData = new FormData();
        formData.append('file', file);

        const params = new URLSearchParams();
        if (raceId) {
            params.set('raceId', raceId);
        }
        if (driverNumber != null) {
            params.set('driverNumber', String(driverNumber));
        }
        const query = params.toString();
        const endpoint = query ? `/api/vision/cars?${query}` : '/api/vision/cars';

        const raw = await request<Record<string, unknown>>(endpoint, {
            method: 'POST',
            body: formData,
        });

        return parseCarAnalysisDto(raw);
    },

    async getRaceCarImages(raceId: string) {
        const list = await request<Array<Record<string, unknown>>>(
            `/api/vision/cars/race/${encodeURIComponent(raceId)}`
        );
        if (!Array.isArray(list)) {
            return [];
        }
        return list.map((raw) => parseCarAnalysisDto(raw));
    },
};

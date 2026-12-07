import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from './api/client';
import { AdminControls } from './components/AdminControls';
import { AuthScreen } from './components/AuthScreen';
import { RaceBroadcastView } from './components/RaceBroadcastView';
import type {
    AttachedDriverCar,
    DriverResponse,
    RaceResponse,
    VerificationProgress,
} from './types/api';
import { decodeJwt, isAdminToken } from './utils/jwt';

const VERIFICATION_STORAGE_KEY = 'f1_verification_progress';
const PENDING_CREDS_SESSION_KEY = 'f1_pending_credentials';

function readStoredVerification(): VerificationProgress | null {
    try {
        const raw = localStorage.getItem(VERIFICATION_STORAGE_KEY);
        return raw ? (JSON.parse(raw) as VerificationProgress) : null;
    } catch {
        return null;
    }
}

export function App() {
    const [token, setToken] = useState<string | null>(() => localStorage.getItem('f1_jwt_token'));
    const [verification, setVerification] = useState<VerificationProgress | null>(() =>
        readStoredVerification()
    );
    const [confirmingLink, setConfirmingLink] = useState(false);
    const [linkError, setLinkError] = useState<string | null>(null);

    const [races, setRaces] = useState<RaceResponse[]>([]);
    const [selectedRaceId, setSelectedRaceId] = useState('');
    const [drivers, setDrivers] = useState<DriverResponse[]>([]);
    const [loadingRaces, setLoadingRaces] = useState(false);
    const [loadingDrivers, setLoadingDrivers] = useState(false);
    const [attachedCars, setAttachedCars] = useState<Record<number, AttachedDriverCar>>({});

    const handledUrlTokenRef = useRef(false);

    const decoded = useMemo(() => decodeJwt(token), [token]);
    const isAdmin = useMemo(() => isAdminToken(token), [token]);

    const persistVerification = useCallback((next: VerificationProgress | null) => {
        setVerification(next);
        if (next) {
            localStorage.setItem(VERIFICATION_STORAGE_KEY, JSON.stringify(next));
        } else {
            localStorage.removeItem(VERIFICATION_STORAGE_KEY);
        }
    }, []);

    const tryAutoLoginAfterFullConfirmation = useCallback(async () => {
        try {
            const rawCreds = sessionStorage.getItem(PENDING_CREDS_SESSION_KEY);
            if (!rawCreds) {
                return;
            }
            const creds = JSON.parse(rawCreds) as { email: string; password: string };
            const res = await api.login(creds);
            const jwt = res.token ?? res.accessToken;
            if (jwt) {
                sessionStorage.removeItem(PENDING_CREDS_SESSION_KEY);
                localStorage.removeItem(VERIFICATION_STORAGE_KEY);
                localStorage.setItem('f1_jwt_token', jwt);
                setVerification(null);
                setToken(jwt);
            }
        } catch {
            sessionStorage.removeItem(PENDING_CREDS_SESSION_KEY);
        }
    }, []);

    const applyChannelConfirmation = useCallback(
        async (channel: 'email' | 'phone') => {
            const current = readStoredVerification() ?? {
                email: '',
                emailConfirmed: false,
                phoneConfirmed: false,
            };

            const thankYou =
                channel === 'phone'
                    ? 'Thank you! You have confirmed your phone number'
                    : 'Thank you! You have confirmed your email';

            const updated: VerificationProgress = {
                ...current,
                emailConfirmed: channel === 'email' ? true : current.emailConfirmed,
                phoneConfirmed: channel === 'phone' ? true : current.phoneConfirmed,
                lastThankYouMessage: thankYou,
            };

            persistVerification(updated);

            if (updated.emailConfirmed && updated.phoneConfirmed) {
                await tryAutoLoginAfterFullConfirmation();
            }
        },
        [persistVerification, tryAutoLoginAfterFullConfirmation]
    );

    useEffect(() => {
        if (handledUrlTokenRef.current) {
            return;
        }
        const params = new URLSearchParams(window.location.search);
        const urlToken = params.get('token');
        if (!urlToken) {
            return;
        }

        handledUrlTokenRef.current = true;
        const pathname = window.location.pathname.toLowerCase();
        const explicitType = params.get('type')?.toLowerCase();
        const channel: 'email' | 'phone' =
            pathname.includes('phone') || explicitType === 'phone' ? 'phone' : 'email';

        window.history.replaceState({}, '', '/');
        setConfirmingLink(true);
        setLinkError(null);

        api
            .confirmAccount(urlToken)
            .then(() => applyChannelConfirmation(channel))
            .catch((err) => {
                setLinkError(
                    err instanceof ApiError
                        ? err.message
                        : 'Failed to confirm the link. The token may have already been used.'
                );
            })
            .finally(() => {
                setConfirmingLink(false);
            });
    }, [applyChannelConfirmation]);

    useEffect(() => {
        const handleStorageSync = (event: StorageEvent) => {
            if (event.key === VERIFICATION_STORAGE_KEY) {
                const synced = readStoredVerification();
                setVerification(synced);
                if (synced && synced.emailConfirmed && synced.phoneConfirmed) {
                    void tryAutoLoginAfterFullConfirmation();
                }
            }
            if (event.key === 'f1_jwt_token') {
                setToken(event.newValue);
            }
        };

        window.addEventListener('storage', handleStorageSync);
        return () => window.removeEventListener('storage', handleStorageSync);
    }, [tryAutoLoginAfterFullConfirmation]);

    const loadRaces = useCallback(async (preferredRaceId?: string) => {
        setLoadingRaces(true);
        try {
            const page = await api.getRaces(0, 100);
            setRaces(page.content);
            setSelectedRaceId((prev) => {
                if (preferredRaceId && page.content.some((r) => r.raceId === preferredRaceId)) {
                    return preferredRaceId;
                }
                if (prev && page.content.some((r) => r.raceId === prev)) {
                    return prev;
                }
                return '';
            });
        } catch {
            setRaces([]);
        } finally {
            setLoadingRaces(false);
        }
    }, []);

    useEffect(() => {
        if (!token) {
            return;
        }
        void loadRaces();
    }, [token, loadRaces]);

    useEffect(() => {
        if (!token || !selectedRaceId) {
            setDrivers([]);
            setAttachedCars({});
            return;
        }
        let active = true;
        setLoadingDrivers(true);

        Promise.all([
            api.getRaceDrivers(selectedRaceId, 0, 30),
            api.getRaceCarImages(selectedRaceId).catch(() => []),
        ])
            .then(([driversRes, savedCars]) => {
                if (!active) {
                    return;
                }
                setDrivers(driversRes.content);
                const restored: Record<number, AttachedDriverCar> = {};
                for (const item of savedCars) {
                    if (item.driverNumber && item.imageUrl) {
                        restored[item.driverNumber] = {
                            previewUrl: item.imageUrl,
                            team: item.team,
                            status: item.status,
                            carNumber: item.carNumber,
                            confidence: item.confidence,
                            summary: item.summary,
                            liveryColors: item.liveryColors,
                        } as AttachedDriverCar;
                    }
                }
                setAttachedCars(restored);
            })
            .catch(() => {
                if (active) {
                    setDrivers([]);
                    setAttachedCars({});
                }
            })
            .finally(() => {
                if (active) {
                    setLoadingDrivers(false);
                }
            });

        return () => {
            active = false;
        };
    }, [token, selectedRaceId]);

    const handleAuthenticated = (newToken: string) => {
        sessionStorage.removeItem(PENDING_CREDS_SESSION_KEY);
        persistVerification(null);
        localStorage.setItem('f1_jwt_token', newToken);
        setToken(newToken);
    };

    const handleRegistrationStarted = (progress: VerificationProgress, password: string) => {
        sessionStorage.setItem(
            PENDING_CREDS_SESSION_KEY,
            JSON.stringify({ email: progress.email, password })
        );
        persistVerification(progress);
    };

    const handleLogout = () => {
        localStorage.removeItem('f1_jwt_token');
        setToken(null);
        setRaces([]);
        setSelectedRaceId('');
        setDrivers([]);
    };

    const handleCarAttached = (driverNumber: number, data: AttachedDriverCar) => {
        setAttachedCars((prev) => ({
            ...prev,
            [driverNumber]: data,
        }));
    };

    if (!token) {
        return (
            <AuthScreen
                verification={verification}
                confirmingLink={confirmingLink}
                linkError={linkError}
                onAuthenticated={handleAuthenticated}
                onRegistrationStarted={handleRegistrationStarted}
                onResetVerification={() => {
                    sessionStorage.removeItem(PENDING_CREDS_SESSION_KEY);
                    persistVerification(null);
                    setLinkError(null);
                }}
            />
        );
    }

    return (
        <div className="app-shell">
            <header className="pitwall-header">
                <div className="racing-stripe" />
                <div className="header-inner">
                    <div className="brand">
                        <span className="brand-mark">F1</span>
                        <div>
                            <h1>HISTORICAL TELEMETRY</h1>
                        </div>
                    </div>

                    <div className="header-status">
                        <span className="mono dim">{decoded?.sub ?? 'User'}</span>
                        <span className={`role-badge ${isAdmin ? 'admin' : 'user'}`}>
              {isAdmin ? 'ADMIN' : 'USER'}
            </span>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
                            Log out
                        </button>
                    </div>
                </div>
            </header>

            <main className="pitwall-main">
                {isAdmin && (
                    <AdminControls
                        races={races}
                        selectedRaceId={selectedRaceId}
                        onSelectRace={setSelectedRaceId}
                        drivers={drivers}
                        onRacesChanged={loadRaces}
                        onCarAttached={handleCarAttached}
                    />
                )}

                <RaceBroadcastView
                    races={races}
                    selectedRaceId={selectedRaceId}
                    onSelectRace={setSelectedRaceId}
                    drivers={drivers}
                    loadingRaces={loadingRaces}
                    loadingDrivers={loadingDrivers}
                    attachedCars={attachedCars}
                />
            </main>
        </div>
    );
}
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '../api/client';
import type { VerificationProgress } from '../types/api';
import { decodeJwt, isAdminToken } from '../utils/jwt';

const VERIFICATION_STORAGE_KEY = 'f1_verification_progress';
const PENDING_CREDS_SESSION_KEY = 'f1_pending_credentials';

function readValidStoredToken(): string | null {
    const saved = localStorage.getItem('f1_jwt_token');
    if (!saved) {
        return null;
    }
    const payload = decodeJwt(saved);
    if (payload?.exp && payload.exp * 1000 <= Date.now()) {
        localStorage.removeItem('f1_jwt_token');
        return null;
    }
    return saved;
}

function readStoredVerification(): VerificationProgress | null {
    try {
        const raw = localStorage.getItem(VERIFICATION_STORAGE_KEY);
        return raw ? (JSON.parse(raw) as VerificationProgress) : null;
    } catch {
        return null;
    }
}

export function useAuthSession(onLoggedOut?: () => void) {
    const [token, setToken] = useState<string | null>(() => readValidStoredToken());
    const [verification, setVerification] = useState<VerificationProgress | null>(() =>
        readStoredVerification()
    );
    const [confirmingLink, setConfirmingLink] = useState(false);
    const [linkError, setLinkError] = useState<string | null>(null);

    const handledUrlTokenRef = useRef(false);
    const onLoggedOutRef = useRef(onLoggedOut);
    onLoggedOutRef.current = onLoggedOut;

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

    const handleLogout = useCallback(() => {
        localStorage.removeItem('f1_jwt_token');
        setToken(null);
        onLoggedOutRef.current?.();
    }, []);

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
                if (!event.newValue) {
                    handleLogout();
                } else {
                    setToken(event.newValue);
                }
            }
        };

        window.addEventListener('storage', handleStorageSync);
        return () => window.removeEventListener('storage', handleStorageSync);
    }, [tryAutoLoginAfterFullConfirmation, handleLogout]);

    useEffect(() => {
        window.addEventListener('auth:expired', handleLogout);
        return () => window.removeEventListener('auth:expired', handleLogout);
    }, [handleLogout]);

    const handleAuthenticated = useCallback(
        (newToken: string) => {
            sessionStorage.removeItem(PENDING_CREDS_SESSION_KEY);
            persistVerification(null);
            localStorage.setItem('f1_jwt_token', newToken);
            setToken(newToken);
        },
        [persistVerification]
    );

    const handleRegistrationStarted = useCallback(
        (progress: VerificationProgress, password: string) => {
            sessionStorage.setItem(
                PENDING_CREDS_SESSION_KEY,
                JSON.stringify({ email: progress.email, password })
            );
            persistVerification(progress);
        },
        [persistVerification]
    );

    const resetVerification = useCallback(() => {
        sessionStorage.removeItem(PENDING_CREDS_SESSION_KEY);
        persistVerification(null);
        setLinkError(null);
    }, [persistVerification]);

    return {
        token,
        decoded,
        isAdmin,
        verification,
        confirmingLink,
        linkError,
        handleLogout,
        handleAuthenticated,
        handleRegistrationStarted,
        resetVerification,
    };
}

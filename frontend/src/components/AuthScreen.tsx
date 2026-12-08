import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api/client';
import type { VerificationProgress } from '../types/api';

interface AuthScreenProps {
    verification: VerificationProgress | null;
    confirmingLink: boolean;
    linkError: string | null;
    onAuthenticated: (token: string) => void;
    onRegistrationStarted: (progress: VerificationProgress, password: string) => void;
    onResetVerification: () => void;
}

const UA_PHONE_REGEX = /^(\+380|0)\d{9}$/;

export function AuthScreen({
                               verification,
                               confirmingLink,
                               linkError,
                               onAuthenticated,
                               onRegistrationStarted,
                               onResetVerification,
                           }: AuthScreenProps) {
    const [view, setView] = useState<'login' | 'register'>('login');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [loginEmail, setLoginEmail] = useState(verification?.email ?? '');
    const [loginPassword, setLoginPassword] = useState('');

    const [regForm, setRegForm] = useState({
        email: '',
        phoneNumber: '',
        password: '',
        repeatPassword: '',
    });

    useEffect(() => {
        const baseUrl = import.meta.env.VITE_API_URL ?? 'https://formula1-backend-1053881777696.europe-west1.run.app';
        fetch(`${baseUrl}/actuator/health`).catch(() => {});
    }, []);

    useEffect(() => {
        if (verification?.email) {
            setLoginEmail(verification.email);
        }
    }, [verification]);

    const isPendingBoth =
        verification !== null && (!verification.emailConfirmed || !verification.phoneConfirmed);

    const isBothConfirmed =
        verification !== null && verification.emailConfirmed && verification.phoneConfirmed;

    const remainingPrompt =
        verification && verification.emailConfirmed && !verification.phoneConfirmed
            ? 'Please, also confirm your phone number!'
            : verification && verification.phoneConfirmed && !verification.emailConfirmed
                ? 'Please, also confirm your email!'
                : 'Confirm your email and phone number using the links sent to your email and WhatsApp!';

    const handleLogin = async (e: FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            const res = await api.login({ email: loginEmail.trim(), password: loginPassword });
            const jwt = res.token ?? res.accessToken;
            if (!jwt) {
                throw new Error('Server did not return an authorization token');
            }
            onAuthenticated(jwt);
        } catch (err) {
            setError(err instanceof ApiError ? err.message : 'Invalid email or password');
        } finally {
            setBusy(false);
        }
    };

    const handleRegister = async (e: FormEvent) => {
        e.preventDefault();
        setError(null);

        const normalizedPhone = regForm.phoneNumber.replace(/[^\d+]/g, '');

        if (!UA_PHONE_REGEX.test(normalizedPhone)) {
            setError('Enter a phone number in the format +380XXXXXXXXX');
            return;
        }

        if (regForm.password.length < 8 || regForm.password.length > 35) {
            setError('Password must be between 8 and 35 characters');
            return;
        }

        if (regForm.password !== regForm.repeatPassword) {
            setError('Passwords do not match');
            return;
        }

        setBusy(true);
        try {
            const created = await api.register({
                email: regForm.email.trim(),
                phoneNumber: normalizedPhone,
                role: 'USER',
                password: regForm.password,
                repeatPassword: regForm.repeatPassword,
            });
            onRegistrationStarted(
                {
                    email: created.email ?? regForm.email.trim(),
                    emailConfirmed: false,
                    phoneConfirmed: false,
                },
                regForm.password
            );
            setView('login');
        } catch (err) {
            setError(err instanceof ApiError ? err.message : 'Error creating account');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="auth-wrapper">
            <div className="card auth-card">
                <div className="auth-brand">
                    <span className="brand-mark">F1</span>
                    <div>
                        <div className="brand-title">HISTORICAL TELEMETRY</div>
                    </div>
                </div>

                {confirmingLink && (
                    <div className="alert alert-ok">Verifying confirmation link...</div>
                )}

                {linkError && <div className="alert alert-err">{linkError}</div>}

                {verification?.lastThankYouMessage && (
                    <div className="alert alert-ok">{verification.lastThankYouMessage}</div>
                )}

                {isPendingBoth && (
                    <div className="verification-box">
                        <h2 className="verification-heading">{remainingPrompt}</h2>
                        <p className="dim">
                            Account activation links have been sent to <span className="mono">{verification.email}</span> and
                            WhatsApp. Follow both links to access races.
                        </p>

                        <div className="verification-checklist">
                            <div className="check-item">
                                <span>Email</span>
                                <span className={`pill ${verification.emailConfirmed ? 'pill-ok' : 'pill-wait'}`}>
                                    {verification.emailConfirmed ? 'Confirmed' : 'Pending'}
                                </span>
                            </div>
                            <div className="check-item">
                                <span>Phone number (WhatsApp)</span>
                                <span className={`pill ${verification.phoneConfirmed ? 'pill-ok' : 'pill-wait'}`}>
                                    {verification.phoneConfirmed ? 'Confirmed' : 'Pending'}
                                </span>
                            </div>
                        </div>

                        <button
                            type="button"
                            className="btn btn-link"
                            onClick={onResetVerification}
                        >
                            Back to sign in
                        </button>
                    </div>
                )}

                {!isPendingBoth && view === 'login' && (
                    <>
                        <h1 className="auth-heading">SIGN IN</h1>

                        {isBothConfirmed && (
                            <div className="alert alert-ok">
                                Email and phone number confirmed. Sign in to access races.
                            </div>
                        )}

                        {error && <div className="alert alert-err">{error}</div>}

                        <form onSubmit={handleLogin} className="form-grid">
                            <label className="field">
                                <span>Email</span>
                                <input
                                    type="email"
                                    required
                                    value={loginEmail}
                                    onChange={(e) => setLoginEmail(e.target.value)}
                                    placeholder="name@example.com"
                                />
                            </label>

                            <label className="field">
                                <span>Password</span>
                                <input
                                    type="password"
                                    required
                                    value={loginPassword}
                                    onChange={(e) => setLoginPassword(e.target.value)}
                                    placeholder="••••••••"
                                />
                            </label>

                            <button type="submit" className="btn btn-primary btn-full" disabled={busy}>
                                {busy ? 'Signing in...' : 'Sign in'}
                            </button>

                            <button
                                type="button"
                                className="btn btn-secondary btn-full"
                                disabled={busy}
                                onClick={() => {
                                    setView('register');
                                    setError(null);
                                }}
                            >
                                Create account
                            </button>
                        </form>
                    </>
                )}

                {!isPendingBoth && view === 'register' && (
                    <>
                        <h1 className="auth-heading">SIGN UP</h1>

                        {error && <div className="alert alert-err">{error}</div>}

                        <form onSubmit={handleRegister} className="form-grid">
                            <label className="field">
                                <span>Email</span>
                                <input
                                    type="email"
                                    required
                                    value={regForm.email}
                                    onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                                    placeholder="name@example.com"
                                />
                            </label>

                            <label className="field">
                                <span>Phone number (WhatsApp)</span>
                                <input
                                    required
                                    value={regForm.phoneNumber}
                                    onChange={(e) => setRegForm({ ...regForm, phoneNumber: e.target.value })}
                                    placeholder="+380991234567"
                                />
                            </label>

                            <div className="grid-2-tight">
                                <label className="field">
                                    <span>Password</span>
                                    <input
                                        type="password"
                                        required
                                        minLength={8}
                                        maxLength={35}
                                        value={regForm.password}
                                        onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                                    />
                                </label>
                                <label className="field">
                                    <span>Confirm password</span>
                                    <input
                                        type="password"
                                        required
                                        minLength={8}
                                        maxLength={35}
                                        value={regForm.repeatPassword}
                                        onChange={(e) => setRegForm({ ...regForm, repeatPassword: e.target.value })}
                                    />
                                </label>
                            </div>

                            <button type="submit" className="btn btn-primary btn-full" disabled={busy}>
                                {busy ? 'Registering...' : 'Register'}
                            </button>

                            <button
                                type="button"
                                className="btn btn-secondary btn-full"
                                disabled={busy}
                                onClick={() => {
                                    setView('login');
                                    setError(null);
                                }}
                            >
                                Back to sign in
                            </button>
                        </form>
                    </>
                )}
            </div>
        </div>
    );
}

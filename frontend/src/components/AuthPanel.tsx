import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../api/client';
import type { UserResponse } from '../types/api';

interface AuthPanelProps {
    token: string | null;
    userEmail: string | null;
    isAdmin: boolean;
    onLoginSuccess: (token: string) => void;
    onLogout: () => void;
}

export function AuthPanel({
                              token,
                              userEmail,
                              isAdmin,
                              onLoginSuccess,
                              onLogout,
                          }: AuthPanelProps) {
    const [loginEmail, setLoginEmail] = useState('');
    const [loginPassword, setLoginPassword] = useState('');

    const [regForm, setRegForm] = useState({
        email: '',
        password: '',
        repeatPassword: '',
        firstName: '',
        lastName: '',
        phoneNumber: '',
    });

    const [confirmToken, setConfirmToken] = useState('');

    const [targetUserId, setTargetUserId] = useState('');
    const [targetStatus, setTargetStatus] = useState('ACTIVE');

    const [busy, setBusy] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
    const [lastUserResult, setLastUserResult] = useState<UserResponse | null>(null);

    const handleLogin = async (e: FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setFeedback(null);
        try {
            const res = await api.login({ email: loginEmail, password: loginPassword });
            const jwt = res.token ?? res.accessToken;
            if (!jwt) {
                throw new Error('Token was not returned by server');
            }
            onLoginSuccess(jwt);
            setFeedback({ type: 'ok', text: 'Authenticated successfully' });
        } catch (err) {
            setFeedback({
                type: 'err',
                text: err instanceof ApiError ? err.message : 'Authentication failed',
            });
        } finally {
            setBusy(false);
        }
    };

    const handleRegister = async (e: FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setFeedback(null);
        try {
            const created = await api.register(regForm);
            setLastUserResult(created);
            setFeedback({
                type: 'ok',
                text: `Registered user ${created.email}. Check confirmation token to activate.`,
            });
        } catch (err) {
            setFeedback({
                type: 'err',
                text: err instanceof ApiError ? err.message : 'Registration failed',
            });
        } finally {
            setBusy(false);
        }
    };

    const handleConfirm = async (e: FormEvent) => {
        e.preventDefault();
        if (!confirmToken.trim()) {
            return;
        }
        setBusy(true);
        setFeedback(null);
        try {
            await api.confirmAccount(confirmToken.trim());
            setFeedback({ type: 'ok', text: 'Account confirmed successfully' });
            setConfirmToken('');
        } catch (err) {
            setFeedback({
                type: 'err',
                text: err instanceof ApiError ? err.message : 'Confirmation failed',
            });
        } finally {
            setBusy(false);
        }
    };

    const handleUpdateStatus = async (e: FormEvent) => {
        e.preventDefault();
        if (!targetUserId.trim()) {
            return;
        }
        setBusy(true);
        setFeedback(null);
        try {
            const updated = await api.updateUserStatus(targetUserId.trim(), { status: targetStatus });
            setLastUserResult(updated);
            setFeedback({
                type: 'ok',
                text: `Updated status for ${updated.email ?? updated.id} to ${updated.status ?? targetStatus}`,
            });
        } catch (err) {
            setFeedback({
                type: 'err',
                text: err instanceof ApiError ? err.message : 'Status update failed',
            });
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="panel-stack">
            {feedback && (
                <div className={`alert ${feedback.type === 'ok' ? 'alert-ok' : 'alert-err'}`}>
                    {feedback.text}
                </div>
            )}

            <div className="grid-2">
                <section className="card">
                    <div className="card-header">
                        <span className="endpoint-badge post">POST /api/users/login</span>
                        <h2>Pit-Wall Sign In</h2>
                    </div>

                    {token ? (
                        <div className="session-box">
                            <div className="kv-row">
                                <span className="kv-label">Driver / Operator</span>
                                <span className="mono">{userEmail ?? 'Authenticated'}</span>
                            </div>
                            <div className="kv-row">
                                <span className="kv-label">Clearance</span>
                                <span className={`pill ${isAdmin ? 'pill-red' : 'pill-cyan'}`}>
                  {isAdmin ? 'ROLE_ADMIN' : 'ROLE_USER'}
                </span>
                            </div>
                            <div className="token-preview mono">{token}</div>
                            <button type="button" className="btn btn-secondary" onClick={onLogout}>
                                Sign Out
                            </button>
                        </div>
                    ) : (
                        <form onSubmit={handleLogin} className="form-grid">
                            <label className="field">
                                <span>Email</span>
                                <input
                                    type="email"
                                    required
                                    value={loginEmail}
                                    onChange={(e) => setLoginEmail(e.target.value)}
                                    placeholder="engineer@f1telemetry.io"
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
                            <button type="submit" className="btn btn-primary" disabled={busy}>
                                Authenticate
                            </button>
                        </form>
                    )}
                </section>

                <section className="card">
                    <div className="card-header">
                        <span className="endpoint-badge post">POST /api/users/registration</span>
                        <h2>Register Operator</h2>
                    </div>
                    <form onSubmit={handleRegister} className="form-grid">
                        <div className="grid-2-tight">
                            <label className="field">
                                <span>First Name</span>
                                <input
                                    required
                                    value={regForm.firstName}
                                    onChange={(e) => setRegForm({ ...regForm, firstName: e.target.value })}
                                    placeholder="Charles"
                                />
                            </label>
                            <label className="field">
                                <span>Last Name</span>
                                <input
                                    required
                                    value={regForm.lastName}
                                    onChange={(e) => setRegForm({ ...regForm, lastName: e.target.value })}
                                    placeholder="Leclerc"
                                />
                            </label>
                        </div>
                        <div className="grid-2-tight">
                            <label className="field">
                                <span>Email</span>
                                <input
                                    type="email"
                                    required
                                    value={regForm.email}
                                    onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                                    placeholder="charles@scuderia.it"
                                />
                            </label>
                            <label className="field">
                                <span>Phone Number</span>
                                <input
                                    required
                                    value={regForm.phoneNumber}
                                    onChange={(e) => setRegForm({ ...regForm, phoneNumber: e.target.value })}
                                    placeholder="+380991234567"
                                />
                            </label>
                        </div>
                        <div className="grid-2-tight">
                            <label className="field">
                                <span>Password</span>
                                <input
                                    type="password"
                                    required
                                    value={regForm.password}
                                    onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                                />
                            </label>
                            <label className="field">
                                <span>Repeat Password</span>
                                <input
                                    type="password"
                                    required
                                    value={regForm.repeatPassword}
                                    onChange={(e) => setRegForm({ ...regForm, repeatPassword: e.target.value })}
                                />
                            </label>
                        </div>
                        <button type="submit" className="btn btn-primary" disabled={busy}>
                            Create Account
                        </button>
                    </form>
                </section>
            </div>

            <div className="grid-2">
                <section className="card">
                    <div className="card-header">
                        <span className="endpoint-badge post">POST /api/users/confirmation</span>
                        <h2>Activate Account Token</h2>
                    </div>
                    <form onSubmit={handleConfirm} className="inline-form">
                        <input
                            required
                            value={confirmToken}
                            onChange={(e) => setConfirmToken(e.target.value)}
                            placeholder="Paste verification token..."
                        />
                        <button type="submit" className="btn btn-cyan" disabled={busy}>
                            Confirm Token
                        </button>
                    </form>
                </section>

                <section className="card">
                    <div className="card-header">
                        <span className="endpoint-badge put">PUT /api/users/{'{id}'}/status</span>
                        <h2>User Status Control (Admin)</h2>
                    </div>
                    <form onSubmit={handleUpdateStatus} className="form-grid">
                        <div className="grid-2-tight">
                            <label className="field">
                                <span>User UUID</span>
                                <input
                                    required
                                    value={targetUserId}
                                    onChange={(e) => setTargetUserId(e.target.value)}
                                    placeholder="00000000-0000-0000-0000-000000000000"
                                />
                            </label>
                            <label className="field">
                                <span>New Status</span>
                                <select value={targetStatus} onChange={(e) => setTargetStatus(e.target.value)}>
                                    <option value="ACTIVE">ACTIVE</option>
                                    <option value="PENDING">PENDING</option>
                                    <option value="SUSPENDED">SUSPENDED</option>
                                    <option value="BANNED">BANNED</option>
                                </select>
                            </label>
                        </div>
                        <button type="submit" className="btn btn-secondary" disabled={busy}>
                            Update User Status
                        </button>
                    </form>
                </section>
            </div>

            {lastUserResult && (
                <section className="card">
                    <div className="card-header">
                        <h3>Last Identity Response Payload</h3>
                    </div>
                    <pre className="json-box">{JSON.stringify(lastUserResult, null, 2)}</pre>
                </section>
            )}
        </div>
    );
}
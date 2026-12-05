import { useMemo, useState } from 'react';
import { AuthPanel } from './components/AuthPanel';
import { BroadcastFallback } from './components/BroadcastFallback';
import { CarVisionView } from './components/CarVisionView';
import { RacesView } from './components/RacesView';
import { TelemetryExplorer } from './components/TelemetryExplorer';
import type { RaceResponse } from './types/api';
import { decodeJwt, isAdminToken } from './utils/jwt';

type TabKey = 'races' | 'broadcast' | 'telemetry' | 'vision' | 'auth';

export function App() {
    const [activeTab, setActiveTab] = useState<TabKey>('races');
    const [token, setToken] = useState<string | null>(() => localStorage.getItem('f1_jwt_token'));
    const [broadcastRace, setBroadcastRace] = useState<RaceResponse | null>(null);
    const [telemetryRace, setTelemetryRace] = useState<RaceResponse | null>(null);

    const decoded = useMemo(() => decodeJwt(token), [token]);
    const isAdmin = useMemo(() => isAdminToken(token), [token]);

    const handleLoginSuccess = (newToken: string) => {
        localStorage.setItem('f1_jwt_token', newToken);
        setToken(newToken);
    };

    const handleLogout = () => {
        localStorage.removeItem('f1_jwt_token');
        setToken(null);
    };

    const handleSelectBroadcast = (race: RaceResponse) => {
        setBroadcastRace(race);
        setActiveTab('broadcast');
    };

    const handleSelectHistory = (race: RaceResponse) => {
        setTelemetryRace(race);
        setActiveTab('telemetry');
    };

    const tabs: { key: TabKey; label: string; tag: string }[] = [
        { key: 'races', label: 'Grand Prix', tag: '01' },
        { key: 'broadcast', label: 'Broadcast', tag: '02' },
        { key: 'telemetry', label: 'Telemetry', tag: '03' },
        { key: 'vision', label: 'Car Vision', tag: '04' },
        { key: 'auth', label: 'Pit Access', tag: '05' },
    ];

    return (
        <div className="app-shell">
            <header className="pitwall-header">
                <div className="racing-stripe" />
                <div className="header-inner">
                    <div className="brand">
                        <span className="brand-mark">F1</span>
                        <div>
                            <h1>PIT-WALL TELEMETRY</h1>
                            <span className="subtitle mono">RACE CONTROL &amp; DATA OPERATIONS</span>
                        </div>
                    </div>

                    <div className="header-status">
                        {broadcastRace && (
                            <button
                                type="button"
                                className="active-race-pill"
                                onClick={() => setActiveTab('broadcast')}
                            >
                                <span className="dot-live" />
                                <span>{broadcastRace.raceName}</span>
                            </button>
                        )}
                        <button
                            type="button"
                            className={`auth-status-pill ${token ? 'online' : 'offline'}`}
                            onClick={() => setActiveTab('auth')}
                        >
                            <span className="mono">{token ? decoded?.sub ?? 'AUTHENTICATED' : 'GUEST MODE'}</span>
                            {isAdmin && <span className="admin-tag">ADMIN</span>}
                        </button>
                    </div>
                </div>

                <nav className="pitwall-nav">
                    {tabs.map((tab) => (
                        <button
                            key={tab.key}
                            type="button"
                            className={`nav-tab ${activeTab === tab.key ? 'active' : ''}`}
                            onClick={() => setActiveTab(tab.key)}
                        >
                            <span className="tab-num mono">{tab.tag}</span>
                            <span>{tab.label}</span>
                        </button>
                    ))}
                </nav>
            </header>

            <main className="pitwall-main">
                {activeTab === 'races' && (
                    <RacesView
                        isAdmin={isAdmin}
                        onSelectBroadcast={handleSelectBroadcast}
                        onSelectHistory={handleSelectHistory}
                    />
                )}

                {activeTab === 'broadcast' && (
                    <BroadcastFallback
                        race={broadcastRace}
                        onBackToRaces={() => setActiveTab('races')}
                        onOpenTelemetry={handleSelectHistory}
                    />
                )}

                {activeTab === 'telemetry' && <TelemetryExplorer initialRace={telemetryRace} />}

                {activeTab === 'vision' && <CarVisionView />}

                {activeTab === 'auth' && (
                    <AuthPanel
                        token={token}
                        userEmail={decoded?.sub ?? null}
                        isAdmin={isAdmin}
                        onLoginSuccess={handleLoginSuccess}
                        onLogout={handleLogout}
                    />
                )}
            </main>
        </div>
    );
}
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api/client';
import type { DriverResponse, PageResponse, RaceResponse } from '../types/api';

interface RacesViewProps {
    isAdmin: boolean;
    onSelectBroadcast: (race: RaceResponse) => void;
    onSelectHistory: (race: RaceResponse) => void;
}

export function RacesView({ isAdmin, onSelectBroadcast, onSelectHistory }: RacesViewProps) {
    const [racesPage, setRacesPage] = useState<PageResponse<RaceResponse> | null>(null);
    const [page, setPage] = useState(0);
    const [loading, setLoading] = useState(false);

    const [raceName, setRaceName] = useState('');
    const [year, setYear] = useState(2024);
    const [sessionName, setSessionName] = useState('Race');
    const [creating, setCreating] = useState(false);

    const [lookupId, setLookupId] = useState('');
    const [selectedRace, setSelectedRace] = useState<RaceResponse | null>(null);
    const [driversPage, setDriversPage] = useState<PageResponse<DriverResponse> | null>(null);
    const [driversLoading, setDriversLoading] = useState(false);

    const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    const loadRaces = useCallback(async (targetPage: number) => {
        setLoading(true);
        try {
            const data = await api.getRaces(targetPage, 10);
            setRacesPage(data);
            setPage(data.number);
        } catch (err) {
            setFeedback({
                type: 'err',
                text: err instanceof ApiError ? err.message : 'Failed to load races',
            });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadRaces(0);
    }, [loadRaces]);

    const inspectRace = async (raceId: string) => {
        setDriversLoading(true);
        setFeedback(null);
        try {
            const [race, drivers] = await Promise.all([
                api.getRace(raceId),
                api.getRaceDrivers(raceId, 0, 30),
            ]);
            setSelectedRace(race);
            setDriversPage(drivers);
        } catch (err) {
            setFeedback({
                type: 'err',
                text: err instanceof ApiError ? err.message : 'Failed to fetch race details',
            });
        } finally {
            setDriversLoading(false);
        }
    };

    const handleCreateRace = async (e: FormEvent) => {
        e.preventDefault();
        setCreating(true);
        setFeedback(null);
        try {
            const created = await api.createRace({
                raceName: raceName.trim(),
                year: Number(year),
                sessionName: sessionName.trim() || undefined,
            });
            setFeedback({
                type: 'ok',
                text: `Imported Grand Prix "${created.raceName}" (Session ${created.sessionKey})`,
            });
            setRaceName('');
            await loadRaces(0);
            await inspectRace(created.raceId);
        } catch (err) {
            setFeedback({
                type: 'err',
                text: err instanceof ApiError ? err.message : 'Failed to create race',
            });
        } finally {
            setCreating(false);
        }
    };

    const handleDeleteRace = async (race: RaceResponse) => {
        setFeedback(null);
        try {
            await api.deleteRace(race.raceId);
            setFeedback({ type: 'ok', text: `Deleted race "${race.raceName}"` });
            if (selectedRace?.raceId === race.raceId) {
                setSelectedRace(null);
                setDriversPage(null);
            }
            await loadRaces(page);
        } catch (err) {
            setFeedback({
                type: 'err',
                text: err instanceof ApiError ? err.message : 'Failed to delete race',
            });
        }
    };

    const handleLookup = async (e: FormEvent) => {
        e.preventDefault();
        if (!lookupId.trim()) {
            return;
        }
        await inspectRace(lookupId.trim());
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
                        <span className="endpoint-badge post">POST /api/races</span>
                        <h2>Import OpenF1 Session {isAdmin ? '' : '(Admin)'}</h2>
                    </div>
                    <form onSubmit={handleCreateRace} className="form-grid">
                        <div className="grid-3-tight">
                            <label className="field">
                                <span>Circuit / Grand Prix</span>
                                <input
                                    required
                                    value={raceName}
                                    onChange={(e) => setRaceName(e.target.value)}
                                    placeholder="Monaco"
                                />
                            </label>
                            <label className="field">
                                <span>Season Year</span>
                                <input
                                    type="number"
                                    min={2018}
                                    max={2030}
                                    required
                                    value={year}
                                    onChange={(e) => setYear(Number(e.target.value))}
                                />
                            </label>
                            <label className="field">
                                <span>Session</span>
                                <input
                                    value={sessionName}
                                    onChange={(e) => setSessionName(e.target.value)}
                                    placeholder="Race"
                                />
                            </label>
                        </div>
                        <button type="submit" className="btn btn-primary" disabled={creating}>
                            {creating ? 'Importing Drivers & Telemetry...' : 'Import Race'}
                        </button>
                    </form>
                </section>

                <section className="card">
                    <div className="card-header">
                        <span className="endpoint-badge get">GET /api/races/{'{id}'}</span>
                        <h2>Direct Race Lookup</h2>
                    </div>
                    <form onSubmit={handleLookup} className="inline-form">
                        <input
                            value={lookupId}
                            onChange={(e) => setLookupId(e.target.value)}
                            placeholder="Enter race UUID..."
                        />
                        <button type="submit" className="btn btn-cyan" disabled={driversLoading}>
                            Inspect Race
                        </button>
                    </form>
                </section>
            </div>

            <section className="card">
                <div className="card-header space-between">
                    <div>
                        <span className="endpoint-badge get">GET /api/races</span>
                        <h2>Available Grand Prix Sessions</h2>
                    </div>
                    <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => loadRaces(page)}
                        disabled={loading}
                    >
                        Refresh
                    </button>
                </div>

                <div className="table-wrap">
                    <table className="data-table">
                        <thead>
                        <tr>
                            <th>Grand Prix</th>
                            <th>Session Key</th>
                            <th>Race Date (UTC)</th>
                            <th>Race ID</th>
                            <th>Actions</th>
                        </tr>
                        </thead>
                        <tbody>
                        {racesPage?.content.length ? (
                            racesPage.content.map((race) => (
                                <tr key={race.raceId}>
                                    <td className="strong">{race.raceName}</td>
                                    <td className="mono">#{race.sessionKey}</td>
                                    <td className="mono">{race.raceDate}</td>
                                    <td className="mono dim">{race.raceId}</td>
                                    <td>
                                        <div className="action-row">
                                            <button
                                                type="button"
                                                className="btn btn-primary btn-sm"
                                                onClick={() => onSelectBroadcast(race)}
                                            >
                                                Broadcast
                                            </button>
                                            <button
                                                type="button"
                                                className="btn btn-cyan btn-sm"
                                                onClick={() => onSelectHistory(race)}
                                            >
                                                Telemetry
                                            </button>
                                            <button
                                                type="button"
                                                className="btn btn-secondary btn-sm"
                                                onClick={() => inspectRace(race.raceId)}
                                            >
                                                Drivers
                                            </button>
                                            <button
                                                type="button"
                                                className="btn btn-danger btn-sm"
                                                onClick={() => handleDeleteRace(race)}
                                            >
                                                Delete
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))
                        ) : (
                            <tr>
                                <td colSpan={5} className="empty-cell">
                                    {loading ? 'Loading sessions...' : 'No races imported yet.'}
                                </td>
                            </tr>
                        )}
                        </tbody>
                    </table>
                </div>

                {racesPage && racesPage.totalPages > 1 && (
                    <div className="pagination-bar">
                        <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={racesPage.first}
                            onClick={() => loadRaces(page - 1)}
                        >
                            Prev
                        </button>
                        <span className="mono">
              Page {racesPage.number + 1} / {racesPage.totalPages} ({racesPage.totalElements} total)
            </span>
                        <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={racesPage.last}
                            onClick={() => loadRaces(page + 1)}
                        >
                            Next
                        </button>
                    </div>
                )}
            </section>

            {selectedRace && (
                <section className="card">
                    <div className="card-header space-between">
                        <div>
                            <span className="endpoint-badge get">GET /api/races/{'{id}'}/drivers</span>
                            <h2>
                                {selectedRace.raceName} — Entry List (#{selectedRace.sessionKey})
                            </h2>
                        </div>
                        <div className="action-row">
                            <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => onSelectBroadcast(selectedRace)}
                            >
                                Open Broadcast Stage
                            </button>
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                    setSelectedRace(null);
                                    setDriversPage(null);
                                }}
                            >
                                Close
                            </button>
                        </div>
                    </div>

                    {driversLoading ? (
                        <div className="empty-cell">Loading grid drivers...</div>
                    ) : (
                        <div className="drivers-grid">
                            {driversPage?.content.map((d) => (
                                <div key={d.id ?? d.driverId ?? d.driverNumber} className="driver-chip">
                                    <span className="driver-num mono">#{d.driverNumber}</span>
                                    <span className="driver-name">{d.fullName}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </section>
            )}
        </div>
    );
}
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api/client';
import type { RaceResponse, TelemetryPointResponse } from '../types/api';

interface TelemetryExplorerProps {
    initialRace: RaceResponse | null;
}

export function TelemetryExplorer({ initialRace }: TelemetryExplorerProps) {
    const [raceId, setRaceId] = useState(initialRace?.raceId ?? '');
    const [from, setFrom] = useState(initialRace?.raceDate ?? '');
    const [duration, setDuration] = useState(10);
    const [driverFilter, setDriverFilter] = useState('');

    const [points, setPoints] = useState<TelemetryPointResponse[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (initialRace) {
            setRaceId(initialRace.raceId);
            setFrom(initialRace.raceDate);
        }
    }, [initialRace]);

    const handleFetch = async (e: FormEvent) => {
        e.preventDefault();
        if (!raceId.trim() || !from.trim()) {
            return;
        }
        setLoading(true);
        setError(null);
        try {
            const data = await api.getTelemetryPoints(raceId.trim(), from.trim(), duration);
            setPoints(data);
        } catch (err) {
            setError(err instanceof ApiError ? err.message : 'Failed to fetch telemetry points');
            setPoints([]);
        } finally {
            setLoading(false);
        }
    };

    const filteredPoints = driverFilter.trim()
        ? points.filter((p) => String(p.driverNumber) === driverFilter.trim())
        : points;

    return (
        <div className="panel-stack">
            <section className="card">
                <div className="card-header">
                    <span className="endpoint-badge get">GET /api/races/{'{raceId}'}/telemetry</span>
                    <h2>Historical Telemetry Window</h2>
                </div>

                <form onSubmit={handleFetch} className="form-grid">
                    <div className="grid-3-tight">
                        <label className="field">
                            <span>Race UUID</span>
                            <input
                                required
                                value={raceId}
                                onChange={(e) => setRaceId(e.target.value)}
                                placeholder="Race UUID..."
                            />
                        </label>
                        <label className="field">
                            <span>From Timestamp (ISO-8601)</span>
                            <input
                                required
                                value={from}
                                onChange={(e) => setFrom(e.target.value)}
                                placeholder="2024-05-26T13:00:00"
                            />
                        </label>
                        <label className="field">
                            <span>Duration (seconds, max 60)</span>
                            <input
                                type="number"
                                step="0.5"
                                min="0.1"
                                max="60"
                                required
                                value={duration}
                                onChange={(e) => setDuration(Number(e.target.value))}
                            />
                        </label>
                    </div>
                    <div className="action-row">
                        <button type="submit" className="btn btn-primary" disabled={loading}>
                            {loading ? 'Querying Coordinates...' : 'Fetch Telemetry Slice'}
                        </button>
                        <input
                            className="filter-input"
                            value={driverFilter}
                            onChange={(e) => setDriverFilter(e.target.value)}
                            placeholder="Filter loaded points by driver number..."
                        />
                    </div>
                </form>
            </section>

            {error && <div className="alert alert-err">{error}</div>}

            <section className="card">
                <div className="card-header space-between">
                    <h3>Telemetry Coordinates ({filteredPoints.length})</h3>
                    {points.length > 0 && (
                        <span className="mono dim">
              Window: {points[0].timestamp} → {points[points.length - 1].timestamp}
            </span>
                    )}
                </div>

                <div className="table-wrap">
                    <table className="data-table">
                        <thead>
                        <tr>
                            <th>Timestamp</th>
                            <th>Driver #</th>
                            <th>X</th>
                            <th>Y</th>
                        </tr>
                        </thead>
                        <tbody>
                        {filteredPoints.length ? (
                            filteredPoints.slice(0, 250).map((pt, idx) => (
                                <tr key={`${pt.driverNumber}-${pt.timestamp}-${idx}`}>
                                    <td className="mono">{pt.timestamp}</td>
                                    <td className="mono">#{pt.driverNumber}</td>
                                    <td className="mono">{pt.x}</td>
                                    <td className="mono">{pt.y}</td>
                                </tr>
                            ))
                        ) : (
                            <tr>
                                <td colSpan={4} className="empty-cell">
                                    {loading ? 'Loading points...' : 'Execute a query to inspect telemetry coordinates.'}
                                </td>
                            </tr>
                        )}
                        </tbody>
                    </table>
                </div>
                {filteredPoints.length > 250 && (
                    <div className="table-footnote mono dim">
                        Showing first 250 of {filteredPoints.length} points in this slice.
                    </div>
                )}
            </section>
        </div>
    );
}
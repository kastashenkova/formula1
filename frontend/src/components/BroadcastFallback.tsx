import type { RaceResponse } from '../types/api';

interface BroadcastFallbackProps {
    race: RaceResponse | null;
    onBackToRaces: () => void;
    onOpenTelemetry: (race: RaceResponse) => void;
}

export function BroadcastFallback({
                                      race,
                                      onBackToRaces,
                                      onOpenTelemetry,
                                  }: BroadcastFallbackProps) {
    if (!race) {
        return (
            <section className="card fallback-empty">
                <div className="standby-pulse" />
                <h2>No Race Selected</h2>
                <p className="dim">
                    Choose a Grand Prix session from the list to open its broadcast view.
                </p>
                <button type="button" className="btn btn-primary" onClick={onBackToRaces}>
                    Go to Grand Prix List
                </button>
            </section>
        );
    }

    return (
        <section className="card broadcast-stage">
            <div className="broadcast-topbar">
                <div className="broadcast-title-group">
                    <h2>{race.raceName}</h2>
                    <span className="mono dim">Session #{race.sessionKey}</span>
                    <span className="mono dim">{race.raceDate}</span>
                </div>
                <div className="action-row">
                    <button
                        type="button"
                        className="btn btn-cyan btn-sm"
                        onClick={() => onOpenTelemetry(race)}
                    >
                        Open Telemetry
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={onBackToRaces}>
                        Change Race
                    </button>
                </div>
            </div>

            <div className="fallback-canvas">
                <div className="fallback-grid-overlay" />
                <div className="fallback-content">
                    <div className="standby-badge mono">BROADCAST PLACEHOLDER</div>
                    <h3>{race.raceName}</h3>
                    <p>
                        Race stream view is reserved for backend integration. Selected race ID:{' '}
                        <span className="mono">{race.raceId}</span>
                    </p>
                </div>
            </div>
        </section>
    );
}
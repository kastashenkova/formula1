import type { AttachedDriverCar, DriverResponse, RaceResponse } from '../types/api';

interface RaceBroadcastViewProps {
    races: RaceResponse[];
    selectedRaceId: string;
    onSelectRace: (raceId: string) => void;
    drivers: DriverResponse[];
    loadingRaces: boolean;
    loadingDrivers: boolean;
    attachedCars: Record<number, AttachedDriverCar>;
}

export function RaceBroadcastView({
                                      races,
                                      selectedRaceId,
                                      onSelectRace,
                                      drivers,
                                      loadingRaces,
                                      loadingDrivers,
                                      attachedCars,
                                  }: RaceBroadcastViewProps) {
    const selectedRace = races.find((r) => r.raceId === selectedRaceId) ?? null;

    return (
        <section className="card">
            <div className="viewer-header">
                <div>
                    <h2>Race View</h2>
                    <p className="dim">Select a Grand Prix from the list to start the broadcast</p>
                </div>

                <div className="race-selector">
                    <select
                        value={selectedRaceId}
                        onChange={(e) => onSelectRace(e.target.value)}
                        disabled={loadingRaces}
                    >
                        <option value="">
                            {loadingRaces ? 'Loading races list...' : '-- Select race --'}
                        </option>
                        {races.map((race) => (
                            <option key={race.raceId} value={race.raceId}>
                                {race.raceName} ({race.raceDate}) — #{race.sessionKey}
                            </option>
                        ))}
                    </select>
                </div>
            </div>

            {!selectedRace ? (
                <div className="fallback-canvas empty-stage">
                    <div className="fallback-grid-overlay" />
                    <div className="fallback-content">
                        <div className="standby-pulse" />
                        <h3>No race selected</h3>
                        <p>Select a Grand Prix from the dropdown list above to open the broadcast window</p>
                    </div>
                </div>
            ) : (
                <div className="stage-stack">
                    <div className="fallback-canvas">
                        <div className="fallback-grid-overlay" />
                        <div className="fallback-content">
                            <div className="standby-badge mono">BROADCAST PLACEHOLDER</div>
                            <h3>{selectedRace.raceName}</h3>
                            <p>
                                Broadcast screen is ready to connect to the backend stream. Session{' '}
                                <span className="mono">#{selectedRace.sessionKey}</span> ({selectedRace.raceDate})
                            </p>
                            <span className="mono dim race-id-tag">ID: {selectedRace.raceId}</span>
                        </div>
                    </div>

                    <div className="drivers-section">
                        <h3>Race Drivers ({drivers.length})</h3>
                        {loadingDrivers ? (
                            <p className="dim">Loading drivers lineup...</p>
                        ) : drivers.length ? (
                            <div className="drivers-grid">
                                {drivers.map((driver) => {
                                    const attached = attachedCars[driver.driverNumber];
                                    return (
                                        <div
                                            key={driver.id ?? driver.driverId ?? driver.driverNumber}
                                            className="driver-card"
                                        >
                                            {attached && (
                                                <img
                                                    src={attached.previewUrl}
                                                    alt={driver.fullName}
                                                    className="driver-car-thumb"
                                                />
                                            )}
                                            <div className="driver-card-body">
                                                <div className="driver-card-top">
                                                    <span className="driver-num mono">#{driver.driverNumber}</span>
                                                    <span className="driver-name">{driver.fullName}</span>
                                                </div>
                                                {attached?.team && (
                                                    <span className="team-tag mono">{attached.team}</span>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <p className="dim">No drivers available for this race yet</p>
                        )}
                    </div>
                </div>
            )}
        </section>
    );
}
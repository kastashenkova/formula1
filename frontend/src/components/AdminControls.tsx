import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../api/client';
import type {
    AttachedDriverCar,
    CarAnalysisResponse,
    DriverResponse,
    RaceResponse,
} from '../types/api';

interface AdminControlsProps {
    races: RaceResponse[];
    selectedRaceId: string;
    drivers: DriverResponse[];
    onRacesChanged: (createdRaceId?: string) => Promise<void>;
    onCarAttached: (driverNumber: number, data: AttachedDriverCar) => void;
}

export function AdminControls({
                                  races,
                                  selectedRaceId,
                                  drivers,
                                  onRacesChanged,
                                  onCarAttached,
                              }: AdminControlsProps) {
    const [raceName, setRaceName] = useState('');
    const [year, setYear] = useState(2024);
    const [sessionName, setSessionName] = useState('Race');
    const [creatingRace, setCreatingRace] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);

    const [selectedDriverNumber, setSelectedDriverNumber] = useState<string>('');
    const [carFile, setCarFile] = useState<File | null>(null);
    const [uploadingCar, setUploadingCar] = useState(false);
    const [lastAnalysis, setLastAnalysis] = useState<CarAnalysisResponse | null>(null);

    const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    const handleCreateRace = async (e: FormEvent) => {
        e.preventDefault();
        setCreatingRace(true);
        setFeedback(null);
        try {
            const created = await api.createRace({
                raceName: raceName.trim(),
                year: Number(year),
                sessionName: sessionName.trim() || undefined,
            });
            setRaceName('');
            await onRacesChanged(created.raceId);
            setFeedback({
                type: 'ok',
                text: `Race "${created.raceName}" created and added to the selection list.`,
            });
        } catch (err) {
            setFeedback({
                type: 'err',
                text: err instanceof ApiError ? err.message : 'Failed to create race',
            });
        } finally {
            setCreatingRace(false);
        }
    };

    const handleDeleteRace = async (race: RaceResponse) => {
        setDeletingId(race.raceId);
        setFeedback(null);
        try {
            await api.deleteRace(race.raceId);
            await onRacesChanged();
            setFeedback({ type: 'ok', text: `Race "${race.raceName}" deleted.` });
        } catch (err) {
            setFeedback({
                type: 'err',
                text: err instanceof ApiError ? err.message : 'Failed to delete race',
            });
        } finally {
            setDeletingId(null);
        }
    };

    const handleUploadCar = async (e: FormEvent) => {
        e.preventDefault();
        if (!carFile || !selectedDriverNumber) {
            return;
        }
        setUploadingCar(true);
        setFeedback(null);
        try {
            const analysis = await api.analyzeCarImage(carFile);
            const previewUrl = URL.createObjectURL(carFile);
            const driverNum = Number(selectedDriverNumber);

            onCarAttached(driverNum, {
                previewUrl,
                team: analysis.team,
                status: analysis.status,
            });

            setLastAnalysis(analysis);
            setCarFile(null);
            setFeedback({
                type: 'ok',
                text: `Car image attached to driver #${driverNum} (${analysis.team ?? analysis.status}).`,
            });
        } catch (err) {
            setFeedback({
                type: 'err',
                text: err instanceof ApiError ? err.message : 'Image upload error',
            });
        } finally {
            setUploadingCar(false);
        }
    };

    return (
        <section className="admin-wrapper">
            <div className="admin-banner">
                <span className="admin-tag">ADMIN PANEL</span>
                <h2>Races and Cars Management</h2>
            </div>

            {feedback && (
                <div className={`alert ${feedback.type === 'ok' ? 'alert-ok' : 'alert-err'}`}>
                    {feedback.text}
                </div>
            )}

            <div className="grid-2">
                <div className="card">
                    <h3>Create New Race</h3>
                    <form onSubmit={handleCreateRace} className="form-grid">
                        <label className="field">
                            <span>Grand Prix Name</span>
                            <input
                                required
                                value={raceName}
                                onChange={(e) => setRaceName(e.target.value)}
                                placeholder="Monaco"
                            />
                        </label>
                        <div className="grid-2-tight">
                            <label className="field">
                                <span>Year</span>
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
                        <button type="submit" className="btn btn-primary" disabled={creatingRace}>
                            {creatingRace ? 'Importing race data...' : 'Create Race'}
                        </button>
                    </form>

                    <div className="admin-races-list">
                        <h4>Available Races ({races.length})</h4>
                        {races.length === 0 ? (
                            <p className="dim">List is empty</p>
                        ) : (
                            <ul className="compact-list">
                                {races.map((race) => (
                                    <li key={race.raceId} className="compact-list-item">
                                        <div>
                                            <span className="strong">{race.raceName}</span>{' '}
                                            <span className="mono dim">({race.raceDate})</span>
                                        </div>
                                        <button
                                            type="button"
                                            className="btn btn-danger btn-sm"
                                            disabled={deletingId === race.raceId}
                                            onClick={() => handleDeleteRace(race)}
                                        >
                                            {deletingId === race.raceId ? '...' : 'Delete'}
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </div>

                <div className="card">
                    <h3>Attach Car Image to Driver</h3>
                    {!selectedRaceId ? (
                        <p className="dim">
                            First select a race from the list above to upload a car photo for its drivers
                        </p>
                    ) : (
                        <form onSubmit={handleUploadCar} className="form-grid">
                            <label className="field">
                                <span>Driver of selected race</span>
                                <select
                                    required
                                    value={selectedDriverNumber}
                                    onChange={(e) => setSelectedDriverNumber(e.target.value)}
                                >
                                    <option value="">-- Select driver --</option>
                                    {drivers.map((driver) => (
                                        <option
                                            key={driver.id ?? driver.driverId ?? driver.driverNumber}
                                            value={driver.driverNumber}
                                        >
                                            #{driver.driverNumber} — {driver.fullName}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <label className="upload-dropzone">
                                <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    onChange={(e) => setCarFile(e.target.files?.[0] ?? null)}
                                />
                                <span className="strong">
                  {carFile ? carFile.name : 'Choose car photo (JPEG, PNG, WebP up to 5 MB)'}
                </span>
                                <span className="mono dim">
                  {carFile ? `${(carFile.size / 1024).toFixed(1)} KB` : 'Click to select file'}
                </span>
                            </label>

                            <button
                                type="submit"
                                className="btn btn-cyan"
                                disabled={!carFile || !selectedDriverNumber || uploadingCar}
                            >
                                {uploadingCar ? 'Uploading and analyzing...' : 'Upload and Attach'}
                            </button>
                        </form>
                    )}

                    {lastAnalysis && (
                        <div className="vision-summary">
                            <div className="kv-row">
                                <span className="dim">Model status</span>
                                <span className="mono">{lastAnalysis.status}</span>
                            </div>
                            <div className="kv-row">
                                <span className="dim">Recognized team</span>
                                <span className="strong">{lastAnalysis.team ?? 'Not detected'}</span>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}
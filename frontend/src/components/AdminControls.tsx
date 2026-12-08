import { useEffect, useRef, useState, type FormEvent } from 'react';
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
    onSelectRace?: (raceId: string) => void;
    drivers: DriverResponse[];
    onRacesChanged: (createdRaceId?: string) => Promise<void>;
    onRaceImportCompleted?: (raceId: string) => Promise<void> | void;
    onCarAttached: (driverNumber: number, data: AttachedDriverCar) => void;
}

interface ExtendedCarAnalysis extends CarAnalysisResponse {
    carNumber?: number | null;
    driver?: string | null;
    confidence?: number | null;
    summary?: string | null;
}

interface ImportProgressState {
    driversLoaded: number;
    telemetryDrivers: number;
    samplePoints: number;
    stableCount: number;
}

const IMPORTING_RACES_STORAGE_KEY = 'f1_importing_race_ids';

function isValidCoordinate(x: number, y: number): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
        return false;
    }
    return !(Math.abs(x) < 1 && Math.abs(y) < 1);
}

function readImportingRaceIds(): string[] {
    try {
        const raw = window.localStorage.getItem(IMPORTING_RACES_STORAGE_KEY);
        if (!raw) {
            return [];
        }
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
        return [];
    }
}

function writeImportingRaceIds(ids: string[]): void {
    try {
        window.localStorage.setItem(IMPORTING_RACES_STORAGE_KEY, JSON.stringify([...new Set(ids)]));
    } catch {
        return;
    }
}

function formatRaceDateOnly(value?: string): string {
    if (!value) {
        return '';
    }
    const tIndex = value.indexOf('T');
    return tIndex > 0 ? value.substring(0, tIndex) : value.slice(0, 10);
}

function parseUtcLocalDateTime(value: string): number {
    if (!value) {
        return NaN;
    }
    const normalized = /[zZ]|[+-]\d{2}:\d{2}$/.test(value) ? value : `${value}Z`;
    return Date.parse(normalized);
}

function formatLocalDateTimeParam(epochMs: number): string {
    return new Date(epochMs).toISOString().replace('Z', '');
}

export function AdminControls({
                                  races,
                                  selectedRaceId,
                                  onSelectRace,
                                  drivers,
                                  onRacesChanged,
                                  onRaceImportCompleted,
                                  onCarAttached,
                              }: AdminControlsProps) {
    const currentYear = new Date().getFullYear();

    const [raceName, setRaceName] = useState('');
    const [year, setYear] = useState(Math.min(2024, currentYear));
    const [creatingRace, setCreatingRace] = useState(false);
    const [importingRaces, setImportingRaces] = useState<Record<string, ImportProgressState>>(() => {
        const initial: Record<string, ImportProgressState> = {};
        for (const id of readImportingRaceIds()) {
            initial[id] = { driversLoaded: 0, telemetryDrivers: 0, samplePoints: 0, stableCount: 0 };
        }
        return initial;
    });
    const [deletingId, setDeletingId] = useState<string | null>(null);

    const [selectedDriverNumber, setSelectedDriverNumber] = useState<string>('');
    const [carFile, setCarFile] = useState<File | null>(null);
    const [uploadingCar, setUploadingCar] = useState(false);
    const [lastAnalysis, setLastAnalysis] = useState<ExtendedCarAnalysis | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    const racesRef = useRef<RaceResponse[]>(races);
    racesRef.current = races;

    const importingRacesRef = useRef<Record<string, ImportProgressState>>(importingRaces);
    importingRacesRef.current = importingRaces;

    const onRaceImportCompletedRef = useRef(onRaceImportCompleted);
    onRaceImportCompletedRef.current = onRaceImportCompleted;

    const importingIds = Object.keys(importingRaces);
    const importingIdsKey = importingIds.join(',');

    useEffect(() => {
        setSelectedDriverNumber('');
    }, [selectedRaceId]);

    useEffect(() => {
        if (!importingIdsKey) {
            return;
        }

        let cancelled = false;

        const pollImportStatus = async () => {
            await onRacesChanged();
            if (cancelled) {
                return;
            }

            const latestRaces = racesRef.current;
            const currentImporting = importingRacesRef.current;
            const missingIds = Object.keys(currentImporting).filter(
                (raceId) => !latestRaces.some((r) => r.raceId === raceId)
            );

            if (missingIds.length > 0) {
                setImportingRaces((prev) => {
                    const next = { ...prev };
                    for (const id of missingIds) {
                        delete next[id];
                    }
                    writeImportingRaceIds(Object.keys(next));
                    return next;
                });
                setFeedback({
                    type: 'err',
                    text: 'Background race import failed and the race was automatically removed',
                });
            }

            const activeIds = Object.keys(importingRacesRef.current).filter(
                (id) => !missingIds.includes(id)
            );

            for (const raceId of activeIds) {
                const raceObj = racesRef.current.find((r) => r.raceId === raceId);
                if (!raceObj) {
                    continue;
                }

                try {
                    const driversPage = await api.getRaceDrivers(raceId, 0, 50);
                    const totalDrivers = driversPage.content.length;
                    const baseStartMs = parseUtcLocalDateTime(raceObj.raceDate);

                    let telemetryDrivers = 0;
                    let samplePoints = 0;

                    if (totalDrivers > 0 && Number.isFinite(baseStartMs)) {
                        const offsets = [5, 25, 50, 75];
                        const chunks = await Promise.all(
                            offsets.map((offsetMin) =>
                                api
                                    .getTelemetryPoints(
                                        raceId,
                                        formatLocalDateTimeParam(baseStartMs + offsetMin * 60 * 1000),
                                        60
                                    )
                                    .catch(() => [])
                            )
                        );

                        const driverSet = new Set<number>();
                        for (const chunk of chunks) {
                            for (const pt of chunk) {
                                if (!isValidCoordinate(pt.x, pt.y)) {
                                    continue;
                                }
                                samplePoints += 1;
                                driverSet.add(Number(pt.driverNumber));
                            }
                        }
                        telemetryDrivers = driverSet.size;
                    }

                    if (cancelled) {
                        return;
                    }

                    const previousState = importingRacesRef.current[raceId];
                    if (!previousState) {
                        continue;
                    }

                    const minExpectedDrivers = Math.max(1, totalDrivers - 2);
                    const hasAllDriversTelemetry =
                        totalDrivers > 0 && samplePoints > 0 && telemetryDrivers >= minExpectedDrivers;

                    const nextStable =
                        hasAllDriversTelemetry && previousState.samplePoints === samplePoints
                            ? previousState.stableCount + 1
                            : 0;

                    if (hasAllDriversTelemetry && nextStable >= 1) {
                        setImportingRaces((prev) => {
                            const updated = { ...prev };
                            delete updated[raceId];
                            writeImportingRaceIds(Object.keys(updated));
                            return updated;
                        });
                        setFeedback({
                            type: 'ok',
                            text: `Race "${raceObj.raceName}" import completed (${totalDrivers} drivers and all telemetry points loaded)`,
                        });
                        await onRaceImportCompletedRef.current?.(raceId);
                    } else {
                        setImportingRaces((prev) => {
                            if (!prev[raceId]) {
                                return prev;
                            }
                            return {
                                ...prev,
                                [raceId]: {
                                    driversLoaded: totalDrivers,
                                    telemetryDrivers,
                                    samplePoints,
                                    stableCount: nextStable,
                                },
                            };
                        });
                    }
                } catch {
                    continue;
                }
            }
        };

        const interval = window.setInterval(() => {
            void pollImportStatus();
        }, 3000);

        return () => {
            cancelled = true;
            window.clearInterval(interval);
        };
    }, [importingIdsKey, onRacesChanged]);

    const handleCreateRace = async (e: FormEvent) => {
        e.preventDefault();
        const trimmedName = raceName.trim();
        if (trimmedName.length < 3 || trimmedName.length > 100) {
            setFeedback({
                type: 'err',
                text: 'Grand Prix country name must be between 3 and 100 characters',
            });
            return;
        }

        const numericYear = Number(year);
        if (!Number.isFinite(numericYear) || numericYear < 2023 || numericYear > currentYear) {
            setFeedback({
                type: 'err',
                text: `Year must be between 2023 and ${currentYear}`,
            });
            return;
        }

        setCreatingRace(true);
        setFeedback(null);
        try {
            const created = await api.createRace({
                raceName: trimmedName,
                year: numericYear,
            });

            setRaceName('');
            await onRacesChanged(created.raceId);
            onSelectRace?.(created.raceId);

            if (created.alreadyExists) {
                setFeedback({
                    type: 'ok',
                    text: `Race "${created.raceName}" already exists and has been selected`,
                });
            } else {
                const updatedIds = [...readImportingRaceIds(), created.raceId];
                writeImportingRaceIds(updatedIds);
                setImportingRaces((prev) => ({
                    ...prev,
                    [created.raceId]: {
                        driversLoaded: 0,
                        telemetryDrivers: 0,
                        samplePoints: 0,
                        stableCount: 0,
                    },
                }));
            }
        } catch (err) {
            setFeedback({
                type: 'err',
                text: err instanceof ApiError ? err.message : 'Failed to create race.',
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
            if (importingRaces[race.raceId]) {
                setImportingRaces((prev) => {
                    const updated = { ...prev };
                    delete updated[race.raceId];
                    writeImportingRaceIds(Object.keys(updated));
                    return updated;
                });
            }
            if (selectedRaceId === race.raceId) {
                onSelectRace?.('');
            }
            await onRacesChanged();
            setFeedback({ type: 'ok', text: `Race "${race.raceName}" deleted.` });
        } catch (err) {
            setFeedback({
                type: 'err',
                text: err instanceof ApiError ? err.message : 'Failed to delete race.',
            });
        } finally {
            setDeletingId(null);
        }
    };

    const handleUploadCar = async (e: FormEvent) => {
        e.preventDefault();
        if (!carFile || !selectedDriverNumber || !selectedRaceId) {
            return;
        }
        setUploadingCar(true);
        setFeedback(null);
        try {
            const driverNum = Number(selectedDriverNumber);
            const analysis = (await api.analyzeCarImage(
                carFile,
                selectedRaceId,
                driverNum
            )) as ExtendedCarAnalysis & { imageUrl?: string | null };

            const displayUrl = analysis.imageUrl ?? URL.createObjectURL(carFile);

            onCarAttached(driverNum, {
                previewUrl: displayUrl,
                team: analysis.team,
                status: analysis.status,
                carNumber: analysis.carNumber,
                confidence: analysis.confidence,
                summary: analysis.summary,
                liveryColors: analysis.liveryColors,
            });

            setLastAnalysis(analysis);
            setCarFile(null);
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
            setFeedback({
                type: 'ok',
                text: `Car image saved in database and attached to driver #${driverNum}`,
            });
        } catch (err) {
            setFeedback({
                type: 'err',
                text: err instanceof ApiError ? err.message : 'Failed to upload car image',
            });
        } finally {
            setUploadingCar(false);
        }
    };

    const activeImportEntries = importingIds
        .map((id) => ({
            raceId: id,
            race: races.find((r) => r.raceId === id),
            progress: importingRaces[id],
        }))
        .filter((item) => item.race);

    return (
        <section className="admin-wrapper">
            {activeImportEntries.map(({ raceId, race, progress }) => (
                <div key={raceId} className="alert alert-ok">
                    Race "{race?.raceName}" is still loading drivers and telemetry points
                    {progress && progress.driversLoaded > 0
                        ? ` (${progress.telemetryDrivers}/${progress.driversLoaded} drivers ready)`
                        : '...'}
                </div>
            ))}

            {feedback && (
                <div className={`alert ${feedback.type === 'ok' ? 'alert-ok' : 'alert-err'}`}>
                    {feedback.text}
                </div>
            )}

            <div className="grid-2">
                <div className="card">
                    <h3>Import race from OpenF1</h3>
                    <form onSubmit={handleCreateRace} className="form-grid">
                        <div className="grid-2-tight">
                            <label className="field">
                                <span>Country / Grand Prix</span>
                                <input
                                    required
                                    minLength={3}
                                    maxLength={100}
                                    value={raceName}
                                    onChange={(e) => setRaceName(e.target.value)}
                                    placeholder="Monaco"
                                />
                            </label>
                            <label className="field">
                                <span>Year</span>
                                <input
                                    type="number"
                                    min={2023}
                                    max={currentYear}
                                    required
                                    value={year}
                                    onChange={(e) => {
                                        const val = Number(e.target.value);
                                        setYear(val > currentYear ? currentYear : val);
                                    }}
                                />
                            </label>
                        </div>
                        <button type="submit" className="btn btn-primary" disabled={creatingRace}>
                            {creatingRace ? 'Starting race import...' : 'Import'}
                        </button>
                    </form>

                    <div className="admin-races-list">
                        <h4>Available races ({races.length})</h4>
                        {races.length === 0 ? (
                            <p className="dim">List is empty</p>
                        ) : (
                            <ul className="compact-list">
                                {races.map((race, idx) => {
                                    const importInfo = importingRaces[race.raceId];
                                    return (
                                        <li key={race.raceId || idx} className="compact-list-item">
                                            <div>
                                                <span className="strong">{race.raceName}</span>{' '}
                                                <span className="mono dim">
                                                    ({formatRaceDateOnly(race.raceDate)})
                                                </span>
                                                {importInfo && (
                                                    <span className="pill pill-wait">
                                                        {importInfo.driversLoaded > 0
                                                            ? ` Race still loading (${importInfo.telemetryDrivers}/${importInfo.driversLoaded} drivers)...`
                                                            : ' Race still loading...'}
                                                    </span>
                                                )}
                                            </div>
                                            <button
                                                type="button"
                                                className="btn btn-danger btn-sm"
                                                disabled={deletingId === race.raceId || !race.raceId}
                                                onClick={() => handleDeleteRace(race)}
                                            >
                                                {deletingId === race.raceId ? '...' : 'Delete'}
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>
                </div>

                <div className="card">
                    <h3>Attach car image to driver</h3>
                    <form onSubmit={handleUploadCar} className="form-grid">
                        {onSelectRace && (
                            <label className="field">
                                <span>Race</span>
                                <select
                                    value={selectedRaceId}
                                    onChange={(e) => onSelectRace(e.target.value)}
                                >
                                    <option value="">-- Select race --</option>
                                    {races.map((race) => (
                                        <option key={race.raceId} value={race.raceId}>
                                            {race.raceName} ({formatRaceDateOnly(race.raceDate)})
                                            {importingRaces[race.raceId] ? ' — Loading...' : ''}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        )}

                        {!selectedRaceId ? (
                            <p className="dim">
                                Select a race to load its drivers and attach a car photo
                            </p>
                        ) : importingRaces[selectedRaceId] ? (
                            <p className="dim">
                                Race is still loading drivers and telemetry points...
                            </p>
                        ) : drivers.length === 0 ? (
                            <p className="dim">
                                No drivers available for the selected race yet
                            </p>
                        ) : (
                            <>
                                <label className="field">
                                    <span>Driver</span>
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
                                        ref={fileInputRef}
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
                                    {uploadingCar ? 'Analyzing...' : 'Upload'}
                                </button>
                            </>
                        )}
                    </form>

                    {lastAnalysis && (
                        <div className="vision-summary">
                            <div className="kv-row">
                                <span className="dim">Model status</span>
                                <span className="mono">
                                    {lastAnalysis.status === 'FALLBACK' ? 'Not detected' : lastAnalysis.status}
                                </span>
                            </div>
                            <div className="kv-row">
                                <span className="dim">Team</span>
                                <span className="strong">{lastAnalysis.team ?? 'Not detected'}</span>
                            </div>
                            {lastAnalysis.carNumber != null && (
                                <div className="kv-row">
                                    <span className="dim">Detected car number</span>
                                    <span className="mono">#{lastAnalysis.carNumber}</span>
                                </div>
                            )}
                            {typeof lastAnalysis.confidence === 'number' && (
                                <div className="kv-row">
                                    <span className="dim">Confidence</span>
                                    <span className="mono">{Math.round(lastAnalysis.confidence * 100)}%</span>
                                </div>
                            )}
                            {lastAnalysis.summary && (
                                <div className="kv-row">
                                    <span className="dim">Summary</span>
                                    <span style={{ fontSize: '0.8rem', lineHeight: 1.4, textAlign: 'right', maxWidth: '70%' }}>
                                        {lastAnalysis.summary}
                                    </span>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}

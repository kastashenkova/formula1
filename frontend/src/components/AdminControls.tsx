import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { api, ApiError } from '../api/client';
import type {
    AttachedDriverCar,
    CarAnalysisResponse,
    DriverResponse,
    RaceImportStatus,
    RaceResponse,
} from '../types/api';

interface AdminControlsProps {
    races: RaceResponse[];
    selectedRaceId: string;
    onSelectRace?: (raceId: string) => void;
    drivers: DriverResponse[];
    onRacesChanged: (createdRaceId?: string, silent?: boolean) => Promise<void>;
    onRaceImportCompleted?: (raceId: string) => Promise<void> | void;
    onCarAttached: (driverNumber: number, data: AttachedDriverCar) => void;
}

interface ExtendedCarAnalysis extends CarAnalysisResponse {
    carNumber?: number | null;
    driver?: string | null;
    confidence?: number | null;
    summary?: string | null;
}

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_CAR_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

function formatRaceDateOnly(value?: string): string {
    if (!value) {
        return '';
    }
    const tIndex = value.indexOf('T');
    return tIndex > 0 ? value.substring(0, tIndex) : value.slice(0, 10);
}

function normalizeStatus(race: RaceResponse): RaceImportStatus {
    const status = String(race.importStatus ?? 'PENDING').toUpperCase();
    if (status === 'COMPLETED' || status === 'PARTIAL') {
        return status;
    }
    return 'PENDING';
}

function isRacePending(race: RaceResponse): boolean {
    return normalizeStatus(race) === 'PENDING';
}

function isRaceCompleted(race: RaceResponse): boolean {
    return normalizeStatus(race) === 'COMPLETED';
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
    const [deletingId, setDeletingId] = useState<string | null>(null);

    const [selectedDriverNumber, setSelectedDriverNumber] = useState<string>('');
    const [carFile, setCarFile] = useState<File | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [uploadingCar, setUploadingCar] = useState(false);
    const [lastAnalysis, setLastAnalysis] = useState<ExtendedCarAnalysis | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    const prevStatusesRef = useRef<Record<string, { status: RaceImportStatus; raceName: string }>>({});
    const onRaceImportCompletedRef = useRef(onRaceImportCompleted);
    onRaceImportCompletedRef.current = onRaceImportCompleted;
    const onSelectRaceRef = useRef(onSelectRace);
    onSelectRaceRef.current = onSelectRace;

    const pendingRaces = races.filter(isRacePending);
    const hasPendingRaces = pendingRaces.length > 0;

    useEffect(() => {
        setSelectedDriverNumber('');
    }, [selectedRaceId]);

    useEffect(() => {
        const prevMap = prevStatusesRef.current;

        for (const race of races) {
            const currentStatus = normalizeStatus(race);
            const prevInfo = prevMap[race.raceId];

            if (prevInfo && prevInfo.status === 'PENDING' && currentStatus === 'COMPLETED') {
                setFeedback({
                    type: 'ok',
                    text: `Race "${race.raceName}" import completed`,
                });
                onSelectRaceRef.current?.(race.raceId);
                void onRaceImportCompletedRef.current?.(race.raceId);
            } else if (prevInfo && prevInfo.status === 'PENDING' && currentStatus === 'PARTIAL') {
                setFeedback({
                    type: 'err',
                    text: `Race "${race.raceName}" import finished with PARTIAL data`,
                });
            }
        }

        const nextMap: Record<string, { status: RaceImportStatus; raceName: string }> = {};
        for (const race of races) {
            nextMap[race.raceId] = {
                status: normalizeStatus(race),
                raceName: race.raceName,
            };
        }
        prevStatusesRef.current = nextMap;
    }, [races]);

    useEffect(() => {
        if (!hasPendingRaces) {
            return;
        }

        const interval = window.setInterval(() => {
            void onRacesChanged(undefined, true);
        }, 3000);

        return () => window.clearInterval(interval);
    }, [hasPendingRaces, onRacesChanged]);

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

            if (!created.alreadyExists && created.raceId) {
                prevStatusesRef.current[created.raceId] = {
                    status: 'PENDING',
                    raceName: created.raceName,
                };
            }

            await onRacesChanged(created.raceId, true);

            if (created.alreadyExists) {
                onSelectRace?.(created.raceId);
                setFeedback({
                    type: 'ok',
                    text: `Race "${created.raceName}" already exists and has been selected`,
                });
            }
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
        if (isRacePending(race)) {
            setFeedback({
                type: 'err',
                text: `Race "${race.raceName}" cannot be deleted while import is PENDING`,
            });
            return;
        }

        setDeletingId(race.raceId);
        setFeedback(null);
        try {
            await api.deleteRace(race.raceId);
            if (selectedRaceId === race.raceId) {
                onSelectRace?.('');
            }
            await onRacesChanged(undefined, true);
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

    const handleFileSelected = (file: File | null) => {
        if (!file) {
            setCarFile(null);
            return;
        }
        if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
            setFeedback({
                type: 'err',
                text: 'Unsupported file format. Please choose JPEG, PNG, or WebP',
            });
            return;
        }
        if (file.size > MAX_CAR_IMAGE_SIZE_BYTES) {
            setFeedback({
                type: 'err',
                text: 'File size exceeds 5 MB limit',
            });
            return;
        }
        setFeedback(null);
        setCarFile(file);
    };

    const handleDragEnter = (e: DragEvent<HTMLLabelElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(true);
    };

    const handleDragOver = (e: DragEvent<HTMLLabelElement>) => {
        e.preventDefault();
        e.stopPropagation();
        if (!isDragging) {
            setIsDragging(true);
        }
    };

    const handleDragLeave = (e: DragEvent<HTMLLabelElement>) => {
        e.preventDefault();
        e.stopPropagation();
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setIsDragging(false);
        }
    };

    const handleDrop = (e: DragEvent<HTMLLabelElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);

        const droppedFile = e.dataTransfer.files?.[0] ?? null;
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
        handleFileSelected(droppedFile);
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

    const selectedRaceObj = races.find((r) => r.raceId === selectedRaceId) ?? null;

    return (
        <section className="admin-wrapper">
            {pendingRaces.map((race) => (
                <div key={race.raceId} className="alert alert-ok">
                    Race "{race.raceName}" is currently importing...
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
                                    const status = normalizeStatus(race);
                                    const pending = status === 'PENDING';
                                    return (
                                        <li key={race.raceId || idx} className="compact-list-item">
                                            <div style={{ minWidth: 0 }}>
                                                <span className="strong">{race.raceName}</span>{' '}
                                                <span className="mono dim">
                                                    ({formatRaceDateOnly(race.raceDate)})
                                                </span>
                                                {status !== 'COMPLETED' && (
                                                    <span className="pill pill-wait">{status}</span>
                                                )}
                                            </div>
                                            <button
                                                type="button"
                                                className="btn btn-danger btn-sm"
                                                style={{ flexShrink: 0 }}
                                                disabled={pending || deletingId === race.raceId || !race.raceId}
                                                title={
                                                    pending
                                                        ? 'Race cannot be deleted while import is PENDING'
                                                        : 'Delete race'
                                                }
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
                                    style={{ width: '100%', maxWidth: '100%' }}
                                >
                                    <option value="">-- Select race --</option>
                                    {races.map((race) => {
                                        const completed = isRaceCompleted(race);
                                        return (
                                            <option key={race.raceId} value={race.raceId} disabled={!completed}>
                                                {race.raceName} ({formatRaceDateOnly(race.raceDate)})
                                            </option>
                                        );
                                    })}
                                </select>
                            </label>
                        )}

                        {!selectedRaceId ? (
                            <p className="dim">
                                Select a race to load its drivers and attach a car photo
                            </p>
                        ) : selectedRaceObj && !isRaceCompleted(selectedRaceObj) ? (
                            <p className="dim">
                                {isRacePending(selectedRaceObj)
                                    ? 'Race is still importing...'
                                    : 'Race import is partial, car attachment is available only for completed races'}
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
                                        style={{ width: '100%', maxWidth: '100%' }}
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

                                <label
                                    className={`upload-dropzone${isDragging ? ' dragging' : ''}`}
                                    onDragEnter={handleDragEnter}
                                    onDragOver={handleDragOver}
                                    onDragLeave={handleDragLeave}
                                    onDrop={handleDrop}
                                    style={
                                        isDragging
                                            ? {
                                                borderColor: '#38bdf8',
                                                backgroundColor: 'rgba(56, 189, 248, 0.08)',
                                            }
                                            : undefined
                                    }
                                >
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp"
                                        onChange={(e) => handleFileSelected(e.target.files?.[0] ?? null)}
                                    />
                                    <span className="strong" style={{ wordBreak: 'break-word' }}>
                                        {isDragging
                                            ? 'Drop car photo here'
                                            : carFile
                                                ? carFile.name
                                                : 'Drag and drop or choose car photo (JPEG, PNG, WebP up to 5 MB)'}
                                    </span>
                                    <span className="mono dim">
                                        {carFile
                                            ? `${(carFile.size / 1024).toFixed(1)} KB`
                                            : 'Drop image here or click to select file'}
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

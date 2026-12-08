import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '../api/client';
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

interface TelemetryPoint {
    driverNumber: number;
    x: number;
    y: number;
    timestamp: string;
    timeMs: number;
}

type ExtendedDriver = DriverResponse & {
    teamName?: string | null;
    nameAcronym?: string | null;
    broadcastName?: string | null;
    countryCode?: string | null;
};

type ExtendedAttachedCar = AttachedDriverCar & {
    carNumber?: number | null;
    driver?: string | null;
    confidence?: number | null;
    summary?: string | null;
    liveryColors?: string[] | null;
};

interface DriverLivePosition {
    driverNumber: number;
    x: number;
    y: number;
    timestamp: string;
    inactive: boolean;
}

interface StartFinishWorld {
    x: number;
    y: number;
    tx: number;
    ty: number;
}

interface DriverStandingRow {
    position: number;
    driverNumber: number;
    fullName: string;
    teamName: string | null;
    lapsCompleted: number;
    finishTimeMs: number;
    totalDistance: number;
    dnf: boolean;
    gapLabel: string;
}

const DRIVER_COLORS = [
    '#38bdf8', '#f97316', '#a855f7', '#22c55e', '#eab308',
    '#ec4899', '#14b8a6', '#f43f5e', '#8b5cf6', '#84cc16',
    '#06b6d4', '#fb7185', '#3b82f6', '#f59e0b', '#10b981',
    '#e879f9', '#60a5fa', '#fb923c', '#2dd4bf', '#facc15',
];

const CHUNK_SECONDS = 60;
const INITIAL_BUFFER_MINUTES = 10;
const OUTLINE_SAMPLE_MINUTES = [15, 16, 17];
const LOOKAHEAD_MINUTES = 6;
const PARALLEL_BATCH_SIZE = 3;
const MAX_RACE_MINUTES = 180;
const EMPTY_CHUNKS_TO_FINISH = 5;
const MAX_INTERPOLATION_GAP_MS = 6000;
const MAX_SPEED_UNITS_PER_SEC = 1800;
const IMPORTING_RACES_STORAGE_KEY = 'f1_importing_race_ids';

function readImportingRaceIds(): Set<string> {
    try {
        const raw = window.localStorage.getItem(IMPORTING_RACES_STORAGE_KEY);
        if (!raw) {
            return new Set();
        }
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
    } catch {
        return new Set();
    }
}

function removeImportingRaceId(raceId: string): void {
    try {
        const current = readImportingRaceIds();
        if (current.delete(raceId)) {
            window.localStorage.setItem(IMPORTING_RACES_STORAGE_KEY, JSON.stringify([...current]));
        }
    } catch {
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

function formatUtcClock(epochMs: number): string {
    if (!Number.isFinite(epochMs)) {
        return '--:--:--';
    }
    return new Date(epochMs).toISOString().substring(11, 19) + ' UTC';
}

function formatDuration(ms: number): string {
    const safeMs = Math.max(0, Math.floor(ms));
    const totalSeconds = Math.floor(safeMs / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

function getDriverColor(driverNumber: number): string {
    return DRIVER_COLORS[Math.abs(driverNumber) % DRIVER_COLORS.length];
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
    const t2 = t * t;
    const t3 = t2 * t;
    return (
        0.5 *
        (2 * p1 +
            (-p0 + p2) * t +
            (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
            (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
    );
}

function sanitizeDriverTrack(rawPoints: TelemetryPoint[]): TelemetryPoint[] {
    if (rawPoints.length === 0) {
        return [];
    }
    const sorted = [...rawPoints].sort((a, b) => a.timeMs - b.timeMs);
    const cleaned: TelemetryPoint[] = [];

    for (const pt of sorted) {
        if (pt.x === 0 && pt.y === 0) {
            continue;
        }
        if (cleaned.length === 0) {
            cleaned.push(pt);
            continue;
        }
        const prev = cleaned[cleaned.length - 1];
        const dtSec = (pt.timeMs - prev.timeMs) / 1000;
        if (dtSec <= 0) {
            continue;
        }
        const dist = Math.hypot(pt.x - prev.x, pt.y - prev.y);
        if (dtSec < 15 && dist / dtSec > MAX_SPEED_UNITS_PER_SEC) {
            continue;
        }
        cleaned.push(pt);
    }

    return cleaned;
}

function getLongestContiguousSegment(points: TelemetryPoint[]): TelemetryPoint[] {
    if (points.length === 0) {
        return [];
    }
    let bestStart = 0;
    let bestLen = 1;
    let currStart = 0;

    for (let i = 1; i < points.length; i++) {
        if (points[i].timeMs - points[i - 1].timeMs > MAX_INTERPOLATION_GAP_MS) {
            const len = i - currStart;
            if (len > bestLen) {
                bestLen = len;
                bestStart = currStart;
            }
            currStart = i;
        }
    }

    const tailLen = points.length - currStart;
    if (tailLen > bestLen) {
        bestLen = tailLen;
        bestStart = currStart;
    }

    return points.slice(bestStart, bestStart + bestLen);
}

function extractBestOutlineFromBuckets(buckets: Record<number, TelemetryPoint[]>): TelemetryPoint[] {
    let bestSegment: TelemetryPoint[] = [];
    for (const rawList of Object.values(buckets)) {
        const cleaned = sanitizeDriverTrack(rawList);
        const segment = getLongestContiguousSegment(cleaned);
        if (segment.length > bestSegment.length) {
            bestSegment = segment;
        }
    }
    return bestSegment;
}

function buildClosedTrackPath(
    points: TelemetryPoint[],
    toPixel: (x: number, y: number) => { px: number; py: number }
): string {
    const segment = getLongestContiguousSegment(points);
    if (segment.length < 10) {
        return '';
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of segment) {
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
    }
    const diag = Math.hypot(maxX - minX, maxY - minY) || 1;

    const startTime = segment[0].timeMs;
    let startIdx = 0;
    while (startIdx < segment.length - 10 && segment[startIdx].timeMs - startTime < 8000) {
        startIdx++;
    }

    const anchor = segment[startIdx];
    let bestEndIdx = -1;
    let bestDist = Infinity;

    for (let i = startIdx + 10; i < segment.length; i++) {
        const elapsed = segment[i].timeMs - anchor.timeMs;
        if (elapsed < 50_000) {
            continue;
        }
        if (elapsed > 165_000) {
            break;
        }
        const d = Math.hypot(segment[i].x - anchor.x, segment[i].y - anchor.y);
        if (d < bestDist) {
            bestDist = d;
            bestEndIdx = i;
        }
    }

    const isClosedLoop = bestEndIdx !== -1 && bestDist < diag * 0.14;
    const slice = isClosedLoop
        ? segment.slice(startIdx, bestEndIdx + 1)
        : segment.slice(startIdx, Math.min(segment.length, startIdx + 900));

    const step = Math.max(1, Math.floor(slice.length / 450));
    const commands: string[] = [];

    for (let i = 0; i < slice.length; i += step) {
        const { px, py } = toPixel(slice[i].x, slice[i].y);
        commands.push(`${commands.length === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`);
    }

    if (isClosedLoop && commands.length > 2) {
        commands.push('Z');
    }

    return commands.join(' ');
}

function buildSegmentedTrajectoryPath(
    points: TelemetryPoint[],
    toPixel: (x: number, y: number) => { px: number; py: number }
): string {
    if (points.length < 2) {
        return '';
    }

    const step = Math.max(1, Math.floor(points.length / 600));
    const commands: string[] = [];
    let prevPoint: TelemetryPoint | null = null;

    for (let i = 0; i < points.length; i += step) {
        const pt = points[i];
        const isDiscontinuous =
            prevPoint === null || pt.timeMs - prevPoint.timeMs > MAX_INTERPOLATION_GAP_MS;
        const { px, py } = toPixel(pt.x, pt.y);
        commands.push(`${isDiscontinuous ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`);
        prevPoint = pt;
    }

    return commands.join(' ');
}

async function probeRaceReadiness(race: RaceResponse): Promise<{
    hasDrivers: boolean;
    allDriversHaveTelemetry: boolean;
    samplePoints: number;
}> {
    const driversPage = await api.getRaceDrivers(race.raceId, 0, 50);
    const totalDrivers = driversPage.content.length;
    if (totalDrivers === 0) {
        return { hasDrivers: false, allDriversHaveTelemetry: false, samplePoints: 0 };
    }

    const baseStartMs = parseUtcLocalDateTime(race.raceDate);
    if (!Number.isFinite(baseStartMs)) {
        return { hasDrivers: true, allDriversHaveTelemetry: false, samplePoints: 0 };
    }

    const sampleOffsetsMin = [5, 35, 65];
    const chunks = await Promise.all(
        sampleOffsetsMin.map((offsetMin) =>
            api
                .getTelemetryPoints(
                    race.raceId,
                    formatLocalDateTimeParam(baseStartMs + offsetMin * 60 * 1000),
                    60
                )
                .catch(() => [])
        )
    );

    const driverSet = new Set<number>();
    let samplePoints = 0;
    for (const chunk of chunks) {
        samplePoints += chunk.length;
        for (const pt of chunk) {
            driverSet.add(Number(pt.driverNumber));
        }
    }

    const minExpectedDrivers = Math.max(1, totalDrivers - 2);
    const allDriversHaveTelemetry = samplePoints > 0 && driverSet.size >= minExpectedDrivers;
    return { hasDrivers: true, allDriversHaveTelemetry, samplePoints };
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
    const [readyRaceIds, setReadyRaceIds] = useState<Record<string, boolean>>({});
    const readyRaceIdsRef = useRef<Record<string, boolean>>({});
    readyRaceIdsRef.current = readyRaceIds;

    const verifyingRef = useRef(false);
    const sampleHistoryRef = useRef<Record<string, { samplePoints: number; stableCount: number }>>({});

    useEffect(() => {
        if (races.length === 0) {
            setReadyRaceIds((prev) => (Object.keys(prev).length === 0 ? prev : {}));
            return;
        }

        let cancelled = false;
        let intervalId: number | null = null;

        const verifyRaces = async () => {
            if (verifyingRef.current) {
                return;
            }
            verifyingRef.current = true;

            try {
                const importingSet = readImportingRaceIds();
                const currentReady = readyRaceIdsRef.current;
                const updates: Record<string, boolean> = {};
                let stillPending = false;

                await Promise.all(
                    races.map(async (race) => {
                        if (currentReady[race.raceId] && !importingSet.has(race.raceId)) {
                            updates[race.raceId] = true;
                            return;
                        }

                        try {
                            const probe = await probeRaceReadiness(race);
                            if (!probe.hasDrivers || !probe.allDriversHaveTelemetry) {
                                updates[race.raceId] = false;
                                stillPending = true;
                                return;
                            }

                            if (importingSet.has(race.raceId)) {
                                const prev = sampleHistoryRef.current[race.raceId];
                                if (prev && prev.samplePoints === probe.samplePoints) {
                                    const nextStable = prev.stableCount + 1;
                                    sampleHistoryRef.current[race.raceId] = {
                                        samplePoints: probe.samplePoints,
                                        stableCount: nextStable,
                                    };
                                    if (nextStable >= 1) {
                                        removeImportingRaceId(race.raceId);
                                        updates[race.raceId] = true;
                                    } else {
                                        updates[race.raceId] = false;
                                        stillPending = true;
                                    }
                                } else {
                                    sampleHistoryRef.current[race.raceId] = {
                                        samplePoints: probe.samplePoints,
                                        stableCount: 0,
                                    };
                                    updates[race.raceId] = false;
                                    stillPending = true;
                                }
                            } else {
                                updates[race.raceId] = true;
                            }
                        } catch {
                            updates[race.raceId] = false;
                            stillPending = true;
                        }
                    })
                );

                if (cancelled) {
                    return;
                }

                setReadyRaceIds((prev) => {
                    let changed = false;
                    for (const [id, isReady] of Object.entries(updates)) {
                        if (prev[id] !== isReady) {
                            changed = true;
                            break;
                        }
                    }
                    return changed ? { ...prev, ...updates } : prev;
                });

                if (!stillPending && intervalId !== null) {
                    window.clearInterval(intervalId);
                    intervalId = null;
                }
            } finally {
                verifyingRef.current = false;
            }
        };

        void verifyRaces();
        intervalId = window.setInterval(() => {
            void verifyRaces();
        }, 5000);

        return () => {
            cancelled = true;
            if (intervalId !== null) {
                window.clearInterval(intervalId);
            }
        };
    }, [races]);

    const visibleRaces = useMemo(() => {
        const importingSet = readImportingRaceIds();
        return races.filter(
            (race) => readyRaceIds[race.raceId] && !importingSet.has(race.raceId)
        );
    }, [races, readyRaceIds]);

    const selectedRace = visibleRaces.find((r) => r.raceId === selectedRaceId) ?? null;
    const readySelectedRaceId = selectedRace?.raceId ?? '';

    const [loadState, setLoadState] = useState<'idle' | 'loading' | 'ready' | 'empty' | 'error'>('idle');
    const [loadProgressText, setLoadProgressText] = useState('');
    const [loadPercent, setLoadPercent] = useState(0);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [isStreamComplete, setIsStreamComplete] = useState(false);
    const [bufferedMinutes, setBufferedMinutes] = useState(0);

    const [pointsByDriver, setPointsByDriver] = useState<Record<number, TelemetryPoint[]>>({});
    const [outlinePoints, setOutlinePoints] = useState<TelemetryPoint[]>([]);
    const [raceTimeRange, setRaceTimeRange] = useState<{ startMs: number; endMs: number } | null>(null);

    const [isPlaying, setIsPlaying] = useState(false);
    const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
    const [playbackMs, setPlaybackMs] = useState<number>(0);
    const [isScrubbing, setIsScrubbing] = useState(false);

    const [selectedModalDriverNumber, setSelectedModalDriverNumber] = useState<number | null>(null);
    const [showStandingsModal, setShowStandingsModal] = useState(false);
    const [stageSize, setStageSize] = useState<{ width: number; height: number }>({ width: 960, height: 540 });

    const stageRef = useRef<HTMLDivElement | null>(null);
    const streamControllerRef = useRef<{ raceId: string; cancelled: boolean }>({ raceId: '', cancelled: true });
    const playbackMsRef = useRef<number>(0);
    playbackMsRef.current = playbackMs;
    const wasPlayingBeforeScrubRef = useRef(false);

    useEffect(() => {
        const element = stageRef.current;
        if (!element) {
            return;
        }
        const updateSize = () => {
            const rect = element.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
                setStageSize({ width: rect.width, height: rect.height });
            }
        };
        updateSize();
        const observer = new ResizeObserver(updateSize);
        observer.observe(element);
        return () => observer.disconnect();
    }, [loadState, readySelectedRaceId]);

    const raceDateStartMs = useMemo(() => {
        if (!selectedRace?.raceDate) {
            return null;
        }
        const parsed = parseUtcLocalDateTime(selectedRace.raceDate);
        return Number.isFinite(parsed) ? parsed : null;
    }, [selectedRace?.raceDate]);

    const startRaceTelemetryStream = useCallback(async (raceId: string, baseStartMs: number) => {
        streamControllerRef.current.cancelled = true;
        const controller = { raceId, cancelled: false };
        streamControllerRef.current = controller;

        setLoadState('loading');
        setLoadError(null);
        setLoadPercent(0);
        setLoadProgressText('Buffering initial race telemetry...');
        setIsStreamComplete(false);
        setBufferedMinutes(0);
        setIsPlaying(false);
        setPointsByDriver({});
        setOutlinePoints([]);
        setRaceTimeRange(null);
        setSelectedModalDriverNumber(null);
        setShowStandingsModal(false);

        const rawBucketByDriver: Record<number, TelemetryPoint[]> = {};
        const sanitizedByDriver: Record<number, TelemetryPoint[]> = {};
        const fetchedMinutes = new Set<number>();
        const emptyMinutes = new Set<number>();

        let foundAnyData = false;
        let nonEmptyChunksCount = 0;
        let detectedEndMinute = MAX_RACE_MINUTES;
        let globalMinMs = Infinity;
        let globalMaxMs = -Infinity;
        let playbackStarted = false;
        let hasLockedOutline = false;

        try {
            const [driversPage, ...outlineChunks] = await Promise.all([
                api.getRaceDrivers(raceId, 0, 50),
                ...OUTLINE_SAMPLE_MINUTES.map((offsetMin) =>
                    api
                        .getTelemetryPoints(
                            raceId,
                            formatLocalDateTimeParam(baseStartMs + offsetMin * CHUNK_SECONDS * 1000),
                            CHUNK_SECONDS
                        )
                        .catch(() => [])
                ),
            ]);

            if (controller.cancelled) {
                return;
            }

            const expectedDriverCount = driversPage.content.length;
            if (expectedDriverCount === 0) {
                setLoadState('empty');
                setLoadPercent(100);
                return;
            }

            const outlineBuckets: Record<number, TelemetryPoint[]> = {};
            for (const rawChunk of outlineChunks) {
                for (const item of rawChunk) {
                    const timeMs = parseUtcLocalDateTime(item.timestamp);
                    if (!Number.isFinite(timeMs) || !Number.isFinite(item.x) || !Number.isFinite(item.y)) {
                        continue;
                    }
                    if (!outlineBuckets[item.driverNumber]) {
                        outlineBuckets[item.driverNumber] = [];
                    }
                    outlineBuckets[item.driverNumber].push({
                        driverNumber: item.driverNumber,
                        x: item.x,
                        y: item.y,
                        timestamp: item.timestamp,
                        timeMs,
                    });
                }
            }

            const initialOutline = extractBestOutlineFromBuckets(outlineBuckets);
            if (initialOutline.length >= 120) {
                hasLockedOutline = true;
                setOutlinePoints(initialOutline);
            }

            const minRequiredDrivers = Math.max(1, expectedDriverCount - 2);

            while (!controller.cancelled) {
                const activePlayheadMs = playbackStarted ? playbackMsRef.current : baseStartMs;
                const playheadMinute = Math.max(
                    0,
                    Math.min(
                        detectedEndMinute - 1,
                        Math.floor((activePlayheadMs - baseStartMs) / (CHUNK_SECONDS * 1000))
                    )
                );

                const candidates: number[] = [];
                const seenCandidates = new Set<number>();

                for (
                    let m = playheadMinute;
                    m < Math.min(detectedEndMinute, playheadMinute + LOOKAHEAD_MINUTES);
                    m++
                ) {
                    if (!fetchedMinutes.has(m)) {
                        candidates.push(m);
                        seenCandidates.add(m);
                    }
                }

                for (let m = 0; m < detectedEndMinute && candidates.length < PARALLEL_BATCH_SIZE * 2; m++) {
                    if (!fetchedMinutes.has(m) && !seenCandidates.has(m)) {
                        candidates.push(m);
                        seenCandidates.add(m);
                    }
                }

                if (candidates.length === 0) {
                    break;
                }

                const batchOffsets = candidates.slice(0, PARALLEL_BATCH_SIZE);
                for (const offset of batchOffsets) {
                    fetchedMinutes.add(offset);
                }

                const batchResults = await Promise.all(
                    batchOffsets.map((offsetMin) => {
                        const chunkStartMs = baseStartMs + offsetMin * CHUNK_SECONDS * 1000;
                        return api.getTelemetryPoints(
                            raceId,
                            formatLocalDateTimeParam(chunkStartMs),
                            CHUNK_SECONDS
                        );
                    })
                );

                if (controller.cancelled) {
                    return;
                }

                const touchedDrivers = new Set<number>();

                batchResults.forEach((rawChunk, idx) => {
                    const offsetMin = batchOffsets[idx];
                    if (rawChunk.length === 0) {
                        emptyMinutes.add(offsetMin);
                    } else {
                        foundAnyData = true;
                        nonEmptyChunksCount += 1;
                        for (const item of rawChunk) {
                            const timeMs = parseUtcLocalDateTime(item.timestamp);
                            if (!Number.isFinite(timeMs) || !Number.isFinite(item.x) || !Number.isFinite(item.y)) {
                                continue;
                            }
                            if (!rawBucketByDriver[item.driverNumber]) {
                                rawBucketByDriver[item.driverNumber] = [];
                            }
                            rawBucketByDriver[item.driverNumber].push({
                                driverNumber: item.driverNumber,
                                x: item.x,
                                y: item.y,
                                timestamp: item.timestamp,
                                timeMs,
                            });
                            touchedDrivers.add(item.driverNumber);
                        }
                    }
                });

                if (touchedDrivers.size > 0) {
                    for (const driverNum of touchedDrivers) {
                        const cleaned = sanitizeDriverTrack(rawBucketByDriver[driverNum]);
                        if (cleaned.length > 0) {
                            sanitizedByDriver[driverNum] = cleaned;
                            if (cleaned[0].timeMs < globalMinMs) {
                                globalMinMs = cleaned[0].timeMs;
                            }
                            const lastPt = cleaned[cleaned.length - 1];
                            if (lastPt.timeMs > globalMaxMs) {
                                globalMaxMs = lastPt.timeMs;
                            }
                        }
                    }

                    if (!hasLockedOutline) {
                        const fallbackOutline = extractBestOutlineFromBuckets(sanitizedByDriver);
                        if (fallbackOutline.length > 0) {
                            if (fallbackOutline.length >= 250) {
                                hasLockedOutline = true;
                            }
                            setOutlinePoints(fallbackOutline);
                        }
                    }

                    setPointsByDriver({ ...sanitizedByDriver });
                    if (Number.isFinite(globalMinMs) && Number.isFinite(globalMaxMs) && globalMaxMs > globalMinMs) {
                        setRaceTimeRange({ startMs: globalMinMs, endMs: globalMaxMs });
                    }
                }

                setBufferedMinutes(nonEmptyChunksCount);

                if (!foundAnyData && fetchedMinutes.size >= 30) {
                    detectedEndMinute = 0;
                    break;
                }

                if (foundAnyData) {
                    let trailingEmpty = 0;
                    const maxFetched = Math.max(...fetchedMinutes);
                    for (let m = maxFetched; m >= 0; m--) {
                        if (!fetchedMinutes.has(m)) {
                            break;
                        }
                        if (emptyMinutes.has(m)) {
                            trailingEmpty += 1;
                        } else {
                            break;
                        }
                    }
                    if (trailingEmpty >= EMPTY_CHUNKS_TO_FINISH) {
                        detectedEndMinute = Math.min(detectedEndMinute, maxFetched - trailingEmpty + 1);
                    }
                }

                const loadedDriversWithPoints = Object.keys(sanitizedByDriver).length;
                const hasInitialBuffer =
                    loadedDriversWithPoints >= minRequiredDrivers &&
                    Number.isFinite(globalMinMs) &&
                    Number.isFinite(globalMaxMs) &&
                    globalMaxMs > globalMinMs &&
                    (nonEmptyChunksCount >= INITIAL_BUFFER_MINUTES || fetchedMinutes.size >= detectedEndMinute);

                if (!playbackStarted) {
                    const initPct = Math.min(95, Math.round((nonEmptyChunksCount / INITIAL_BUFFER_MINUTES) * 100));
                    setLoadPercent(initPct);
                    setLoadProgressText(
                        `Buffering initial stream (${nonEmptyChunksCount}/${INITIAL_BUFFER_MINUTES} min, ${loadedDriversWithPoints}/${expectedDriverCount} drivers)...`
                    );

                    if (hasInitialBuffer) {
                        playbackStarted = true;
                        setPlaybackMs(globalMinMs);
                        setLoadPercent(100);
                        setLoadState('ready');
                        setIsPlaying(true);
                    }
                }
            }

            if (controller.cancelled) {
                return;
            }

            setIsStreamComplete(true);

            const finalDriversCount = Object.keys(sanitizedByDriver).length;
            if (
                !playbackStarted &&
                (finalDriversCount < minRequiredDrivers ||
                    !Number.isFinite(globalMinMs) ||
                    !Number.isFinite(globalMaxMs) ||
                    globalMaxMs <= globalMinMs)
            ) {
                setLoadState('empty');
                setLoadPercent(100);
                return;
            }

            if (!playbackStarted) {
                setPlaybackMs(globalMinMs);
                setLoadPercent(100);
                setLoadState('ready');
                setIsPlaying(true);
            }
        } catch (err) {
            if (controller.cancelled) {
                return;
            }
            if (!playbackStarted) {
                setLoadState('error');
                setLoadError(
                    err instanceof ApiError
                        ? err.message
                        : 'Failed to stream race telemetry.'
                );
            } else {
                setIsStreamComplete(true);
            }
        }
    }, []);

    useEffect(() => {
        if (readySelectedRaceId && raceDateStartMs !== null) {
            void startRaceTelemetryStream(readySelectedRaceId, raceDateStartMs);
        } else {
            streamControllerRef.current.cancelled = true;
            setLoadState('idle');
            setPointsByDriver({});
            setOutlinePoints([]);
            setRaceTimeRange(null);
            setIsPlaying(false);
            setIsStreamComplete(false);
            setShowStandingsModal(false);
        }

        return () => {
            streamControllerRef.current.cancelled = true;
        };
    }, [readySelectedRaceId, raceDateStartMs, startRaceTelemetryStream]);

    const isBufferingAhead =
        loadState === 'ready' &&
        !isStreamComplete &&
        raceTimeRange !== null &&
        playbackMs >= raceTimeRange.endMs - 250;

    useEffect(() => {
        if (loadState !== 'ready' || !isPlaying || isScrubbing || !raceTimeRange) {
            return;
        }

        let frameId = 0;
        let lastFrameTime = performance.now();

        const tick = (now: number) => {
            const elapsed = now - lastFrameTime;
            if (elapsed >= 32) {
                const deltaMs = Math.min(elapsed, 120);
                lastFrameTime = now;
                setPlaybackMs((prev) => {
                    if (!isStreamComplete && prev >= raceTimeRange.endMs - 250) {
                        return prev;
                    }
                    const next = prev + deltaMs * playbackSpeed;
                    if (next >= raceTimeRange.endMs) {
                        if (isStreamComplete) {
                            setIsPlaying(false);
                        }
                        return raceTimeRange.endMs;
                    }
                    return next;
                });
            }
            frameId = requestAnimationFrame(tick);
        };

        frameId = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frameId);
    }, [loadState, isPlaying, isScrubbing, playbackSpeed, raceTimeRange, isStreamComplete]);

    const isRaceFinished =
        loadState === 'ready' &&
        isStreamComplete &&
        raceTimeRange !== null &&
        playbackMs >= raceTimeRange.endMs - 100;

    useEffect(() => {
        if (isRaceFinished) {
            setShowStandingsModal(true);
        }
    }, [isRaceFinished]);

    const bounds = useMemo(() => {
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;

        const sourceLists =
            outlinePoints.length >= 20 ? [outlinePoints] : Object.values(pointsByDriver);

        for (const list of sourceLists) {
            for (const pt of list) {
                if (pt.x < minX) minX = pt.x;
                if (pt.x > maxX) maxX = pt.x;
                if (pt.y < minY) minY = pt.y;
                if (pt.y > maxY) maxY = pt.y;
            }
        }

        if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
            return null;
        }

        return {
            minX,
            maxX,
            minY,
            maxY,
            spanX: Math.max(maxX - minX, 1),
            spanY: Math.max(maxY - minY, 1),
        };
    }, [outlinePoints, pointsByDriver]);

    const projection = useMemo(() => {
        if (!bounds) {
            return null;
        }
        const padX = Math.max(48, stageSize.width * 0.08);
        const padY = Math.max(48, stageSize.height * 0.1);
        const usableW = Math.max(100, stageSize.width - padX * 2);
        const usableH = Math.max(100, stageSize.height - padY * 2);

        const scale = Math.min(usableW / bounds.spanX, usableH / bounds.spanY);
        const drawnW = bounds.spanX * scale;
        const drawnH = bounds.spanY * scale;
        const offsetX = (stageSize.width - drawnW) / 2;
        const offsetY = (stageSize.height - drawnH) / 2;

        return {
            scale,
            toPixel(x: number, y: number): { px: number; py: number } {
                return {
                    px: offsetX + (x - bounds.minX) * scale,
                    py: offsetY + (bounds.maxY - y) * scale,
                };
            },
        };
    }, [bounds, stageSize]);

    const startFinishWorld = useMemo<StartFinishWorld | null>(() => {
        const lists = Object.values(pointsByDriver).filter((l) => l.length > 0);
        const referenceList =
            outlinePoints.length >= 10
                ? outlinePoints
                : lists.reduce<TelemetryPoint[]>(
                    (acc, cur) => (cur.length > acc.length ? cur : acc),
                    []
                );

        if (referenceList.length < 4) {
            return null;
        }

        let gridX = referenceList[0].x;
        let gridY = referenceList[0].y;

        if (lists.length > 0) {
            const firstXs = lists.map((l) => l[0].x).sort((a, b) => a - b);
            const firstYs = lists.map((l) => l[0].y).sort((a, b) => a - b);
            const mid = Math.floor(lists.length / 2);
            gridX = firstXs[mid];
            gridY = firstYs[mid];
        }

        let bestIdx = 0;
        let minDist = Infinity;
        for (let i = 0; i < referenceList.length; i++) {
            const d = Math.hypot(referenceList[i].x - gridX, referenceList[i].y - gridY);
            if (d < minDist) {
                minDist = d;
                bestIdx = i;
            }
        }

        const pPrev = referenceList[Math.max(0, bestIdx - 3)];
        const pNext = referenceList[Math.min(referenceList.length - 1, bestIdx + 3)];
        const dx = pNext.x - pPrev.x;
        const dy = pNext.y - pPrev.y;
        const len = Math.hypot(dx, dy) || 1;

        return {
            x: referenceList[bestIdx].x,
            y: referenceList[bestIdx].y,
            tx: dx / len,
            ty: dy / len,
        };
    }, [outlinePoints, pointsByDriver]);

    const circuitPaths = useMemo(() => {
        if (!projection) {
            return {
                mainLoop: '',
                allTrajectories: [] as string[],
                startFinish: null as null | {
                    cx: number;
                    cy: number;
                    x1: number;
                    y1: number;
                    x2: number;
                    y2: number;
                    labelX: number;
                    labelY: number;
                },
            };
        }

        let referenceList = outlinePoints;
        if (referenceList.length < 10) {
            for (const list of Object.values(pointsByDriver)) {
                if (list.length > referenceList.length) {
                    referenceList = list;
                }
            }
        }

        const mainLoop = buildClosedTrackPath(referenceList, projection.toPixel);

        const allTrajectories: string[] = [];
        for (const list of Object.values(pointsByDriver)) {
            if (list.length < 20) {
                continue;
            }
            const d = buildSegmentedTrajectoryPath(list, projection.toPixel);
            if (d) {
                allTrajectories.push(d);
            }
        }

        let startFinish = null;
        if (startFinishWorld) {
            const center = projection.toPixel(startFinishWorld.x, startFinishWorld.y);
            const ahead = projection.toPixel(
                startFinishWorld.x + startFinishWorld.tx * 200,
                startFinishWorld.y + startFinishWorld.ty * 200
            );
            const pdx = ahead.px - center.px;
            const pdy = ahead.py - center.py;
            const pLen = Math.hypot(pdx, pdy) || 1;
            const tx = pdx / pLen;
            const ty = pdy / pLen;
            const nx = -ty;
            const ny = tx;

            const halfTrackWidth = 14;
            const rawLabelX = center.px + nx * 28;
            const rawLabelY = center.py + ny * 28;
            const labelX = Math.max(54, Math.min(stageSize.width - 54, rawLabelX));
            const labelY = Math.max(24, Math.min(stageSize.height - 24, rawLabelY));

            startFinish = {
                cx: center.px,
                cy: center.py,
                x1: center.px - nx * halfTrackWidth,
                y1: center.py - ny * halfTrackWidth,
                x2: center.px + nx * halfTrackWidth,
                y2: center.py + ny * halfTrackWidth,
                labelX,
                labelY,
            };
        }

        return { mainLoop, allTrajectories, startFinish };
    }, [projection, outlinePoints, pointsByDriver, startFinishWorld, stageSize]);

    const livePositions = useMemo<DriverLivePosition[]>(() => {
        if (loadState !== 'ready' || !raceTimeRange) {
            return [];
        }

        const positions: DriverLivePosition[] = [];
        for (const [key, list] of Object.entries(pointsByDriver)) {
            if (list.length === 0) {
                continue;
            }
            const driverNumber = Number(key);

            if (playbackMs <= list[0].timeMs) {
                positions.push({
                    driverNumber,
                    x: list[0].x,
                    y: list[0].y,
                    timestamp: list[0].timestamp,
                    inactive: playbackMs < list[0].timeMs - MAX_INTERPOLATION_GAP_MS,
                });
                continue;
            }

            const lastIdx = list.length - 1;
            if (playbackMs >= list[lastIdx].timeMs) {
                positions.push({
                    driverNumber,
                    x: list[lastIdx].x,
                    y: list[lastIdx].y,
                    timestamp: list[lastIdx].timestamp,
                    inactive: playbackMs > list[lastIdx].timeMs + MAX_INTERPOLATION_GAP_MS,
                });
                continue;
            }

            let lo = 0;
            let hi = lastIdx;
            while (lo <= hi) {
                const mid = (lo + hi) >> 1;
                if (list[mid].timeMs <= playbackMs) {
                    lo = mid + 1;
                } else {
                    hi = mid - 1;
                }
            }

            const i1 = Math.max(0, hi);
            const i2 = Math.min(lastIdx, lo);
            const p1 = list[i1];
            const p2 = list[i2];
            const gap = p2.timeMs - p1.timeMs;

            if (gap > 0 && gap <= MAX_INTERPOLATION_GAP_MS) {
                const t = (playbackMs - p1.timeMs) / gap;
                const p0 = list[Math.max(0, i1 - 1)];
                const p3 = list[Math.min(lastIdx, i2 + 1)];

                const canSpline =
                    p1.timeMs - p0.timeMs <= MAX_INTERPOLATION_GAP_MS &&
                    p3.timeMs - p2.timeMs <= MAX_INTERPOLATION_GAP_MS;

                const x = canSpline
                    ? catmullRom(p0.x, p1.x, p2.x, p3.x, t)
                    : p1.x + (p2.x - p1.x) * t;
                const y = canSpline
                    ? catmullRom(p0.y, p1.y, p2.y, p3.y, t)
                    : p1.y + (p2.y - p1.y) * t;

                positions.push({
                    driverNumber,
                    x,
                    y,
                    timestamp: p1.timestamp,
                    inactive: false,
                });
            } else {
                positions.push({
                    driverNumber,
                    x: p1.x,
                    y: p1.y,
                    timestamp: p1.timestamp,
                    inactive: true,
                });
            }
        }

        return positions.sort((a, b) => a.driverNumber - b.driverNumber);
    }, [loadState, raceTimeRange, playbackMs, pointsByDriver]);

    const driversByNumber = useMemo(() => {
        const map = new Map<number, ExtendedDriver>();
        for (const d of drivers as ExtendedDriver[]) {
            map.set(Number(d.driverNumber), d);
        }
        return map;
    }, [drivers]);

    const finalStandings = useMemo<DriverStandingRow[]>(() => {
        if (!raceTimeRange) {
            return [];
        }

        const raceDuration = raceTimeRange.endMs - raceTimeRange.startMs;

        const rawRows = Object.entries(pointsByDriver)
            .filter(([, list]) => list.length > 0)
            .map(([key, list]) => {
                const driverNumber = Number(key);
                const info = driversByNumber.get(driverNumber);
                const car = attachedCars[driverNumber] as ExtendedAttachedCar | undefined;

                let totalDistance = 0;
                let lastMovingTimeMs = list[0].timeMs;
                const crossings: number[] = [];

                for (let i = 1; i < list.length; i++) {
                    const prev = list[i - 1];
                    const curr = list[i];
                    const segDist = Math.hypot(curr.x - prev.x, curr.y - prev.y);
                    if (segDist > 2) {
                        totalDistance += segDist;
                        lastMovingTimeMs = curr.timeMs;
                    }

                    if (startFinishWorld) {
                        const prevProj =
                            (prev.x - startFinishWorld.x) * startFinishWorld.tx +
                            (prev.y - startFinishWorld.y) * startFinishWorld.ty;
                        const currProj =
                            (curr.x - startFinishWorld.x) * startFinishWorld.tx +
                            (curr.y - startFinishWorld.y) * startFinishWorld.ty;
                        const lat = Math.abs(
                            -(curr.x - startFinishWorld.x) * startFinishWorld.ty +
                            (curr.y - startFinishWorld.y) * startFinishWorld.tx
                        );

                        if (prevProj < 0 && currProj >= 0 && lat < 1200) {
                            const denom = currProj - prevProj || 1;
                            const alpha = Math.max(0, Math.min(1, -prevProj / denom));
                            const crossMs = prev.timeMs + alpha * (curr.timeMs - prev.timeMs);
                            if (
                                crossings.length === 0 ||
                                crossMs - crossings[crossings.length - 1] >= 40_000
                            ) {
                                crossings.push(crossMs);
                            }
                        }
                    }
                }

                const lapsCompleted = Math.max(0, crossings.length - 1);
                const finishTimeMs =
                    crossings.length > 0 ? crossings[crossings.length - 1] : lastMovingTimeMs;

                return {
                    driverNumber,
                    fullName: info?.fullName ?? `Driver #${driverNumber}`,
                    teamName: car?.team ?? info?.teamName ?? null,
                    lapsCompleted,
                    finishTimeMs,
                    totalDistance,
                    lastMovingTimeMs,
                };
            });

        if (rawRows.length === 0) {
            return [];
        }

        const maxLaps = Math.max(...rawRows.map((r) => r.lapsCompleted));
        const useLaps = maxLaps >= 2;

        rawRows.sort((a, b) => {
            if (useLaps && b.lapsCompleted !== a.lapsCompleted) {
                return b.lapsCompleted - a.lapsCompleted;
            }
            if (useLaps && a.finishTimeMs !== b.finishTimeMs) {
                return a.finishTimeMs - b.finishTimeMs;
            }
            return b.totalDistance - a.totalDistance;
        });

        const leader = rawRows[0];

        return rawRows.map((row, idx) => {
            const dnf =
                raceDuration > 600_000 &&
                row.lastMovingTimeMs < raceTimeRange.endMs - 180_000 &&
                (!useLaps || row.lapsCompleted < maxLaps);

            let gapLabel = 'Leader';
            if (idx === 0) {
                gapLabel = useLaps ? `Leader (${row.lapsCompleted} laps)` : 'Leader';
            } else if (dnf) {
                gapLabel = useLaps ? `DNF (${row.lapsCompleted} laps)` : 'DNF';
            } else if (useLaps && row.lapsCompleted < maxLaps) {
                const diff = maxLaps - row.lapsCompleted;
                gapLabel = `+${diff} ${diff === 1 ? 'lap' : 'laps'}`;
            } else if (useLaps) {
                const gapSec = Math.max(0, (row.finishTimeMs - leader.finishTimeMs) / 1000);
                gapLabel = `+${gapSec.toFixed(1)}s`;
            } else {
                const pct =
                    leader.totalDistance > 0
                        ? Math.round((row.totalDistance / leader.totalDistance) * 100)
                        : 100;
                gapLabel = `${pct}% distance`;
            }

            return {
                position: idx + 1,
                driverNumber: row.driverNumber,
                fullName: row.fullName,
                teamName: row.teamName,
                lapsCompleted: row.lapsCompleted,
                finishTimeMs: row.finishTimeMs,
                totalDistance: row.totalDistance,
                dnf,
                gapLabel,
            };
        });
    }, [raceTimeRange, pointsByDriver, driversByNumber, attachedCars, startFinishWorld]);

    const totalDurationMs = raceTimeRange ? Math.max(1, raceTimeRange.endMs - raceTimeRange.startMs) : 0;
    const elapsedMs = raceTimeRange ? Math.max(0, Math.min(totalDurationMs, playbackMs - raceTimeRange.startMs)) : 0;
    const remainingMs = Math.max(0, totalDurationMs - elapsedMs);
    const progressPct = totalDurationMs > 0 ? Math.min(100, Math.max(0, (elapsedMs / totalDurationMs) * 100)) : 0;

    const modalDriver =
        selectedModalDriverNumber !== null
            ? driversByNumber.get(selectedModalDriverNumber) ?? null
            : null;
    const modalCar =
        selectedModalDriverNumber !== null
            ? (attachedCars[selectedModalDriverNumber] as ExtendedAttachedCar | undefined)
            : undefined;
    const modalLivePos =
        selectedModalDriverNumber !== null
            ? livePositions.find((p) => p.driverNumber === selectedModalDriverNumber) ?? null
            : null;

    return (
        <section className="card">
            <div className="viewer-header">
                <div>
                    <h2>Race view</h2>
                    <p className="dim">Select a Grand Prix from the list to start the broadcast</p>
                </div>

                <div className="race-selector">
                    <select
                        value={selectedRace ? selectedRace.raceId : ''}
                        onChange={(e) => onSelectRace(e.target.value)}
                        disabled={loadingRaces}
                    >
                        <option value="">
                            {loadingRaces ? 'Loading races list...' : '-- Select race --'}
                        </option>
                        {visibleRaces.map((race) => (
                            <option key={race.raceId} value={race.raceId}>
                                {race.raceName} ({formatRaceDateOnly(race.raceDate)})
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
            ) : loadState === 'loading' ? (
                <div className="fallback-canvas empty-stage" style={{ minHeight: '460px' }}>
                    <div className="fallback-grid-overlay" />
                    <div className="fallback-content" style={{ maxWidth: '460px', width: '100%' }}>
                        <div className="standby-pulse" />
                        <h3>Buffering race stream...</h3>
                        <p className="dim">{loadProgressText}</p>
                        <div
                            style={{
                                width: '100%',
                                height: '10px',
                                borderRadius: '999px',
                                background: 'rgba(15, 23, 42, 0.9)',
                                border: '1px solid rgba(148, 163, 184, 0.3)',
                                overflow: 'hidden',
                                marginTop: '0.75rem',
                            }}
                        >
                            <div
                                style={{
                                    width: `${loadPercent}%`,
                                    height: '100%',
                                    background: '#e10600',
                                    transition: 'width 0.25s ease',
                                }}
                            />
                        </div>
                        <span className="mono dim" style={{ marginTop: '0.4rem', display: 'block' }}>
                            {loadPercent}% — Playback starts as soon as the first {INITIAL_BUFFER_MINUTES} min are buffered
                        </span>
                    </div>
                </div>
            ) : loadState === 'error' || loadState === 'empty' ? (
                <div className="fallback-canvas empty-stage" style={{ minHeight: '420px' }}>
                    <div className="fallback-grid-overlay" />
                    <div className="fallback-content">
                        <h3>{loadState === 'error' ? 'Telemetry stream error' : 'No telemetry available'}</h3>
                        <p className="dim">
                            {loadError ??
                                'Telemetry points for this race are still importing or unavailable'}
                        </p>
                        {raceDateStartMs !== null && (
                            <button
                                type="button"
                                className="btn btn-primary"
                                style={{ marginTop: '0.75rem' }}
                                onClick={() => void startRaceTelemetryStream(selectedRace.raceId, raceDateStartMs)}
                            >
                                Retry Stream
                            </button>
                        )}
                    </div>
                </div>
            ) : (
                <div className="stage-stack">
                    <div
                        style={{
                            borderRadius: '12px',
                            overflow: 'hidden',
                            border: '1px solid rgba(148, 163, 184, 0.25)',
                            background: '#070b14',
                        }}
                    >
                        <div
                            style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '0.75rem',
                                padding: '0.7rem 1rem',
                                background: 'rgba(15, 23, 42, 0.9)',
                                borderBottom: '1px solid rgba(148, 163, 184, 0.18)',
                            }}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                <span className="standby-badge mono">
                                    {isRaceFinished
                                        ? 'FINISHED'
                                        : isBufferingAhead
                                            ? 'BUFFERING'
                                            : isStreamComplete
                                                ? 'FULL REPLAY'
                                                : 'LIVE STREAM'}
                                </span>
                                <span className="strong">{selectedRace.raceName}</span>
                                <span className="mono dim">#{selectedRace.sessionKey}</span>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                                {!isStreamComplete && (
                                    <span className="mono dim">
                                        Buffered: {bufferedMinutes}m
                                    </span>
                                )}
                                <span className="mono dim">
                                    {raceTimeRange ? `Start: ${formatUtcClock(raceTimeRange.startMs)}` : ''}
                                </span>
                                <span className="mono strong" style={{ color: '#38bdf8' }}>
                                    {formatUtcClock(playbackMs)}
                                </span>
                            </div>
                        </div>

                        <div
                            ref={stageRef}
                            className="fallback-canvas"
                            style={{
                                position: 'relative',
                                height: '540px',
                                overflow: 'hidden',
                                userSelect: 'none',
                                borderRadius: 0,
                                border: 'none',
                            }}
                        >
                            <div className="fallback-grid-overlay" />

                            {projection && (
                                <svg
                                    width={stageSize.width}
                                    height={stageSize.height}
                                    viewBox={`0 0 ${stageSize.width} ${stageSize.height}`}
                                    style={{
                                        position: 'absolute',
                                        inset: 0,
                                        pointerEvents: 'none',
                                    }}
                                >
                                    {circuitPaths.allTrajectories.map((pathD, index) => (
                                        <path
                                            key={index}
                                            d={pathD}
                                            fill="none"
                                            stroke="#1e293b"
                                            strokeWidth={18}
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            opacity={0.75}
                                        />
                                    ))}

                                    {circuitPaths.mainLoop && (
                                        <>
                                            <path
                                                d={circuitPaths.mainLoop}
                                                fill="none"
                                                stroke="rgba(225, 6, 0, 0.55)"
                                                strokeWidth={26}
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            />
                                            <path
                                                d={circuitPaths.mainLoop}
                                                fill="none"
                                                stroke="#1e293b"
                                                strokeWidth={22}
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            />
                                            <path
                                                d={circuitPaths.mainLoop}
                                                fill="none"
                                                stroke="rgba(148, 163, 184, 0.3)"
                                                strokeWidth={1.5}
                                                strokeDasharray="6 6"
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            />
                                        </>
                                    )}

                                    {circuitPaths.startFinish && (
                                        <g>
                                            <line
                                                x1={circuitPaths.startFinish.cx}
                                                y1={circuitPaths.startFinish.cy}
                                                x2={circuitPaths.startFinish.labelX}
                                                y2={circuitPaths.startFinish.labelY}
                                                stroke="rgba(248, 250, 252, 0.45)"
                                                strokeWidth={1.2}
                                                strokeDasharray="3 2"
                                            />
                                            <line
                                                x1={circuitPaths.startFinish.x1}
                                                y1={circuitPaths.startFinish.y1}
                                                x2={circuitPaths.startFinish.x2}
                                                y2={circuitPaths.startFinish.y2}
                                                stroke="#ffffff"
                                                strokeWidth={5}
                                                strokeLinecap="butt"
                                            />
                                            <line
                                                x1={circuitPaths.startFinish.x1}
                                                y1={circuitPaths.startFinish.y1}
                                                x2={circuitPaths.startFinish.x2}
                                                y2={circuitPaths.startFinish.y2}
                                                stroke="#0f172a"
                                                strokeWidth={5}
                                                strokeDasharray="3.2 3.2"
                                                strokeLinecap="butt"
                                            />
                                        </g>
                                    )}
                                </svg>
                            )}

                            {projection &&
                                livePositions.map((pos) => {
                                    const { px, py } = projection.toPixel(pos.x, pos.y);
                                    const attached = attachedCars[pos.driverNumber];
                                    const driverInfo = driversByNumber.get(pos.driverNumber);
                                    const dotColor = getDriverColor(pos.driverNumber);
                                    const isSelected = selectedModalDriverNumber === pos.driverNumber;

                                    return (
                                        <button
                                            key={pos.driverNumber}
                                            type="button"
                                            onClick={() => setSelectedModalDriverNumber(pos.driverNumber)}
                                            title={
                                                driverInfo
                                                    ? `#${pos.driverNumber} ${driverInfo.fullName}`
                                                    : `Driver #${pos.driverNumber}`
                                            }
                                            style={{
                                                position: 'absolute',
                                                left: `${px}px`,
                                                top: `${py}px`,
                                                transform: 'translate(-50%, -50%)',
                                                display: 'flex',
                                                flexDirection: 'column',
                                                alignItems: 'center',
                                                gap: '2px',
                                                background: 'transparent',
                                                border: 'none',
                                                padding: 0,
                                                cursor: 'pointer',
                                                opacity: pos.inactive ? 0.45 : 1,
                                                zIndex: isSelected ? 30 : attached ? 20 : 10,
                                                willChange: 'left, top',
                                            }}
                                        >
                                            <span
                                                className="mono"
                                                style={{
                                                    fontSize: '11px',
                                                    fontWeight: 700,
                                                    lineHeight: 1,
                                                    padding: '2px 5px',
                                                    borderRadius: '4px',
                                                    background: 'rgba(15, 23, 42, 0.92)',
                                                    color: '#f8fafc',
                                                    border: `1px solid ${attached ? '#e10600' : dotColor}`,
                                                    boxShadow: '0 1px 4px rgba(0,0,0,0.7)',
                                                }}
                                            >
                                                {pos.driverNumber}
                                            </span>

                                            {attached ? (
                                                <img
                                                    src={attached.previewUrl}
                                                    alt={`Car #${pos.driverNumber}`}
                                                    style={{
                                                        width: '38px',
                                                        height: '26px',
                                                        objectFit: 'cover',
                                                        borderRadius: '6px',
                                                        border: isSelected
                                                            ? '2px solid #facc15'
                                                            : '2px solid #e10600',
                                                        boxShadow: '0 2px 10px rgba(0, 0, 0, 0.8)',
                                                        background: '#0f172a',
                                                    }}
                                                />
                                            ) : (
                                                <span
                                                    style={{
                                                        width: '13px',
                                                        height: '13px',
                                                        borderRadius: '9999px',
                                                        backgroundColor: dotColor,
                                                        border: isSelected
                                                            ? '2.5px solid #ffffff'
                                                            : '2px solid #0f172a',
                                                        boxShadow: `0 0 8px ${dotColor}`,
                                                        display: 'block',
                                                    }}
                                                />
                                            )}
                                        </button>
                                    );
                                })}
                        </div>

                        {raceTimeRange && (
                            <div
                                style={{
                                    padding: '0.75rem 1rem 0.9rem',
                                    background: 'rgba(15, 23, 42, 0.96)',
                                    borderTop: '1px solid rgba(148, 163, 184, 0.2)',
                                    display: 'grid',
                                    gap: '0.55rem',
                                }}
                            >
                                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                                    <input
                                        type="range"
                                        min={raceTimeRange.startMs}
                                        max={raceTimeRange.endMs}
                                        step={100}
                                        value={Math.min(raceTimeRange.endMs, Math.max(raceTimeRange.startMs, playbackMs))}
                                        onMouseDown={() => {
                                            wasPlayingBeforeScrubRef.current = isPlaying;
                                            setIsScrubbing(true);
                                        }}
                                        onTouchStart={() => {
                                            wasPlayingBeforeScrubRef.current = isPlaying;
                                            setIsScrubbing(true);
                                        }}
                                        onChange={(e) => {
                                            const val = Number(e.target.value);
                                            setPlaybackMs(val);
                                            if (val < raceTimeRange.endMs - 100) {
                                                setShowStandingsModal(false);
                                            }
                                        }}
                                        onMouseUp={() => {
                                            setIsScrubbing(false);
                                            if (wasPlayingBeforeScrubRef.current) {
                                                setIsPlaying(true);
                                            }
                                        }}
                                        onTouchEnd={() => {
                                            setIsScrubbing(false);
                                            if (wasPlayingBeforeScrubRef.current) {
                                                setIsPlaying(true);
                                            }
                                        }}
                                        style={{
                                            width: '100%',
                                            accentColor: '#e10600',
                                            cursor: 'pointer',
                                            height: '6px',
                                        }}
                                    />
                                </div>

                                <div
                                    style={{
                                        display: 'flex',
                                        flexWrap: 'wrap',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        gap: '0.75rem',
                                    }}
                                >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                        <button
                                            type="button"
                                            className="btn btn-primary btn-sm"
                                            onClick={() => {
                                                if (playbackMs >= raceTimeRange.endMs && isStreamComplete) {
                                                    setPlaybackMs(raceTimeRange.startMs);
                                                    setShowStandingsModal(false);
                                                    setIsPlaying(true);
                                                } else {
                                                    setIsPlaying((prev) => !prev);
                                                }
                                            }}
                                        >
                                            {isPlaying ? 'Pause' : 'Play'}
                                        </button>

                                        <button
                                            type="button"
                                            className="btn btn-secondary btn-sm"
                                            onClick={() => {
                                                setShowStandingsModal(false);
                                                setPlaybackMs((prev) =>
                                                    Math.max(raceTimeRange.startMs, prev - 15000)
                                                );
                                            }}
                                        >
                                            -15s
                                        </button>

                                        <button
                                            type="button"
                                            className="btn btn-secondary btn-sm"
                                            onClick={() =>
                                                setPlaybackMs((prev) =>
                                                    Math.min(raceTimeRange.endMs, prev + 15000)
                                                )
                                            }
                                        >
                                            +15s
                                        </button>

                                        <select
                                            value={playbackSpeed}
                                            onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
                                            style={{ padding: '0.3rem 0.5rem', borderRadius: '6px' }}
                                        >
                                            <option value={1}>1x</option>
                                            <option value={2}>2x</option>
                                            <option value={5}>5x</option>
                                            <option value={10}>10x</option>
                                            <option value={25}>25x</option>
                                        </select>

                                        {isRaceFinished && finalStandings.length > 0 && (
                                            <button
                                                type="button"
                                                className="btn btn-cyan btn-sm"
                                                onClick={() => setShowStandingsModal(true)}
                                            >
                                                Race Results
                                            </button>
                                        )}
                                    </div>

                                    <div
                                        className="mono"
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '0.9rem',
                                            fontSize: '0.85rem',
                                        }}
                                    >
                                        <span>
                                            {formatDuration(elapsedMs)} / {formatDuration(totalDurationMs)}
                                        </span>
                                        <span className="dim">
                                            {isStreamComplete
                                                ? `Remaining: -${formatDuration(remainingMs)} (${Math.round(progressPct)}%)`
                                                : `Buffered window: ${formatDuration(totalDurationMs)}`}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="drivers-section">
                        <h3>Race drivers ({drivers.length})</h3>
                        {loadingDrivers ? (
                            <p className="dim">Loading drivers lineup...</p>
                        ) : drivers.length ? (
                            <div className="drivers-grid">
                                {drivers.map((driver) => {
                                    const attached = attachedCars[driver.driverNumber];
                                    const dotColor = getDriverColor(driver.driverNumber);
                                    return (
                                        <div
                                            key={driver.id ?? driver.driverId ?? driver.driverNumber}
                                            className="driver-card"
                                            onClick={() => setSelectedModalDriverNumber(driver.driverNumber)}
                                            style={{ cursor: 'pointer' }}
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
                                                    {!attached && (
                                                        <span
                                                            style={{
                                                                width: '10px',
                                                                height: '10px',
                                                                borderRadius: '50%',
                                                                backgroundColor: dotColor,
                                                                display: 'inline-block',
                                                                marginRight: '6px',
                                                            }}
                                                        />
                                                    )}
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

            {showStandingsModal && finalStandings.length > 0 && selectedRace && (
                <div
                    onClick={() => setShowStandingsModal(false)}
                    style={{
                        position: 'fixed',
                        inset: 0,
                        backgroundColor: 'rgba(2, 6, 23, 0.82)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '1rem',
                        zIndex: 950,
                    }}
                >
                    <div
                        className="card"
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            width: '100%',
                            maxWidth: '680px',
                            maxHeight: '88vh',
                            overflowY: 'auto',
                            border: '1px solid rgba(148, 163, 184, 0.35)',
                            boxShadow: '0 24px 60px rgba(0, 0, 0, 0.78)',
                        }}
                    >
                        <div
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                marginBottom: '1rem',
                                borderBottom: '1px solid rgba(148, 163, 184, 0.2)',
                                paddingBottom: '0.75rem',
                            }}
                        >
                            <div>
                                <span className="standby-badge mono" style={{ marginBottom: '0.35rem', display: 'inline-block' }}>
                                    FINAL CLASSIFICATION
                                </span>
                                <h3 style={{ margin: 0 }}>{selectedRace.raceName} Driver Standings</h3>
                            </div>

                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => setShowStandingsModal(false)}
                            >
                                Close
                            </button>
                        </div>

                        <div style={{ display: 'grid', gap: '0.45rem' }}>
                            {finalStandings.map((row) => {
                                const attached = attachedCars[row.driverNumber];
                                const dotColor = getDriverColor(row.driverNumber);
                                const podiumBg =
                                    row.position === 1
                                        ? '#facc15'
                                        : row.position === 2
                                            ? '#cbd5e1'
                                            : row.position === 3
                                                ? '#d97706'
                                                : 'rgba(30, 41, 59, 0.9)';
                                const podiumColor = row.position <= 3 ? '#0f172a' : '#f8fafc';

                                return (
                                    <div
                                        key={row.driverNumber}
                                        onClick={() => setSelectedModalDriverNumber(row.driverNumber)}
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            gap: '0.75rem',
                                            padding: '0.55rem 0.75rem',
                                            borderRadius: '8px',
                                            background:
                                                row.position === 1
                                                    ? 'rgba(250, 204, 21, 0.08)'
                                                    : 'rgba(15, 23, 42, 0.7)',
                                            border:
                                                row.position === 1
                                                    ? '1px solid rgba(250, 204, 21, 0.35)'
                                                    : '1px solid rgba(148, 163, 184, 0.16)',
                                            cursor: 'pointer',
                                            opacity: row.dnf ? 0.65 : 1,
                                        }}
                                    >
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
                                            <span
                                                className="mono"
                                                style={{
                                                    width: '28px',
                                                    height: '28px',
                                                    borderRadius: '6px',
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    fontWeight: 800,
                                                    fontSize: '0.85rem',
                                                    background: podiumBg,
                                                    color: podiumColor,
                                                    flexShrink: 0,
                                                }}
                                            >
                                                {row.position}
                                            </span>

                                            {attached ? (
                                                <img
                                                    src={attached.previewUrl}
                                                    alt={row.fullName}
                                                    style={{
                                                        width: '36px',
                                                        height: '24px',
                                                        objectFit: 'cover',
                                                        borderRadius: '4px',
                                                        border: '1px solid rgba(148, 163, 184, 0.3)',
                                                        flexShrink: 0,
                                                    }}
                                                />
                                            ) : (
                                                <span
                                                    style={{
                                                        width: '12px',
                                                        height: '12px',
                                                        borderRadius: '50%',
                                                        backgroundColor: dotColor,
                                                        flexShrink: 0,
                                                    }}
                                                />
                                            )}

                                            <span className="mono dim">#{row.driverNumber}</span>
                                            <span
                                                className="strong"
                                                style={{
                                                    whiteSpace: 'nowrap',
                                                    overflow: 'hidden',
                                                    textOverflow: 'ellipsis',
                                                }}
                                            >
                                                {row.fullName}
                                            </span>
                                            {row.teamName && row.teamName !== 'UNKNOWN' && (
                                                <span className="team-tag mono">{row.teamName}</span>
                                            )}
                                        </div>

                                        <span
                                            className="mono"
                                            style={{
                                                fontSize: '0.82rem',
                                                color: row.position === 1 ? '#facc15' : '#94a3b8',
                                                flexShrink: 0,
                                            }}
                                        >
                                            {row.gapLabel}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}

            {selectedModalDriverNumber !== null && (
                <div
                    onClick={() => setSelectedModalDriverNumber(null)}
                    style={{
                        position: 'fixed',
                        inset: 0,
                        backgroundColor: 'rgba(2, 6, 23, 0.78)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '1rem',
                        zIndex: 1000,
                    }}
                >
                    <div
                        className="card"
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            width: '100%',
                            maxWidth: '520px',
                            maxHeight: '90vh',
                            overflowY: 'auto',
                            border: '1px solid rgba(148, 163, 184, 0.35)',
                            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.7)',
                        }}
                    >
                        <div
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                marginBottom: '1rem',
                                borderBottom: '1px solid rgba(148, 163, 184, 0.2)',
                                paddingBottom: '0.75rem',
                            }}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                                <span
                                    className="mono"
                                    style={{
                                        padding: '0.2rem 0.55rem',
                                        borderRadius: '6px',
                                        background: '#e10600',
                                        color: '#ffffff',
                                        fontWeight: 700,
                                    }}
                                >
                                    #{selectedModalDriverNumber}
                                </span>
                                <h3 style={{ margin: 0 }}>
                                    {modalDriver?.fullName ?? `Driver #${selectedModalDriverNumber}`}
                                </h3>
                            </div>

                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => setSelectedModalDriverNumber(null)}
                            >
                                Close
                            </button>
                        </div>

                        <div style={{ display: 'grid', gap: '1rem' }}>
                            {modalCar?.previewUrl ? (
                                <img
                                    src={modalCar.previewUrl}
                                    alt={modalDriver?.fullName ?? `Car #${selectedModalDriverNumber}`}
                                    style={{
                                        width: '100%',
                                        maxHeight: '220px',
                                        objectFit: 'cover',
                                        borderRadius: '8px',
                                        border: '1px solid rgba(148, 163, 184, 0.25)',
                                    }}
                                />
                            ) : (
                                <div
                                    style={{
                                        padding: '1rem',
                                        borderRadius: '8px',
                                        background: 'rgba(15, 23, 42, 0.6)',
                                        border: '1px dashed rgba(148, 163, 184, 0.3)',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '0.75rem',
                                    }}
                                >
                                    <span
                                        style={{
                                            width: '16px',
                                            height: '16px',
                                            borderRadius: '50%',
                                            backgroundColor: getDriverColor(selectedModalDriverNumber),
                                            flexShrink: 0,
                                        }}
                                    />
                                    <span className="dim">
                                        No car photo uploaded for this driver
                                    </span>
                                </div>
                            )}

                            <div>
                                <h4 style={{ marginBottom: '0.5rem' }}>Driver information</h4>
                                <div className="vision-summary">
                                    <div className="kv-row">
                                        <span className="dim">Driver number</span>
                                        <span className="mono">#{selectedModalDriverNumber}</span>
                                    </div>
                                    <div className="kv-row">
                                        <span className="dim">Full name</span>
                                        <span className="strong">
                                            {modalDriver?.fullName ?? 'Unknown'}
                                        </span>
                                    </div>
                                    {modalDriver?.broadcastName && (
                                        <div className="kv-row">
                                            <span className="dim">Broadcast Name</span>
                                            <span className="mono">{modalDriver.broadcastName}</span>
                                        </div>
                                    )}
                                    {modalDriver?.nameAcronym && (
                                        <div className="kv-row">
                                            <span className="dim">Code</span>
                                            <span className="mono">{modalDriver.nameAcronym}</span>
                                        </div>
                                    )}
                                    {modalDriver?.countryCode && (
                                        <div className="kv-row">
                                            <span className="dim">Country</span>
                                            <span className="mono">{modalDriver.countryCode}</span>
                                        </div>
                                    )}
                                    {(modalCar?.team || modalDriver?.teamName) && (
                                        <div className="kv-row">
                                            <span className="dim">Team</span>
                                            <span className="strong">
                                                {modalCar?.team ?? modalDriver?.teamName}
                                            </span>
                                        </div>
                                    )}
                                    {modalLivePos && (
                                        <>
                                            <div className="kv-row">
                                                <span className="dim">Track coordinates</span>
                                                <span className="mono">
                                                    X: {Math.round(modalLivePos.x)}, Y: {Math.round(modalLivePos.y)}
                                                </span>
                                            </div>
                                            <div className="kv-row">
                                                <span className="dim">Telemetry timestamp</span>
                                                <span className="mono">{modalLivePos.timestamp}</span>
                                            </div>
                                        </>
                                    )}
                                </div>
                            </div>

                            <div>
                                <h4 style={{ marginBottom: '0.5rem' }}>Car information</h4>
                                {modalCar ? (
                                    <div className="vision-summary">
                                        <div className="kv-row">
                                            <span className="dim">Team</span>
                                            <span className="strong">{modalCar.team ?? 'Not detected'}</span>
                                        </div>
                                        <div className="kv-row">
                                            <span className="dim">Vision model status</span>
                                            <span className="mono">
                                                {modalCar.status === 'FALLBACK' ? 'Not detected' : modalCar.status}
                                            </span>
                                        </div>
                                        {modalCar.carNumber != null && (
                                            <div className="kv-row">
                                                <span className="dim">Car number</span>
                                                <span className="mono">#{modalCar.carNumber}</span>
                                            </div>
                                        )}
                                        {typeof modalCar.confidence === 'number' && (
                                            <div className="kv-row">
                                                <span className="dim">Confidence</span>
                                                <span className="mono">
                                                    {Math.round(modalCar.confidence * 100)}%
                                                </span>
                                            </div>
                                        )}
                                        {modalCar.liveryColors && modalCar.liveryColors.length > 0 && (
                                            <div className="kv-row">
                                                <span className="dim">Livery colors</span>
                                                <span className="mono">{modalCar.liveryColors.join(', ')}</span>
                                            </div>
                                        )}
                                        {modalCar.summary && (
                                            <div className="kv-row">
                                                <span className="dim">Summary</span>
                                                <span style={{ fontSize: '0.8rem', lineHeight: 1.4, textAlign: 'right', maxWidth: '70%' }}>
                                                    {modalCar.summary}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <p className="dim">
                                        Car image and recognition metadata have not been attached for this driver yet
                                    </p>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </section>
    );
}

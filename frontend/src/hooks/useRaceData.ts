import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import type { AttachedDriverCar, DriverResponse, RaceResponse } from '../types/api';

export function useRaceData(token: string | null) {
    const [races, setRaces] = useState<RaceResponse[]>([]);
    const [selectedRaceId, setSelectedRaceId] = useState('');
    const [drivers, setDrivers] = useState<DriverResponse[]>([]);
    const [loadingRaces, setLoadingRaces] = useState(false);
    const [loadingDrivers, setLoadingDrivers] = useState(false);
    const [attachedCars, setAttachedCars] = useState<Record<number, AttachedDriverCar>>({});

    const activeDriversRequestRef = useRef(0);

    const loadRaces = useCallback(async (preferredRaceId?: string, silent = false) => {
        if (!silent) {
            setLoadingRaces(true);
        }
        try {
            const page = await api.getRaces(0, 100);
            setRaces(page.content);
            setSelectedRaceId((prev) => {
                if (preferredRaceId && page.content.some((r) => r.raceId === preferredRaceId)) {
                    return preferredRaceId;
                }
                if (prev && page.content.some((r) => r.raceId === prev)) {
                    return prev;
                }
                return '';
            });
        } catch {
            if (!silent) {
                setRaces([]);
            }
        } finally {
            if (!silent) {
                setLoadingRaces(false);
            }
        }
    }, []);

    const loadRaceDriversAndCars = useCallback(
        async (raceId: string) => {
            const requestId = ++activeDriversRequestRef.current;
            if (!token || !raceId) {
                setDrivers([]);
                setAttachedCars({});
                setLoadingDrivers(false);
                return;
            }

            setLoadingDrivers(true);
            try {
                const [driversRes, savedCars] = await Promise.all([
                    api.getRaceDrivers(raceId, 0, 30),
                    api.getRaceCarImages(raceId).catch(() => []),
                ]);

                if (requestId !== activeDriversRequestRef.current) {
                    return;
                }

                setDrivers(driversRes.content);
                const restored: Record<number, AttachedDriverCar> = {};
                for (const item of savedCars) {
                    if (item.driverNumber != null && item.imageUrl) {
                        restored[item.driverNumber] = {
                            previewUrl: item.imageUrl,
                            team: item.team,
                            status: item.status === 'SUCCESS' ? 'SUCCESS' : 'FALLBACK',
                            carNumber: item.carNumber,
                            confidence: item.confidence,
                            summary: item.summary,
                            liveryColors: item.liveryColors,
                        };
                    }
                }
                setAttachedCars(restored);
            } catch {
                if (requestId === activeDriversRequestRef.current) {
                    setDrivers([]);
                    setAttachedCars({});
                }
            } finally {
                if (requestId === activeDriversRequestRef.current) {
                    setLoadingDrivers(false);
                }
            }
        },
        [token]
    );

    useEffect(() => {
        if (!token) {
            return;
        }
        void loadRaces();
    }, [token, loadRaces]);

    useEffect(() => {
        void loadRaceDriversAndCars(selectedRaceId);
    }, [selectedRaceId, loadRaceDriversAndCars]);

    const handleRaceImportCompleted = useCallback(
        async (raceId: string) => {
            if (raceId === selectedRaceId) {
                await loadRaceDriversAndCars(raceId);
            }
        },
        [selectedRaceId, loadRaceDriversAndCars]
    );

    const handleCarAttached = useCallback((driverNumber: number, data: AttachedDriverCar) => {
        setAttachedCars((prev) => ({
            ...prev,
            [driverNumber]: data,
        }));
    }, []);

    const resetRaceData = useCallback(() => {
        setRaces([]);
        setSelectedRaceId('');
        setDrivers([]);
        setAttachedCars({});
    }, []);

    return {
        races,
        selectedRaceId,
        setSelectedRaceId,
        drivers,
        loadingRaces,
        loadingDrivers,
        attachedCars,
        loadRaces,
        handleRaceImportCompleted,
        handleCarAttached,
        resetRaceData,
    };
}

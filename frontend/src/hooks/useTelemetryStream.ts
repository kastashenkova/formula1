import { Client } from '@stomp/stompjs';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { TelemetryChunk, TelemetryFrame } from '../types/telemetry';

const CHUNK_SIZE = 2000;
const PREFETCH_THRESHOLD = 25;
const BASE_TICK_MS = 250;

export function useTelemetryStream(raceId: string | null) {
    const [currentFrame, setCurrentFrame] = useState<TelemetryFrame | null>(null);
    const [connected, setConnected] = useState(false);
    const [paused, setPaused] = useState(false);
    const [speed, setSpeed] = useState(1);
    const [progress, setProgress] = useState({ loadedPages: 0, totalPages: 0 });

    const clientRef = useRef<Client | null>(null);
    const bufferRef = useRef<TelemetryFrame[]>([]);
    const lastDriverPositionsRef = useRef(new Map<string, TelemetryFrame['drivers'][number]>());
    const nextPageRef = useRef(0);
    const isLastPageRef = useRef(false);
    const inFlightRef = useRef(false);
    const globalFrameCounterRef = useRef(0);

    const requestPage = useCallback((targetRaceId: string, page: number) => {
        const client = clientRef.current;
        if (!client?.connected || inFlightRef.current || isLastPageRef.current) {
            return;
        }
        inFlightRef.current = true;
        client.publish({
            destination: `/app/races/${targetRaceId}/telemetry`,
            body: JSON.stringify({ page, size: CHUNK_SIZE }),
        });
    }, []);

    useEffect(() => {
        if (!raceId) {
            return;
        }

        bufferRef.current = [];
        lastDriverPositionsRef.current.clear();
        nextPageRef.current = 0;
        isLastPageRef.current = false;
        inFlightRef.current = false;
        globalFrameCounterRef.current = 0;
        setCurrentFrame(null);
        setPaused(false);
        setProgress({ loadedPages: 0, totalPages: 0 });

        const client = new Client({
            brokerURL: 'ws://localhost:8080/ws',
            reconnectDelay: 3000,
            onConnect: () => {
                setConnected(true);
                client.subscribe(`/user/queue/races/${raceId}/telemetry`, (message) => {
                    const chunk: TelemetryChunk = JSON.parse(message.body);
                    inFlightRef.current = false;
                    isLastPageRef.current = chunk.last;
                    nextPageRef.current = chunk.page + 1;

                    setProgress({
                        loadedPages: chunk.page + 1,
                        totalPages: chunk.totalPages,
                    });

                    const mergedFrames = chunk.frames.map((frame) => {
                        for (const driver of frame.drivers) {
                            lastDriverPositionsRef.current.set(driver.driverId, driver);
                        }
                        const index = globalFrameCounterRef.current++;
                        return {
                            ...frame,
                            frameIndex: index,
                            drivers: Array.from(lastDriverPositionsRef.current.values()),
                        };
                    });

                    bufferRef.current.push(...mergedFrames);
                });

                requestPage(raceId, 0);
            },
            onDisconnect: () => setConnected(false),
        });

        client.activate();
        clientRef.current = client;

        return () => {
            client.deactivate();
            clientRef.current = null;
            setConnected(false);
        };
    }, [raceId, requestPage]);

    useEffect(() => {
        if (!raceId || !connected || paused) {
            return;
        }

        const tickMs = Math.max(25, Math.round(BASE_TICK_MS / speed));
        const timer = window.setInterval(() => {
            if (
                bufferRef.current.length < PREFETCH_THRESHOLD &&
                !isLastPageRef.current &&
                !inFlightRef.current
            ) {
                requestPage(raceId, nextPageRef.current);
            }

            const nextFrame = bufferRef.current.shift();
            if (nextFrame) {
                setCurrentFrame(nextFrame);
            }
        }, tickMs);

        return () => window.clearInterval(timer);
    }, [raceId, connected, paused, speed, requestPage]);

    const restart = useCallback(() => {
        if (!raceId) {
            return;
        }
        bufferRef.current = [];
        lastDriverPositionsRef.current.clear();
        nextPageRef.current = 0;
        isLastPageRef.current = false;
        inFlightRef.current = false;
        globalFrameCounterRef.current = 0;
        setCurrentFrame(null);
        setPaused(false);
        requestPage(raceId, 0);
    }, [raceId, requestPage]);

    return {
        currentFrame,
        connected,
        paused,
        setPaused,
        speed,
        setSpeed,
        restart,
        progress,
    };
}

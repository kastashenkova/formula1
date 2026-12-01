import { useEffect, useRef, useState, useCallback } from 'react';
import { Client } from '@stomp/stompjs';
import type { TelemetryFrame, StreamAction } from '../types/telemetry';

export function useTelemetryStream(raceId: string | null) {
    const clientRef = useRef<Client | null>(null);
    const [connected, setConnected] = useState(false);
    const [frame, setFrame] = useState<TelemetryFrame | null>(null);

    useEffect(() => {
        if (!raceId) return;

        const client = new Client({
            brokerURL: 'ws://localhost:8080/ws',
            reconnectDelay: 3000,
            onConnect: () => {
                setConnected(true);
                client.subscribe(`/topic/races/${raceId}/telemetry`, (message) => {
                    const parsed: TelemetryFrame = JSON.parse(message.body);
                    setFrame(parsed);
                });
            },
            onDisconnect: () => setConnected(false),
        });

        client.activate();
        clientRef.current = client;

        return () => {
            client.deactivate();
            setConnected(false);
            setFrame(null);
        };
    }, [raceId]);

    const sendCommand = useCallback(
        (action: StreamAction, speed?: number) => {
            if (!clientRef.current?.connected || !raceId) return;
            clientRef.current.publish({
                destination: `/app/races/${raceId}/control`,
                body: JSON.stringify({ action, speed }),
            });
        },
        [raceId]
    );

    return { connected, frame, sendCommand };
}

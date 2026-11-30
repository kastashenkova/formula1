import { useState } from 'react';
import { useTelemetryStream } from './hooks/useTelemetryStream';

export function App() {
  const [raceId, setRaceId] = useState('');
  const { connected, frame, sendCommand } = useTelemetryStream(raceId || null);

  return (
    <div style={{ padding: 16, fontFamily: 'monospace' }}>
      <div>Status: {connected ? 'CONNECTED' : 'DISCONNECTED'}</div>

      <input
        placeholder="Paste raceId (UUID)"
        value={raceId}
        onChange={(e) => setRaceId(e.target.value.trim())}
        style={{ width: 320, marginRight: 8 }}
      />

      <button onClick={() => sendCommand('START', 1)} disabled={!connected}>
        Start
      </button>
      <button onClick={() => sendCommand('PAUSE')} disabled={!connected}>
        Pause
      </button>
      <button onClick={() => sendCommand('RESUME')} disabled={!connected}>
        Resume
      </button>
      <button onClick={() => sendCommand('SET_SPEED', 5)} disabled={!connected}>
        5x
      </button>
      <button onClick={() => sendCommand('STOP')} disabled={!connected}>
        Stop
      </button>

      {frame && (
        <pre>
          {JSON.stringify(
            {
              frame: `${frame.frameIndex + 1} / ${frame.totalFrames}`,
              timestamp: frame.timestamp,
              finished: frame.finished,
              driversCount: frame.drivers.length,
              firstDriver: frame.drivers[0],
            },
            null,
            2
          )}
        </pre>
      )}
    </div>
  );
}
import { useParams } from 'react-router-dom';
import { GameTable } from '../components/table/GameTable';
import { useAppStore } from '../store/useAppStore';
import { HomePage } from './HomePage';
import { LobbyPage } from './LobbyPage';

export function RoomPage() {
  const { code = '' } = useParams();
  const roomState = useAppStore((s) => s.roomState);
  const gameState = useAppStore((s) => s.gameState);
  const lastEvents = useAppStore((s) => s.lastEvents);
  const clockOffsetMs = useAppStore((s) => s.clockOffsetMs);
  const connectionStatus = useAppStore((s) => s.connectionStatus);
  const session = useAppStore((s) => s.session);
  const colorBlindMode = useAppStore((s) => s.colorBlindMode);
  const setColorBlindMode = useAppStore((s) => s.setColorBlindMode);
  const setAfk = useAppStore((s) => s.setAfk);

  // If we have a saved session for this room and are reconnecting, show quiet reconnecting state
  if (!roomState && session && session.code === code.toUpperCase()) {
    return (
      <main className="library-page">
        <div className="parchment-panel" style={{ textAlign: 'center', maxWidth: '380px' }}>
          <h2 style={{ margin: '0 0 8px', color: 'var(--accent-candle)' }}>Reconnecting</h2>
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            Restoring your seat in room {code.toUpperCase()}...
          </p>
        </div>
      </main>
    );
  }

  // Direct invite link (/room/KQ7F2) when not yet joined -> open join form prefilled
  if (!roomState || roomState.code !== code.toUpperCase()) {
    return <HomePage initialCode={code} />;
  }

  if (roomState.status === 'playing' && gameState) {
    return (
      <>
        {connectionStatus === 'reconnecting' && (
          <div
            role="status"
            style={{
              textAlign: 'center',
              padding: '6px',
              background: '#4a2a18',
              fontSize: '0.82rem',
            }}
          >
            Reconnecting to server...
          </div>
        )}
        <GameTable
          roomName={roomState.name}
          hostId={roomState.hostId}
          view={gameState.view}
          turnDeadline={gameState.turnDeadline}
          clockOffsetMs={clockOffsetMs}
          lastEvents={lastEvents}
          colorBlindMode={colorBlindMode}
          onToggleColorBlind={() => setColorBlindMode(!colorBlindMode)}
          onToggleAfk={(next) => void setAfk(next)}
        />
      </>
    );
  }

  return <LobbyPage room={roomState} />;
}

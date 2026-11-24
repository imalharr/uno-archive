import { useNavigate, useParams } from 'react-router-dom';
import { GameTable } from '../components/table/GameTable';
import { useAppStore } from '../store/useAppStore';
import { HomePage } from './HomePage';
import { LobbyPage } from './LobbyPage';

export function RoomPage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();

  const roomState = useAppStore((s) => s.roomState);
  const gameState = useAppStore((s) => s.gameState);
  const lastEvents = useAppStore((s) => s.lastEvents);
  const roundOver = useAppStore((s) => s.roundOver);
  const matchOver = useAppStore((s) => s.matchOver);
  const chatMessages = useAppStore((s) => s.chatMessages);
  const chatOpen = useAppStore((s) => s.chatOpen);
  const unreadChat = useAppStore((s) => s.unreadChat);
  const activeReactions = useAppStore((s) => s.activeReactions);
  const clockOffsetMs = useAppStore((s) => s.clockOffsetMs);
  const connectionStatus = useAppStore((s) => s.connectionStatus);
  const session = useAppStore((s) => s.session);
  const actionInFlight = useAppStore((s) => s.actionInFlight);
  const toastMessage = useAppStore((s) => s.toastMessage);
  const colorBlindMode = useAppStore((s) => s.colorBlindMode);
  const soundVolume = useAppStore((s) => s.soundVolume);
  const soundMuted = useAppStore((s) => s.soundMuted);
  const ambientSound = useAppStore((s) => s.ambientSound);
  const animationSpeed = useAppStore((s) => s.animationSpeed);

  const setColorBlindMode = useAppStore((s) => s.setColorBlindMode);
  const setSoundVolume = useAppStore((s) => s.setSoundVolume);
  const setSoundMuted = useAppStore((s) => s.setSoundMuted);
  const setAmbientSound = useAppStore((s) => s.setAmbientSound);
  const setAnimationSpeed = useAppStore((s) => s.setAnimationSpeed);
  const setChatOpen = useAppStore((s) => s.setChatOpen);
  const showToast = useAppStore((s) => s.showToast);
  const setAfk = useAppStore((s) => s.setAfk);
  const sendAction = useAppStore((s) => s.sendAction);
  const nextRound = useAppStore((s) => s.nextRound);
  const rematch = useAppStore((s) => s.rematch);
  const leaveRoom = useAppStore((s) => s.leaveRoom);
  const renameRoom = useAppStore((s) => s.renameRoom);
  const sendChat = useAppStore((s) => s.sendChat);
  const sendReaction = useAppStore((s) => s.sendReaction);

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
          roundOver={roundOver}
          matchOver={matchOver}
          chatMessages={chatMessages}
          chatOpen={chatOpen}
          unreadChat={unreadChat}
          activeReactions={activeReactions}
          actionInFlight={actionInFlight}
          toastMessage={toastMessage}
          colorBlindMode={colorBlindMode}
          soundVolume={soundVolume}
          soundMuted={soundMuted}
          ambientSound={ambientSound}
          animationSpeed={animationSpeed}
          onToggleColorBlind={() => setColorBlindMode(!colorBlindMode)}
          onSoundVolume={setSoundVolume}
          onSoundMuted={setSoundMuted}
          onAmbientSound={setAmbientSound}
          onAnimationSpeed={setAnimationSpeed}
          onToggleAfk={(next) => void setAfk(next)}
          onAction={sendAction}
          onNextRound={() => void nextRound()}
          onRematch={() => void rematch()}
          onLeave={() => {
            void leaveRoom().then(() => navigate('/'));
          }}
          onRenameRoom={(name) => void renameRoom(name)}
          onSetChatOpen={setChatOpen}
          onSendChat={sendChat}
          onSendReaction={sendReaction}
          onClearToast={() => showToast(null)}
        />
      </>
    );
  }

  return <LobbyPage room={roomState} />;
}

import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mode } from '@uno-archive/shared';
import { CardBack } from '../components/table/CardBack';
import { CARD_H, CARD_W } from '../components/table/Card';
import { SharedPatterns } from '../components/table/SceneParts';
import { loadLastName, useAppStore } from '../store/useAppStore';

const MODE_INFO: { id: Mode; title: string; subtitle: string }[] = [
  { id: 'classic', title: 'UNO Classic', subtitle: '108 cards, traditional rules' },
  { id: 'flip', title: 'UNO Flip', subtitle: 'Double-sided light & dark decks' },
  { id: 'nomercy', title: "Show 'Em No Mercy", subtitle: '168 cards, stacking & 25-card mercy' },
];

export function HomePage({ initialCode = '' }: { initialCode?: string }) {
  const navigate = useNavigate();
  const createRoom = useAppStore((s) => s.createRoom);
  const joinRoom = useAppStore((s) => s.joinRoom);
  const errorMessage = useAppStore((s) => s.errorMessage);
  const clearError = useAppStore((s) => s.clearError);

  const [tab, setTab] = useState<'create' | 'join'>(initialCode ? 'join' : 'create');
  const [playerName, setPlayerName] = useState(() => loadLastName());
  const [roomName, setRoomName] = useState('');
  const [mode, setMode] = useState<Mode>('classic');
  const [maxSeats, setMaxSeats] = useState(6);
  const [joinCode, setJoinCode] = useState(initialCode.toUpperCase());
  const [submitting, setSubmitting] = useState(false);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!playerName.trim()) return;
    setSubmitting(true);
    clearError();
    const res = await createRoom({
      playerName: playerName.trim(),
      roomName: roomName.trim() || undefined,
      mode,
      maxSeats,
    });
    setSubmitting(false);
    if (res.ok) {
      navigate(`/room/${res.code}`);
    }
  };

  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    if (!playerName.trim() || joinCode.trim().length !== 5) return;
    setSubmitting(true);
    clearError();
    const res = await joinRoom(joinCode.trim().toUpperCase(), playerName.trim());
    setSubmitting(false);
    if (res.ok) {
      navigate(`/room/${res.code}`);
    }
  };

  return (
    <main className="library-page">
      <div className="parchment-panel" style={{ width: '100%', maxWidth: '520px' }}>
        <header style={{ textAlign: 'center', marginBottom: '18px' }}>
          <h1 style={{ margin: '0 0 6px', fontSize: '1.8rem', color: 'var(--accent-candle)' }}>
            UNO Archive
          </h1>
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            Private candlelit tables for Classic, Flip, and No Mercy.
          </p>
        </header>

        <div style={{ display: 'flex', gap: '8px', marginBottom: '18px' }}>
          <button
            type="button"
            className={`btn ${tab === 'create' ? 'btn-primary' : ''}`}
            style={{ flex: 1 }}
            onClick={() => {
              clearError();
              setTab('create');
            }}
          >
            Create a room
          </button>
          <button
            type="button"
            className={`btn ${tab === 'join' ? 'btn-primary' : ''}`}
            style={{ flex: 1 }}
            onClick={() => {
              clearError();
              setTab('join');
            }}
          >
            Join by code
          </button>
        </div>

        {errorMessage && (
          <div className="error-banner" role="alert" style={{ marginBottom: '14px' }}>
            {errorMessage}
          </div>
        )}

        {tab === 'create' ? (
          <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label className="field-label" htmlFor="create-name">Your name</label>
              <input
                id="create-name"
                className="field-input"
                maxLength={16}
                required
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Enter display name"
              />
            </div>

            <div>
              <label className="field-label" htmlFor="room-name">Room name (optional, max 24)</label>
              <input
                id="room-name"
                className="field-input"
                maxLength={24}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="Untitled room"
              />
            </div>

            <div>
              <span className="field-label">Mode</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                {MODE_INFO.map((m) => {
                  const active = mode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMode(m.id)}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        padding: '10px 6px',
                        borderRadius: '5px',
                        border: active ? '1.5px solid var(--accent-candle)' : '1px solid var(--border-wood)',
                        background: active ? 'rgba(108, 39, 31, 0.35)' : '#140e0a',
                        cursor: 'pointer',
                        textAlign: 'center',
                      }}
                    >
                      <svg width={56} height={74} viewBox={`-6 -6 ${CARD_W + 12} ${CARD_H + 12}`}>
                        <SharedPatterns />
                        <CardBack mode={m.id} x={-4} y={2} rotation={-6} scale={0.9} />
                        <CardBack mode={m.id} x={4} y={0} rotation={5} scale={0.9} />
                      </svg>
                      <span style={{ fontSize: '0.82rem', fontWeight: 600, marginTop: '6px' }}>
                        {m.title}
                      </span>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {m.subtitle}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="field-label" htmlFor="max-seats">
                Seats: {maxSeats}
              </label>
              <input
                id="max-seats"
                type="range"
                min={2}
                max={10}
                value={maxSeats}
                onChange={(e) => setMaxSeats(Number(e.target.value))}
                style={{ width: '100%' }}
              />
            </div>

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Creating room...' : 'Create room'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleJoin} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label className="field-label" htmlFor="join-code">Room code</label>
              <input
                id="join-code"
                className="field-input"
                maxLength={5}
                required
                value={joinCode}
                onChange={(e) =>
                  setJoinCode(
                    e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, '')
                      .replace(/[0O1IL]/g, ''),
                  )
                }
                placeholder="KQ7F2"
                style={{ letterSpacing: '0.18em', fontWeight: 600 }}
              />
            </div>

            <div>
              <label className="field-label" htmlFor="join-name">Your name</label>
              <input
                id="join-name"
                className="field-input"
                maxLength={16}
                required
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Enter display name"
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || joinCode.length !== 5}
            >
              {submitting ? 'Joining...' : 'Join room'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}

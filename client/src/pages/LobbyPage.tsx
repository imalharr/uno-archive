import { useState } from 'react';
import { Mode, RoomStatePayload, Settings } from '@uno-archive/shared';
import { computeOpponentPositions, getSceneSkin } from '../components/table/layout';
import { Plaque, Seat, SharedPatterns } from '../components/table/SceneParts';
import { useAppStore } from '../store/useAppStore';

export function LobbyPage({ room }: { room: RoomStatePayload }) {
  const session = useAppStore((s) => s.session);
  const notices = useAppStore((s) => s.notices);
  const errorMessage = useAppStore((s) => s.errorMessage);
  const renameRoom = useAppStore((s) => s.renameRoom);
  const setMode = useAppStore((s) => s.setMode);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setBots = useAppStore((s) => s.setBots);
  const kickPlayer = useAppStore((s) => s.kickPlayer);
  const startGame = useAppStore((s) => s.startGame);
  const leaveRoom = useAppStore((s) => s.leaveRoom);

  const isHost = session?.playerId === room.hostId;
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(room.name);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  const humanCount = room.seats.filter((s) => !s.isBot).length;
  const maxBots = Math.max(0, room.maxSeats - humanCount);
  const isNoMercy = room.mode === 'nomercy';
  const skin = getSceneSkin(room.mode, 'light');
  const seatPositions = computeOpponentPositions(room.seats.length, 'landscape');

  const copyText = async (text: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const saveRename = async () => {
    await renameRoom(draftName);
    setEditingName(false);
  };

  const patchSetting = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    if (!isHost) return;
    void updateSettings({ [key]: value });
  };

  return (
    <main className="library-page" style={{ justifyContent: 'flex-start', paddingTop: '20px' }}>
      <div style={{ width: '100%', maxWidth: '920px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Header plaque + code + invite actions */}
        <div className="parchment-panel" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
          <div>
            {editingName && isHost ? (
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <input
                  className="field-input"
                  maxLength={24}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  style={{ width: '220px' }}
                />
                <button type="button" className="btn btn-primary btn-small" onClick={saveRename}>
                  Save
                </button>
                <button type="button" className="btn btn-small" onClick={() => setEditingName(false)}>
                  Cancel
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <h1 style={{ margin: 0, fontSize: '1.35rem', color: 'var(--accent-candle)' }}>
                  {room.name}
                </h1>
                {isHost && (
                  <button
                    type="button"
                    className="btn btn-small"
                    onClick={() => {
                      setDraftName(room.name);
                      setEditingName(true);
                    }}
                  >
                    Rename
                  </button>
                )}
              </div>
            )}
            <div style={{ marginTop: '6px', fontSize: '0.88rem', color: 'var(--text-muted)' }}>
              Room code: <strong style={{ color: 'var(--text-parchment)', letterSpacing: '0.14em' }}>{room.code}</strong>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button type="button" className="btn btn-small" onClick={() => void copyText(room.code, 'code')}>
              {copied === 'code' ? 'Code copied' : 'Copy code'}
            </button>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => void copyText(`${window.location.origin}/room/${room.code}`, 'link')}
            >
              {copied === 'link' ? 'Link copied' : 'Copy invite link'}
            </button>
            <button type="button" className="btn btn-small" onClick={() => void leaveRoom()}>
              Leave room
            </button>
          </div>
        </div>

        {errorMessage && (
          <div className="error-banner" role="alert">
            {errorMessage}
          </div>
        )}

        {/* Curved seats preview */}
        <div className="parchment-panel" style={{ padding: '12px' }}>
          <svg viewBox="0 0 680 260" style={{ width: '100%', maxHeight: '240px', display: 'block' }}>
            <SharedPatterns />
            <Plaque roomName={room.name} viewport="landscape" />
            {room.seats.map((seat, i) => {
              const pos = seatPositions[i] ?? { x: 340, y: 150 };
              return (
                <Seat
                  key={seat.id}
                  player={{
                    id: seat.id,
                    name: seat.name,
                    cardCount: 0,
                    isBot: seat.isBot,
                    afk: seat.afk,
                    eliminated: false,
                    connected: seat.connected,
                  }}
                  x={pos.x}
                  y={pos.y - 30}
                  mode={room.mode}
                  side="light"
                  isCurrentTurn={false}
                  isHost={seat.isHost}
                  countdownProgress={null}
                  skin={skin}
                />
              );
            })}
          </svg>

          {/* Seat management list (kick for host) */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '8px' }}>
            {room.seats.map((seat) => (
              <div
                key={seat.id}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '5px 10px',
                  borderRadius: '4px',
                  border: '1px solid var(--border-wood)',
                  background: '#140e0a',
                  fontSize: '0.82rem',
                }}
              >
                <span>{seat.name}</span>
                {seat.isHost && <span style={{ color: 'var(--accent-candle)' }}>Host</span>}
                {seat.isBot && (
                  <span style={{ color: 'var(--text-muted)' }}>
                    Bot ({room.settings.botDifficulty})
                  </span>
                )}
                {!seat.connected && !seat.isBot && <span style={{ color: '#d9776c' }}>Offline</span>}
                {isHost && !seat.isHost && !seat.isBot && (
                  <button
                    type="button"
                    className="btn btn-small"
                    style={{ padding: '2px 6px', fontSize: '0.74rem' }}
                    onClick={() => void kickPlayer(seat.id)}
                  >
                    Kick
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Settings & Host controls */}
        <div className="parchment-panel" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h2 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--accent-candle)' }}>Table setup</h2>

            <div>
              <span className="field-label">Game mode</span>
              <div style={{ display: 'flex', gap: '6px' }}>
                {(['classic', 'flip', 'nomercy'] as Mode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={!isHost}
                    className={`btn btn-small ${room.mode === m ? 'btn-primary' : ''}`}
                    onClick={() => void setMode(m)}
                  >
                    {m === 'classic' ? 'Classic' : m === 'flip' ? 'Flip' : 'No Mercy'}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Seats ({room.seats.length} / {room.maxSeats})</span>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className="btn btn-small"
                  disabled={!isHost || room.maxSeats <= Math.max(2, humanCount)}
                  onClick={() => void updateSettings(undefined, room.maxSeats - 1)}
                >
                  -
                </button>
                <button
                  type="button"
                  className="btn btn-small"
                  disabled={!isHost || room.maxSeats >= 10}
                  onClick={() => void updateSettings(undefined, room.maxSeats + 1)}
                >
                  +
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Bots ({room.botCount} / {maxBots} free)</span>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className="btn btn-small"
                  disabled={!isHost || room.botCount <= 0}
                  onClick={() => void setBots(room.botCount - 1)}
                >
                  -
                </button>
                <button
                  type="button"
                  className="btn btn-small"
                  disabled={!isHost || room.botCount >= maxBots}
                  onClick={() => void setBots(room.botCount + 1)}
                >
                  +
                </button>
              </div>
            </div>

            <div style={{ marginTop: '8px' }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%' }}
                disabled={!isHost || room.seats.length < 2}
                onClick={() => void startGame()}
              >
                {!isHost
                  ? 'Waiting for host to start'
                  : room.seats.length < 2
                    ? 'Need at least 2 players (or add a bot)'
                    : 'Start game'}
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.86rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--accent-candle)' }}>House rules</h2>

            <label style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
              <span>Starting hand (cards dealt)</span>
              <input
                type="number"
                min={1}
                max={15}
                disabled={!isHost}
                value={room.settings.startingHand}
                onChange={(e) => patchSetting('startingHand', Number(e.target.value))}
                className="field-input"
                style={{ width: '74px', padding: '4px 6px' }}
              />
            </label>

            <label style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
              <span>Target score (0 = single round)</span>
              <input
                type="number"
                min={0}
                max={5000}
                step={50}
                disabled={!isHost}
                value={room.settings.targetScore}
                onChange={(e) => patchSetting('targetScore', Number(e.target.value))}
                className="field-input"
                style={{ width: '84px', padding: '4px 6px' }}
              />
            </label>

            <label style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
              <span>Turn timer seconds (0 = off)</span>
              <input
                type="number"
                min={0}
                max={300}
                step={5}
                disabled={!isHost}
                value={room.settings.turnTimerSeconds}
                onChange={(e) => patchSetting('turnTimerSeconds', Number(e.target.value))}
                className="field-input"
                style={{ width: '74px', padding: '4px 6px' }}
              />
            </label>

            <label style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
              <span>UNO catch penalty (cards)</span>
              <input
                type="number"
                min={1}
                max={10}
                disabled={!isHost}
                value={room.settings.unoPenalty}
                onChange={(e) => patchSetting('unoPenalty', Number(e.target.value))}
                className="field-input"
                style={{ width: '74px', padding: '4px 6px' }}
              />
            </label>

            <label style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
              <span>Stacking draw cards</span>
              <select
                disabled={!isHost}
                value={room.settings.stacking}
                onChange={(e) => patchSetting('stacking', e.target.value as Settings['stacking'])}
                className="field-input"
                style={{ width: '140px', padding: '4px 6px' }}
              >
                <option value="off">Off</option>
                <option value="equalOrHigher">Equal or higher</option>
                <option value="any">Any draw card</option>
              </select>
            </label>

            <label style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
              <span>Jump-in (play exact match out of turn)</span>
              <input
                type="checkbox"
                disabled={!isHost}
                checked={room.settings.jumpIn}
                onChange={(e) => patchSetting('jumpIn', e.target.checked)}
              />
            </label>

            <label style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
              <span>
                7-0 swap &amp; pass {isNoMercy && <em style={{ color: 'var(--text-muted)' }}>(forced in No Mercy)</em>}
              </span>
              <input
                type="checkbox"
                disabled={!isHost || isNoMercy}
                checked={room.settings.sevenZero}
                onChange={(e) => patchSetting('sevenZero', e.target.checked)}
              />
            </label>

            <label style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
              <span>
                Draw until playable {isNoMercy && <em style={{ color: 'var(--text-muted)' }}>(forced in No Mercy)</em>}
              </span>
              <input
                type="checkbox"
                disabled={!isHost || isNoMercy}
                checked={room.settings.drawUntilPlayable}
                onChange={(e) => patchSetting('drawUntilPlayable', e.target.checked)}
              />
            </label>

            <label style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
              <span>Force play drawn card</span>
              <input
                type="checkbox"
                disabled={!isHost}
                checked={room.settings.forcePlayDrawn}
                onChange={(e) => patchSetting('forcePlayDrawn', e.target.checked)}
              />
            </label>

            <label style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
              <span>Wild Draw Four / Color challenge</span>
              <input
                type="checkbox"
                disabled={!isHost}
                checked={room.settings.challengeEnabled}
                onChange={(e) => patchSetting('challengeEnabled', e.target.checked)}
              />
            </label>

            <label style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center' }}>
              <span>
                Bot difficulty{' '}
                <em style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>
                  ({room.settings.botDifficulty === 'easy'
                    ? 'casual & forgetful'
                    : room.settings.botDifficulty === 'hard'
                      ? 'tracks colours & challenges'
                      : 'solid all-round play'})
                </em>
              </span>
              <select
                disabled={!isHost}
                value={room.settings.botDifficulty}
                onChange={(e) => patchSetting('botDifficulty', e.target.value as Settings['botDifficulty'])}
                className="field-input"
                style={{ width: '110px', padding: '4px 6px' }}
              >
                <option value="easy">Easy</option>
                <option value="normal">Normal</option>
                <option value="hard">Hard</option>
              </select>
            </label>

            <label style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
              <span>Bot reactions (throttled glyphs)</span>
              <input
                type="checkbox"
                disabled={!isHost}
                checked={room.settings.botReactions}
                onChange={(e) => patchSetting('botReactions', e.target.checked)}
              />
            </label>

            {isNoMercy && (
              <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                Mercy elimination limit: {room.settings.mercyLimit} cards (forced in No Mercy).
              </div>
            )}
          </div>
        </div>

        {/* Unobtrusive notice log */}
        {notices.length > 0 && (
          <div className="parchment-panel" style={{ padding: '10px 14px', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            {notices.slice(-5).map((n, idx) => (
              <div key={`${n.timestamp}-${idx}`}>
                {n.playerName}: {n.kind}
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

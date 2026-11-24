import { useEffect, useState } from 'react';
import {
  ActiveColor,
  DARK_COLORS,
  GameView,
  LIGHT_COLORS,
  MatchOverPayload,
  RoundOverPayload,
} from '@uno-archive/shared';
import { AnimationSpeed } from '../../services/animationQueue';

const COLOR_HEX: Record<ActiveColor, string> = {
  red: '#c6362c',
  yellow: '#d8a627',
  green: '#2d7a47',
  blue: '#265c96',
  pink: '#b8357b',
  teal: '#1b7f79',
  orange: '#cf6420',
  purple: '#643294',
};

const COLOR_SHAPE: Record<ActiveColor, string> = {
  red: '●',
  pink: '●',
  yellow: '▲',
  orange: '▲',
  green: '■',
  teal: '■',
  blue: '◆',
  purple: '◆',
};

export function WildColorPicker({
  mode,
  side,
  colorBlindMode,
  disabled,
  onPick,
}: {
  mode: GameView['mode'];
  side: GameView['currentSide'];
  colorBlindMode: boolean;
  disabled: boolean;
  onPick: (color: ActiveColor) => void;
}) {
  const colors: readonly ActiveColor[] =
    mode === 'flip' && side === 'dark' ? DARK_COLORS : LIGHT_COLORS;

  return (
    <div
      role="dialog"
      aria-label="Choose a colour"
      className="parchment-panel"
      style={{
        position: 'fixed',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        zIndex: 40,
        textAlign: 'center',
        minWidth: '250px',
      }}
    >
      <h3 style={{ margin: '0 0 12px', color: 'var(--accent-candle)', fontSize: '1.05rem' }}>
        Choose a colour
      </h3>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
        {colors.map((c) => (
          <button
            key={c}
            type="button"
            disabled={disabled}
            onClick={() => onPick(c)}
            className="btn"
            style={{
              background: COLOR_HEX[c],
              borderColor: '#f2e5ce',
              color: '#fff',
              fontWeight: 600,
              padding: '14px 12px',
            }}
          >
            {colorBlindMode && <span aria-hidden="true">{COLOR_SHAPE[c]}</span>}
            <span>{c.charAt(0).toUpperCase() + c.slice(1)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function ChallengeDialog({
  view,
  disabled,
  onChallenge,
  onAccept,
}: {
  view: GameView;
  disabled: boolean;
  onChallenge: () => void;
  onAccept: () => void;
}) {
  const ch = view.pendingChallenge;
  if (!ch) return null;
  const offenderName = view.players.find((p) => p.id === ch.offenderId)?.name ?? 'Opponent';
  const isWildDrawColor = ch.cardKind === 'wildDrawColor';
  const riskText = isWildDrawColor
    ? `If ${offenderName} held a matching colour, they draw until ${ch.chosenColor}. If not, you draw until ${ch.chosenColor} plus 2 extra.`
    : `If ${offenderName} held a matching colour, they draw ${ch.drawCount}. If not, you draw ${ch.drawCount + 2}.`;

  return (
    <div
      role="dialog"
      aria-label="Challenge window"
      className="parchment-panel"
      style={{
        position: 'fixed',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        zIndex: 40,
        maxWidth: '360px',
        textAlign: 'center',
      }}
    >
      <h3 style={{ margin: '0 0 8px', color: 'var(--accent-candle)' }}>
        Challenge {offenderName}?
      </h3>
      <p style={{ margin: '0 0 14px', fontSize: '0.88rem', color: 'var(--text-muted)' }}>
        {riskText}
      </p>
      <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
        <button type="button" className="btn btn-primary" disabled={disabled} onClick={onChallenge}>
          Challenge
        </button>
        <button type="button" className="btn" disabled={disabled} onClick={onAccept}>
          Accept penalty
        </button>
      </div>
    </div>
  );
}

export function SwapTargetDialog({
  view,
  disabled,
  onSelect,
}: {
  view: GameView;
  disabled: boolean;
  onSelect: (targetId: string) => void;
}) {
  const targets = view.players.filter((p) => !p.eliminated && p.id !== view.viewerId);

  return (
    <div
      role="dialog"
      aria-label="Choose a player to swap hands with"
      className="parchment-panel"
      style={{
        position: 'fixed',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        zIndex: 40,
        minWidth: '280px',
        textAlign: 'center',
      }}
    >
      <h3 style={{ margin: '0 0 10px', color: 'var(--accent-candle)' }}>
        Swap hands with
      </h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {targets.map((p) => (
          <button
            key={p.id}
            type="button"
            className="btn"
            disabled={disabled}
            onClick={() => onSelect(p.id)}
            style={{ justifyContent: 'space-between' }}
          >
            <span>{p.name}</span>
            <span style={{ color: 'var(--text-muted)' }}>{p.cardCount} cards</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function ScoreboardOverlay({
  view,
  roundOver,
  matchOver,
  isHost,
  clockOffsetMs,
  onNextRound,
  onRematch,
  onClose,
}: {
  view: GameView;
  roundOver: RoundOverPayload | null;
  matchOver: MatchOverPayload | null;
  isHost: boolean;
  clockOffsetMs: number;
  onNextRound?: () => void;
  onRematch?: () => void;
  onClose?: () => void;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!roundOver?.nextRoundDeadline) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 300);
    return () => window.clearInterval(id);
  }, [roundOver?.nextRoundDeadline]);

  const sorted = view.players
    .slice()
    .sort((a, b) => (view.scores[b.id] ?? 0) - (view.scores[a.id] ?? 0));

  const lastRound = view.roundHistory[view.roundHistory.length - 1];
  const winnerId = matchOver?.winnerId ?? roundOver?.winnerId ?? view.matchWinnerId ?? view.roundWinnerId;
  const winnerName = view.players.find((p) => p.id === winnerId)?.name ?? 'Winner';

  const autoSec =
    roundOver?.nextRoundDeadline
      ? Math.max(0, Math.ceil((roundOver.nextRoundDeadline - (nowMs + clockOffsetMs)) / 1000))
      : null;

  const isMatch = Boolean(matchOver || view.phase === 'matchOver');
  const isRound = Boolean(roundOver || view.phase === 'roundOver');

  return (
    <div
      role="dialog"
      aria-label="Scoreboard"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(8, 5, 3, 0.78)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 45,
        padding: '16px',
      }}
    >
      <div className="parchment-panel" style={{ width: '100%', maxWidth: '440px' }}>
        <h2 style={{ margin: '0 0 6px', color: 'var(--accent-candle)', textAlign: 'center' }}>
          {isMatch
            ? `${winnerName} wins the match`
            : isRound
              ? `${winnerName} wins round ${view.roundNumber}`
              : 'Scoreboard'}
        </h2>
        <p style={{ margin: '0 0 14px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.86rem' }}>
          {view.settings.targetScore > 0
            ? `Playing to ${view.settings.targetScore} points`
            : 'Single round match'}
          {isRound && lastRound && ` · +${lastRound.pointsAwarded} pts this round`}
        </p>

        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem', marginBottom: '16px' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border-wood)', color: 'var(--text-muted)' }}>
              <th style={{ textAlign: 'left', padding: '6px 4px' }}>Player</th>
              <th style={{ textAlign: 'right', padding: '6px 4px' }}>Total</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((p) => (
              <tr key={p.id} style={{ borderBottom: '1px solid rgba(74, 53, 36, 0.4)' }}>
                <td style={{ padding: '7px 4px' }}>
                  {p.name}
                  {p.id === winnerId && (isRound || isMatch) && (
                    <span style={{ marginLeft: '6px', color: 'var(--accent-candle)', fontSize: '0.78rem' }}>
                      Winner
                    </span>
                  )}
                </td>
                <td style={{ textAlign: 'right', padding: '7px 4px', fontWeight: 600 }}>
                  {view.scores[p.id] ?? 0}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {isMatch && isHost && onRematch && (
            <button type="button" className="btn btn-primary" onClick={onRematch}>
              Rematch (return to lobby)
            </button>
          )}
          {isRound && !isMatch && isHost && onNextRound && (
            <button type="button" className="btn btn-primary" onClick={onNextRound}>
              Next round{autoSec !== null ? ` (${autoSec}s)` : ''}
            </button>
          )}
          {isRound && !isMatch && !isHost && autoSec !== null && (
            <span style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>
              Next round starting in {autoSec}s...
            </span>
          )}
          {onClose && !isRound && !isMatch && (
            <button type="button" className="btn" onClick={onClose}>
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function LeaveConfirmDialog({
  onGoAfk,
  onConfirmLeave,
  onCancel,
}: {
  onGoAfk: () => void;
  onConfirmLeave: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-label="Leave table"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(8, 5, 3, 0.78)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 50,
        padding: '16px',
      }}
    >
      <div className="parchment-panel" style={{ maxWidth: '380px', width: '100%' }}>
        <h3 style={{ margin: '0 0 8px', color: 'var(--accent-candle)' }}>Leave the table?</h3>
        <p style={{ margin: '0 0 14px', fontSize: '0.88rem', color: 'var(--text-muted)' }}>
          Your seat stays in the game on autopilot until the match ends. If you are just stepping
          away, you can toggle AFK instead.
        </p>
        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-small" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn btn-small" onClick={onGoAfk}>
            Go AFK instead
          </button>
          <button type="button" className="btn btn-primary btn-small" onClick={onConfirmLeave}>
            Leave room
          </button>
        </div>
      </div>
    </div>
  );
}

export function ClientSettingsMenu({
  colorBlindMode,
  soundVolume,
  soundMuted,
  ambientSound,
  animationSpeed,
  onColorBlind,
  onVolume,
  onMuted,
  onAmbient,
  onSpeed,
  onClose,
}: {
  colorBlindMode: boolean;
  soundVolume: number;
  soundMuted: boolean;
  ambientSound: boolean;
  animationSpeed: AnimationSpeed;
  onColorBlind: (v: boolean) => void;
  onVolume: (v: number) => void;
  onMuted: (v: boolean) => void;
  onAmbient: (v: boolean) => void;
  onSpeed: (v: AnimationSpeed) => void;
  onClose: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-label="Table settings"
      className="parchment-panel"
      style={{
        position: 'fixed',
        top: 52,
        right: 12,
        zIndex: 50,
        width: '280px',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        fontSize: '0.86rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong className="font-serif" style={{ color: 'var(--accent-candle)' }}>
          Settings
        </strong>
        <button type="button" className="btn btn-small" onClick={onClose}>
          Close
        </button>
      </div>

      <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>Colour-blind marks</span>
        <input type="checkbox" checked={colorBlindMode} onChange={(e) => onColorBlind(e.target.checked)} />
      </label>

      <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>Mute sound</span>
        <input type="checkbox" checked={soundMuted} onChange={(e) => onMuted(e.target.checked)} />
      </label>

      <label>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>Volume</span>
          <span>{Math.round(soundVolume * 100)}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={soundVolume}
          onChange={(e) => onVolume(Number(e.target.value))}
          style={{ width: '100%' }}
        />
      </label>

      <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>Ambient hearth crackle</span>
        <input type="checkbox" checked={ambientSound} onChange={(e) => onAmbient(e.target.checked)} />
      </label>

      <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>Animation speed</span>
        <select
          value={animationSpeed}
          onChange={(e) => onSpeed(e.target.value as AnimationSpeed)}
          className="field-input"
          style={{ width: '110px', padding: '4px 6px', fontSize: '0.82rem' }}
        >
          <option value="normal">Normal</option>
          <option value="fast">Fast</option>
          <option value="off">Off</option>
        </select>
      </label>
    </div>
  );
}

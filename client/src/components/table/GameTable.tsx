import { useEffect, useMemo, useState } from 'react';
import {
  GameEvent,
  GameView,
  getLegalCardIdsFromView,
} from '@uno-archive/shared';
import { Hand } from './Hand';
import { computeOpponentPositions, getSceneSkin, ViewportMode } from './layout';
import {
  Backdrop,
  Candles,
  CenterPiles,
  DirectionArrow,
  Plaque,
  Seat,
  SharedPatterns,
  TableSurface,
} from './SceneParts';

export interface GameTableProps {
  roomName: string;
  hostId: string | null;
  view: GameView;
  turnDeadline: number | null;
  clockOffsetMs: number;
  lastEvents?: GameEvent[];
  colorBlindMode: boolean;
  onToggleColorBlind: () => void;
  onToggleAfk?: (nextAfk: boolean) => void;
  forcedViewport?: ViewportMode;
}

function useViewportMode(forced?: ViewportMode): ViewportMode {
  const [mode, setMode] = useState<ViewportMode>(() => {
    if (forced) return forced;
    if (typeof window === 'undefined') return 'landscape';
    return window.innerWidth < window.innerHeight || window.innerWidth < 680
      ? 'portrait'
      : 'landscape';
  });

  useEffect(() => {
    if (forced) {
      setMode(forced);
      return;
    }
    const update = () => {
      setMode(
        window.innerWidth < window.innerHeight || window.innerWidth < 680
          ? 'portrait'
          : 'landscape',
      );
    };
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [forced]);

  return mode;
}

function getPhaseBanner(view: GameView): string | null {
  switch (view.phase) {
    case 'chooseColor': {
      const chooser = view.players.find((p) => p.id === view.pendingColorChoicePlayerId)?.name ?? 'A player';
      return `${chooser} is choosing a colour`;
    }
    case 'challengeWindow': {
      const challenger = view.players.find((p) => p.id === view.pendingChallenge?.challengerId)?.name ?? 'A player';
      return `Challenge window open for ${challenger}`;
    }
    case 'chooseSwapTarget': {
      const swapper = view.players.find((p) => p.id === view.pendingSwapPlayerId)?.name ?? 'A player';
      return `${swapper} is choosing a hand to swap with`;
    }
    case 'roundOver': {
      const winner = view.players.find((p) => p.id === view.roundWinnerId)?.name ?? 'Winner';
      return `Round ${view.roundNumber} complete — ${winner} wins the round`;
    }
    case 'matchOver': {
      const winner = view.players.find((p) => p.id === view.matchWinnerId)?.name ?? 'Winner';
      return `Match complete — ${winner} wins`;
    }
    default:
      return null;
  }
}

export function GameTable({
  roomName,
  hostId,
  view,
  turnDeadline,
  clockOffsetMs,
  lastEvents = [],
  colorBlindMode,
  onToggleColorBlind,
  onToggleAfk,
  forcedViewport,
}: GameTableProps) {
  const viewport = useViewportMode(forcedViewport);
  const isPortrait = viewport === 'portrait';
  const width = isPortrait ? 390 : 680;
  const height = isPortrait ? 500 : 470;
  const skin = getSceneSkin(view.mode, view.currentSide);

  // Live countdown tick
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!turnDeadline) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [turnDeadline]);

  // Flip animation trigger
  const [flipAnimating, setFlipAnimating] = useState(false);
  useEffect(() => {
    if (lastEvents.some((e) => e.type === 'sideFlipped')) {
      setFlipAnimating(true);
      const t = window.setTimeout(() => setFlipAnimating(false), 450);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [lastEvents]);

  const remainingSec = useMemo(() => {
    if (!turnDeadline) return null;
    const serverNow = nowMs + clockOffsetMs;
    return Math.max(0, Math.ceil((turnDeadline - serverNow) / 1000));
  }, [turnDeadline, nowMs, clockOffsetMs]);

  const countdownProgress = useMemo(() => {
    if (!turnDeadline || view.settings.turnTimerSeconds <= 0) return null;
    const serverNow = nowMs + clockOffsetMs;
    const remMs = Math.max(0, turnDeadline - serverNow);
    return remMs / (view.settings.turnTimerSeconds * 1000);
  }, [turnDeadline, nowMs, clockOffsetMs, view.settings.turnTimerSeconds]);

  // Rotate players so local player is at bottom, opponents ordered around the curve
  const viewerIdx = Math.max(
    0,
    view.players.findIndex((p) => p.id === view.viewerId),
  );
  const localPlayer = view.players[viewerIdx];
  const opponents = useMemo(() => {
    const ordered = [];
    for (let i = 1; i < view.players.length; i++) {
      ordered.push(view.players[(viewerIdx + i) % view.players.length]!);
    }
    return ordered;
  }, [view.players, viewerIdx]);

  const opponentPositions = useMemo(
    () => computeOpponentPositions(opponents.length, viewport),
    [opponents.length, viewport],
  );

  const legalCardIds = useMemo(() => new Set(getLegalCardIdsFromView(view)), [view]);
  const banner = getPhaseBanner(view);

  return (
    <div
      className="table-scene-root"
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: '#0e0a07',
        overflowX: 'hidden',
      }}
    >
      {/* Top quiet utility bar: turn timer, AFK toggle, colour-blind toggle */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          padding: '8px 14px',
          background: 'rgba(18, 12, 8, 0.92)',
          borderBottom: '1px solid var(--border-wood)',
          fontSize: '0.84rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span className="font-serif" style={{ color: 'var(--accent-candle)' }}>
            Round {view.roundNumber}
          </span>
          <span style={{ color: 'var(--text-muted)' }}>
            {view.settings.turnTimerSeconds > 0
              ? remainingSec !== null
                ? `Turn timer: ${remainingSec}s`
                : `Turn timer: ${view.settings.turnTimerSeconds}s`
              : 'Turn timer: off'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            className="btn btn-small"
            onClick={onToggleColorBlind}
            aria-pressed={colorBlindMode}
          >
            {colorBlindMode ? 'Colour-blind marks: on' : 'Colour-blind marks: off'}
          </button>
          {onToggleAfk && localPlayer && (
            <button
              type="button"
              className={`btn btn-small ${localPlayer.afk ? 'btn-primary' : ''}`}
              onClick={() => onToggleAfk(!localPlayer.afk)}
              aria-pressed={localPlayer.afk}
            >
              {localPlayer.afk ? 'AFK autopilot: on' : "I'm AFK"}
            </button>
          )}
        </div>
      </div>

      {/* Quiet banner for non-play phases */}
      {banner && (
        <div
          role="status"
          style={{
            textAlign: 'center',
            padding: '8px 14px',
            background: 'rgba(34, 22, 14, 0.94)',
            borderBottom: '1px solid var(--border-gold)',
            color: 'var(--text-parchment)',
            fontSize: '0.9rem',
          }}
        >
          {banner}
          {(view.phase === 'roundOver' || view.phase === 'matchOver') && (
            <span style={{ marginLeft: '12px', color: 'var(--text-muted)' }}>
              {view.players.map((p) => `${p.name}: ${view.scores[p.id] ?? 0}`).join(' · ')}
            </span>
          )}
        </div>
      )}

      {/* Main SVG table scene */}
      <div style={{ flex: '1 1 auto', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '4px' }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{
            width: '100%',
            maxWidth: isPortrait ? '430px' : '980px',
            maxHeight: isPortrait ? '64dvh' : '68dvh',
            display: 'block',
          }}
          aria-label={`UNO Archive table for ${roomName}`}
        >
          <SharedPatterns />
          <Backdrop width={width} height={height} skin={skin} />
          <TableSurface viewport={viewport} skin={skin} />
          <Candles viewport={viewport} skin={skin} />
          <DirectionArrow direction={view.direction} viewport={viewport} skin={skin} />
          <Plaque roomName={roomName} viewport={viewport} />

          {opponents.map((opp, i) => {
            const pos = opponentPositions[i]!;
            return (
              <Seat
                key={opp.id}
                player={opp}
                x={pos.x}
                y={pos.y}
                mode={view.mode}
                side={view.currentSide}
                isCurrentTurn={view.currentPlayerId === opp.id}
                isHost={hostId === opp.id}
                countdownProgress={view.currentPlayerId === opp.id ? countdownProgress : null}
                skin={skin}
              />
            );
          })}

          <CenterPiles
            mode={view.mode}
            side={view.currentSide}
            drawPileCount={view.drawPileCount}
            recentDiscards={view.recentDiscards}
            currentColor={view.currentColor}
            pendingDraw={view.pendingDraw}
            colorBlindMode={colorBlindMode}
            viewport={viewport}
            flipAnimating={flipAnimating}
          />

          {/* Vignette overlay */}
          <rect x={0} y={0} width={width} height={height} fill="url(#scene-vignette)" pointerEvents="none" />
        </svg>
      </div>

      {/* Local player hand + status strip */}
      <div
        style={{
          background: 'rgba(14, 10, 7, 0.95)',
          borderTop: '1px solid var(--border-wood)',
        }}
      >
        {localPlayer && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              gap: '12px',
              paddingTop: '6px',
              fontSize: '0.82rem',
              color: 'var(--text-muted)',
            }}
          >
            <strong style={{ color: 'var(--text-parchment)' }}>{localPlayer.name}</strong>
            <span>{view.hand.length} cards</span>
            {view.currentPlayerId === localPlayer.id && (
              <span style={{ color: 'var(--accent-candle)', fontWeight: 600 }}>Your turn</span>
            )}
            {view.hand.length === 1 && !localPlayer.eliminated && (
              <span style={{ color: '#e85d3f', fontWeight: 700 }}>UNO</span>
            )}
          </div>
        )}
        <Hand
          cards={view.hand}
          legalCardIds={legalCardIds}
          mode={view.mode}
          side={view.currentSide}
          colorBlindMode={colorBlindMode}
          isPortrait={isPortrait}
        />
      </div>
    </div>
  );
}

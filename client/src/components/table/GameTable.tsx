import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AckResponse,
  ChatMessage,
  ClientActionIntent,
  GameEvent,
  GameView,
  getLegalCardIdsFromView,
  MatchOverPayload,
  ReactionId,
  RoundOverPayload,
} from '@uno-archive/shared';
import {
  AnimationSpeed,
  EventAnimationQueue,
  QueuedAnimation,
} from '../../services/animationQueue';
import { audioEngine } from '../../services/audio';
import { ActiveReaction } from '../../store/useAppStore';
import { ChatPanel } from './ChatPanel';
import {
  ChallengeDialog,
  ClientSettingsMenu,
  LeaveConfirmDialog,
  ScoreboardOverlay,
  SwapTargetDialog,
  WildColorPicker,
} from './GameOverlays';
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
  roundOver?: RoundOverPayload | null;
  matchOver?: MatchOverPayload | null;
  chatMessages?: ChatMessage[];
  chatOpen?: boolean;
  unreadChat?: number;
  activeReactions?: Record<string, ActiveReaction>;
  actionInFlight?: boolean;
  toastMessage?: string | null;
  colorBlindMode: boolean;
  soundVolume?: number;
  soundMuted?: boolean;
  ambientSound?: boolean;
  animationSpeed?: AnimationSpeed;
  onToggleColorBlind: () => void;
  onSoundVolume?: (v: number) => void;
  onSoundMuted?: (v: boolean) => void;
  onAmbientSound?: (v: boolean) => void;
  onAnimationSpeed?: (v: AnimationSpeed) => void;
  onToggleAfk?: (nextAfk: boolean) => void;
  onAction?: (intent: ClientActionIntent) => Promise<AckResponse> | void;
  onNextRound?: () => void;
  onRematch?: () => void;
  onLeave?: () => void;
  onRenameRoom?: (name: string) => void;
  onSetChatOpen?: (open: boolean) => void;
  onSendChat?: (text: string) => Promise<AckResponse>;
  onSendReaction?: (reactionId: ReactionId) => Promise<AckResponse>;
  onClearToast?: () => void;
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

export function GameTable({
  roomName,
  hostId,
  view,
  turnDeadline,
  clockOffsetMs,
  lastEvents = [],
  roundOver = null,
  matchOver = null,
  chatMessages = [],
  chatOpen = false,
  unreadChat = 0,
  activeReactions = {},
  actionInFlight = false,
  toastMessage = null,
  colorBlindMode,
  soundVolume = 0.4,
  soundMuted = false,
  ambientSound = false,
  animationSpeed = 'normal',
  onToggleColorBlind,
  onSoundVolume,
  onSoundMuted,
  onAmbientSound,
  onAnimationSpeed,
  onToggleAfk,
  onAction,
  onNextRound,
  onRematch,
  onLeave,
  onRenameRoom,
  onSetChatOpen,
  onSendChat,
  onSendReaction,
  onClearToast,
  forcedViewport,
}: GameTableProps) {
  const viewport = useViewportMode(forcedViewport);
  const isPortrait = viewport === 'portrait';
  const width = isPortrait ? 390 : 680;
  const height = isPortrait ? 500 : 470;
  const skin = getSceneSkin(view.mode, view.currentSide);

  const [selectedCardId, setSelectedCardId] = useState<number | null>(null);
  const [shakingCardId, setShakingCardId] = useState<number | null>(null);
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(roomName);
  const [activeAnim, setActiveAnim] = useState<QueuedAnimation | null>(null);
  const [announcement, setAnnouncement] = useState('');

  // Unlock Web Audio on first user interaction
  useEffect(() => {
    const unlock = () => audioEngine.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Animation queue driven by server events
  const animQueueRef = useRef<EventAnimationQueue | null>(null);
  if (!animQueueRef.current) {
    animQueueRef.current = new EventAnimationQueue((active, latestText) => {
      setActiveAnim(active);
      setAnnouncement(latestText);
    });
  }
  useEffect(() => {
    const q = animQueueRef.current;
    return () => q?.clear();
  }, []);

  useEffect(() => {
    if (lastEvents.length === 0) return;
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    animQueueRef.current?.enqueue(lastEvents, view.players, animationSpeed, reduced);

    for (const ev of lastEvents) {
      if (ev.type === 'cardPlayed') audioEngine.play('cardPlace');
      else if (ev.type === 'cardsDrawn') audioEngine.play('drawSwish');
      else if (ev.type === 'reshuffled') audioEngine.play('shuffle');
      else if (ev.type === 'unoCalled') audioEngine.play('unoCall');
      else if (ev.type === 'unoCaught') audioEngine.play('unoCatch');
      else if (ev.type === 'sideFlipped') audioEngine.play('flipWhoosh');
      else if (ev.type === 'playerEliminated') audioEngine.play('elimination');
      else if (ev.type === 'roundOver' || ev.type === 'matchOver') audioEngine.play('winFlourish');
    }
  }, [lastEvents, view.players, animationSpeed]);

  // Clear toast automatically
  useEffect(() => {
    if (!toastMessage || !onClearToast) return;
    const t = window.setTimeout(onClearToast, 3200);
    return () => window.clearTimeout(t);
  }, [toastMessage, onClearToast]);

  // Live countdown tick
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!turnDeadline) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [turnDeadline]);

  const remainingSec = useMemo(() => {
    if (!turnDeadline) return null;
    return Math.max(0, Math.ceil((turnDeadline - (nowMs + clockOffsetMs)) / 1000));
  }, [turnDeadline, nowMs, clockOffsetMs]);

  const countdownProgress = useMemo(() => {
    if (!turnDeadline || view.settings.turnTimerSeconds <= 0) return null;
    const remMs = Math.max(0, turnDeadline - (nowMs + clockOffsetMs));
    return remMs / (view.settings.turnTimerSeconds * 1000);
  }, [turnDeadline, nowMs, clockOffsetMs, view.settings.turnTimerSeconds]);

  const viewerIdx = Math.max(
    0,
    view.players.findIndex((p) => p.id === view.viewerId),
  );
  const localPlayer = view.players[viewerIdx];
  const isHost = hostId === view.viewerId;
  const isMyTurn = view.currentPlayerId === view.viewerId && !localPlayer?.eliminated;
  const isChoosingColor = view.phase === 'chooseColor' && view.pendingColorChoicePlayerId === view.viewerId;
  const isChallenging = view.phase === 'challengeWindow' && view.pendingChallenge?.challengerId === view.viewerId;
  const isChoosingSwap = view.phase === 'chooseSwapTarget' && view.pendingSwapPlayerId === view.viewerId;

  // Your-turn sound + tab title cue when tab is hidden
  const prevTurnRef = useRef(false);
  useEffect(() => {
    const activeForMe = isMyTurn || isChoosingColor || isChallenging || isChoosingSwap;
    if (activeForMe && !prevTurnRef.current) {
      audioEngine.play('yourTurn');
    }
    prevTurnRef.current = activeForMe;

    const syncTitle = () => {
      document.title = activeForMe && document.hidden ? 'Your turn — UNO Archive' : 'UNO Archive';
    };
    syncTitle();
    document.addEventListener('visibilitychange', syncTitle);
    return () => {
      document.removeEventListener('visibilitychange', syncTitle);
      document.title = 'UNO Archive';
    };
  }, [isMyTurn, isChoosingColor, isChallenging, isChoosingSwap]);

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
  const canDraw =
    isMyTurn && view.phase === 'play' && view.drawnPlayableCardId === null && !actionInFlight;
  const canPass =
    isMyTurn &&
    view.phase === 'play' &&
    view.drawnPlayableCardId !== null &&
    !view.settings.forcePlayDrawn &&
    !actionInFlight;
  const canCallUno = view.unoVulnerablePlayerId === view.viewerId && !actionInFlight;

  const dispatchCardPlay = useCallback(
    (cardId: number) => {
      if (!onAction || actionInFlight) return;
      audioEngine.play('cardFlick');
      const intent: ClientActionIntent = isMyTurn
        ? { type: 'playCard', cardId }
        : { type: 'jumpIn', cardId };
      setSelectedCardId(null);
      void onAction(intent);
    },
    [onAction, actionInFlight, isMyTurn],
  );

  const handleCardClick = useCallback(
    (cardId: number, isLegal: boolean) => {
      if (actionInFlight) return;
      if (!isLegal) {
        audioEngine.play('illegalMove');
        setShakingCardId(cardId);
        window.setTimeout(() => setShakingCardId(null), 280);
        return;
      }
      if (isPortrait) {
        if (selectedCardId === cardId) {
          dispatchCardPlay(cardId);
        } else {
          setSelectedCardId(cardId);
        }
      } else {
        dispatchCardPlay(cardId);
      }
    },
    [actionInFlight, isPortrait, selectedCardId, dispatchCardPlay],
  );

  // Keyboard shortcuts: ArrowLeft/Right, Enter, D, U, Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'Escape') {
        setShowSettings(false);
        setShowScoreboard(false);
        setShowLeaveConfirm(false);
        setSelectedCardId(null);
        onSetChatOpen?.(false);
        return;
      }

      if (e.key === 'd' || e.key === 'D') {
        if (canDraw && onAction) {
          void onAction({ type: 'drawCard' });
        }
        return;
      }

      if (e.key === 'u' || e.key === 'U') {
        if (canCallUno && onAction) {
          void onAction({ type: 'callUno' });
        }
        return;
      }

      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        if (view.hand.length === 0) return;
        e.preventDefault();
        const curIdx = view.hand.findIndex((c) => c.id === selectedCardId);
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        const nextIdx =
          curIdx === -1
            ? delta > 0
              ? 0
              : view.hand.length - 1
            : (curIdx + delta + view.hand.length) % view.hand.length;
        setSelectedCardId(view.hand[nextIdx]!.id);
        return;
      }

      if (e.key === 'Enter' && selectedCardId !== null) {
        handleCardClick(selectedCardId, legalCardIds.has(selectedCardId));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view.hand, selectedCardId, canDraw, canCallUno, onAction, onSetChatOpen, handleCardClick, legalCardIds]);

  const flipAnimating = activeAnim?.event.type === 'sideFlipped';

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
      {/* Screen-reader live region for game events */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Top utility bar */}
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
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span className="font-serif" style={{ color: 'var(--accent-candle)' }}>
            Round {view.roundNumber}
          </span>
          <span style={{ color: 'var(--text-muted)' }}>
            {view.settings.turnTimerSeconds > 0
              ? remainingSec !== null
                ? `Timer: ${remainingSec}s`
                : `Timer: ${view.settings.turnTimerSeconds}s`
              : 'Timer: off'}
          </span>
          {isHost && onRenameRoom && !editingName && (
            <button
              type="button"
              className="btn btn-small"
              onClick={() => {
                setDraftName(roomName);
                setEditingName(true);
              }}
            >
              Rename
            </button>
          )}
          {editingName && onRenameRoom && (
            <span style={{ display: 'inline-flex', gap: '4px', alignItems: 'center' }}>
              <input
                className="field-input"
                maxLength={24}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                style={{ width: '150px', padding: '4px 6px', fontSize: '0.8rem' }}
              />
              <button
                type="button"
                className="btn btn-primary btn-small"
                onClick={() => {
                  onRenameRoom(draftName);
                  setEditingName(false);
                }}
              >
                Save
              </button>
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-small" onClick={() => setShowScoreboard(true)}>
            Scores
          </button>
          {onSetChatOpen && (
            <button
              type="button"
              className="btn btn-small"
              onClick={() => onSetChatOpen(!chatOpen)}
            >
              Chat{unreadChat > 0 ? ` (${unreadChat})` : ''}
            </button>
          )}
          {onToggleAfk && localPlayer && !localPlayer.eliminated && (
            <button
              type="button"
              className={`btn btn-small ${localPlayer.afk ? 'btn-primary' : ''}`}
              onClick={() => onToggleAfk(!localPlayer.afk)}
              aria-pressed={localPlayer.afk}
            >
              {localPlayer.afk ? 'AFK: on' : "I'm AFK"}
            </button>
          )}
          <button
            type="button"
            className="btn btn-small"
            aria-label="Settings"
            onClick={() => setShowSettings((s) => !s)}
          >
            Settings
          </button>
          {onLeave && (
            <button
              type="button"
              className="btn btn-small"
              onClick={() => setShowLeaveConfirm(true)}
            >
              Leave
            </button>
          )}
        </div>
      </div>

      {/* Eliminated / Toast / Active animation banner */}
      {localPlayer?.eliminated && (
        <div
          role="status"
          style={{
            textAlign: 'center',
            padding: '7px 14px',
            background: '#4a1412',
            borderBottom: '1px solid #b83227',
            fontSize: '0.88rem',
          }}
        >
          You have been knocked out (25+ cards). Spectating the rest of the round.
        </div>
      )}

      {toastMessage && (
        <div
          role="status"
          style={{
            textAlign: 'center',
            padding: '6px 14px',
            background: 'rgba(138, 37, 29, 0.9)',
            fontSize: '0.84rem',
          }}
        >
          {toastMessage}
        </div>
      )}

      {/* Main SVG table scene */}
      <div style={{ flex: '1 1 auto', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '4px' }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{
            width: '100%',
            maxWidth: isPortrait ? '430px' : '980px',
            maxHeight: isPortrait ? '60dvh' : '64dvh',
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
            const canCatch =
              view.unoVulnerablePlayerId === opp.id &&
              !localPlayer?.eliminated &&
              !actionInFlight;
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
                canCatchUno={canCatch}
                onCatchUno={(targetId) => void onAction?.({ type: 'catchUno', targetPlayerId: targetId })}
                activeReactionId={activeReactions[opp.id]?.reactionId}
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
            canDraw={canDraw}
            onDraw={() => void onAction?.({ type: 'drawCard' })}
          />

          <rect x={0} y={0} width={width} height={height} fill="url(#scene-vignette)" pointerEvents="none" />
        </svg>
      </div>

      {/* Action bar & Local player hand */}
      <div
        style={{
          background: 'rgba(14, 10, 7, 0.95)',
          borderTop: '1px solid var(--border-wood)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '8px',
            padding: '8px 12px 2px',
            fontSize: '0.84rem',
          }}
        >
          {localPlayer && (
            <span style={{ color: 'var(--text-muted)' }}>
              <strong style={{ color: 'var(--text-parchment)' }}>{localPlayer.name}</strong> ·{' '}
              {view.hand.length} cards
              {isMyTurn && (
                <span style={{ marginLeft: '8px', color: 'var(--accent-candle)', fontWeight: 600 }}>
                  Your turn
                </span>
              )}
            </span>
          )}

          {canDraw && (
            <button
              type="button"
              className="btn btn-small"
              disabled={actionInFlight}
              onClick={() => void onAction?.({ type: 'drawCard' })}
            >
              {view.pendingDraw ? `Take ${view.pendingDraw.count}` : 'Draw (D)'}
            </button>
          )}

          {canPass && (
            <button
              type="button"
              className="btn btn-small"
              disabled={actionInFlight}
              onClick={() => void onAction?.({ type: 'passAfterDraw' })}
            >
              Pass
            </button>
          )}

          {isPortrait && selectedCardId !== null && legalCardIds.has(selectedCardId) && (
            <button
              type="button"
              className="btn btn-primary btn-small"
              disabled={actionInFlight}
              onClick={() => dispatchCardPlay(selectedCardId)}
            >
              Play selected
            </button>
          )}

          {canCallUno && (
            <button
              type="button"
              className="btn btn-primary btn-small"
              onClick={() => void onAction?.({ type: 'callUno' })}
            >
              Call UNO! (U)
            </button>
          )}
        </div>

        <Hand
          cards={view.hand}
          legalCardIds={legalCardIds}
          isMyTurn={isMyTurn}
          mode={view.mode}
          side={view.currentSide}
          colorBlindMode={colorBlindMode}
          isPortrait={isPortrait}
          disabled={actionInFlight || Boolean(localPlayer?.eliminated)}
          selectedCardId={selectedCardId}
          shakingCardId={shakingCardId}
          onCardClick={handleCardClick}
        />
      </div>

      {/* Phase overlays */}
      {isChoosingColor && (
        <WildColorPicker
          mode={view.mode}
          side={view.currentSide}
          colorBlindMode={colorBlindMode}
          disabled={actionInFlight}
          onPick={(color) => void onAction?.({ type: 'chooseColor', color })}
        />
      )}

      {isChallenging && (
        <ChallengeDialog
          view={view}
          disabled={actionInFlight}
          onChallenge={() => void onAction?.({ type: 'challenge' })}
          onAccept={() => void onAction?.({ type: 'declineChallenge' })}
        />
      )}

      {isChoosingSwap && (
        <SwapTargetDialog
          view={view}
          disabled={actionInFlight}
          onSelect={(targetPlayerId) => void onAction?.({ type: 'chooseSwapTarget', targetPlayerId })}
        />
      )}

      {(showScoreboard || view.phase === 'roundOver' || view.phase === 'matchOver') && (
        <ScoreboardOverlay
          view={view}
          roundOver={roundOver}
          matchOver={matchOver}
          isHost={isHost}
          clockOffsetMs={clockOffsetMs}
          onNextRound={onNextRound}
          onRematch={onRematch}
          onClose={() => setShowScoreboard(false)}
        />
      )}

      {showSettings && (
        <ClientSettingsMenu
          colorBlindMode={colorBlindMode}
          soundVolume={soundVolume}
          soundMuted={soundMuted}
          ambientSound={ambientSound}
          animationSpeed={animationSpeed}
          onColorBlind={onToggleColorBlind}
          onVolume={(v) => onSoundVolume?.(v)}
          onMuted={(v) => onSoundMuted?.(v)}
          onAmbient={(v) => onAmbientSound?.(v)}
          onSpeed={(v) => onAnimationSpeed?.(v)}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showLeaveConfirm && onLeave && (
        <LeaveConfirmDialog
          onGoAfk={() => {
            setShowLeaveConfirm(false);
            onToggleAfk?.(true);
          }}
          onConfirmLeave={() => {
            setShowLeaveConfirm(false);
            onLeave();
          }}
          onCancel={() => setShowLeaveConfirm(false)}
        />
      )}

      {onSendChat && onSendReaction && onSetChatOpen && (
        <ChatPanel
          open={chatOpen}
          messages={chatMessages}
          onClose={() => onSetChatOpen(false)}
          onSendChat={onSendChat}
          onSendReaction={onSendReaction}
        />
      )}
    </div>
  );
}

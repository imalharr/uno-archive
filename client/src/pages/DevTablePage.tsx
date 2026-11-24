import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  createGame,
  GameState,
  Mode,
  Phase,
  Side,
  viewFor,
} from '@uno-archive/shared';
import { GameTable } from '../components/table/GameTable';
import { ViewportMode } from '../components/table/layout';

const FIXTURE_NAMES = [
  'Malhar',
  'Archivist',
  'Scribe',
  'Vellum',
  'Gargoyle',
  'Inkwell',
  'Grimoire',
  'Belfry',
  'Alchemist',
  'Quill',
];

export function DevTablePage() {
  const [params, setParams] = useSearchParams();
  const modeParam = (params.get('mode') ?? 'classic') as Mode;
  const mode: Mode = ['classic', 'flip', 'nomercy'].includes(modeParam) ? modeParam : 'classic';
  const playersCount = Math.min(10, Math.max(2, Number(params.get('players') ?? 4) || 4));
  const sideParam = (params.get('side') ?? 'light') as Side;
  const side: Side = sideParam === 'dark' ? 'dark' : 'light';
  const viewportParam = params.get('viewport');
  const forcedViewport: ViewportMode | undefined =
    viewportParam === 'mobile' ? 'portrait' : viewportParam === 'desktop' ? 'landscape' : undefined;

  const [pendingStack, setPendingStack] = useState(params.get('stack') === '1');
  const [oneCard, setOneCard] = useState(params.get('uno') === '1');
  const [hasBot, setHasBot] = useState(true);
  const [hasAfk, setHasAfk] = useState(false);
  const [hasDisconnected, setHasDisconnected] = useState(false);
  const [hasEliminated, setHasEliminated] = useState(false);
  const [reversed, setReversed] = useState(params.get('reverse') === '1');
  const [phaseOverride, setPhaseOverride] = useState<Phase>('play');
  const [colorBlind, setColorBlind] = useState(false);
  const [panelOpen, setPanelOpen] = useState(params.get('panel') !== '0');

  const view = useMemo(() => {
    const configs = Array.from({ length: playersCount }, (_, i) => ({
      id: `p${i + 1}`,
      name: FIXTURE_NAMES[i] ?? `Player ${i + 1}`,
      isBot: i === 1 && hasBot,
      afk: i === 2 && hasAfk,
      connected: !(i === 3 && hasDisconnected),
    }));

    let state: GameState = createGame(mode, configs, { turnTimerSeconds: 45 }, 42);

    if (mode === 'flip' && side === 'dark') {
      state = { ...state, currentSide: 'dark', currentColor: 'teal' };
    }
    if (reversed) {
      state = { ...state, direction: -1 };
    }
    if (pendingStack) {
      state = {
        ...state,
        pendingDraw: { count: 10, minValue: 4, sourceKind: 'wildDraw' },
      };
    }
    if (oneCard && state.players[1]) {
      state = {
        ...state,
        players: state.players.map((p, idx) =>
          idx === 1 ? { ...p, hand: p.hand.slice(0, 1) } : p,
        ),
        unoVulnerablePlayerId: state.players[1].id,
      };
    }
    if (hasEliminated && state.players[playersCount - 1]) {
      state = {
        ...state,
        players: state.players.map((p, idx) =>
          idx === playersCount - 1 ? { ...p, eliminated: true, hand: [] } : p,
        ),
      };
    }
    if (phaseOverride !== 'play') {
      state = {
        ...state,
        phase: phaseOverride,
        pendingColorChoice:
          phaseOverride === 'chooseColor'
            ? {
                playerId: 'p1',
                reason: 'wild',
                playedByPlayerId: 'p1',
                cardKind: 'wild',
                previousColor: state.currentColor,
                offenderHadMatchingColor: false,
                drawCount: 0,
              }
            : null,
        pendingChallenge:
          phaseOverride === 'challengeWindow'
            ? {
                offenderId: 'p1',
                challengerId: 'p2',
                cardKind: 'wildDraw',
                chosenColor: state.currentColor,
                previousColor: state.currentColor,
                offenderHadMatchingColor: false,
                drawCount: 4,
              }
            : null,
        pendingSwapPlayerId: phaseOverride === 'chooseSwapTarget' ? 'p1' : null,
        roundWinnerId: phaseOverride === 'roundOver' ? 'p1' : null,
        matchWinnerId: phaseOverride === 'matchOver' ? 'p1' : null,
      };
    }

    return viewFor(state, 'p1');
  }, [
    mode,
    playersCount,
    side,
    reversed,
    pendingStack,
    oneCard,
    hasBot,
    hasAfk,
    hasDisconnected,
    hasEliminated,
    phaseOverride,
  ]);

  const updateParam = (key: string, val: string) => {
    const next = new URLSearchParams(params);
    next.set(key, val);
    setParams(next);
  };

  return (
    <div style={{ position: 'relative' }}>
      <GameTable
        roomName={mode === 'nomercy' ? 'The Iron Vault' : mode === 'flip' ? 'Twin Tomes' : 'Candlelit Archive'}
        hostId="p1"
        view={view}
        turnDeadline={Date.now() + 32_000}
        clockOffsetMs={0}
        colorBlindMode={colorBlind}
        onToggleColorBlind={() => setColorBlind((v) => !v)}
        forcedViewport={forcedViewport}
      />

      {/* Compact Dev Controls Overlay */}
      <div
        style={{
          position: 'fixed',
          bottom: 12,
          right: 12,
          zIndex: 50,
          background: 'rgba(18, 12, 8, 0.94)',
          border: '1px solid var(--border-gold)',
          borderRadius: 6,
          padding: panelOpen ? '10px 12px' : '6px 10px',
          fontSize: '0.78rem',
          maxWidth: '280px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <strong>Dev fixtures</strong>
          <button
            type="button"
            className="btn btn-small"
            onClick={() => setPanelOpen((o) => !o)}
          >
            {panelOpen ? 'Hide' : 'Show'}
          </button>
        </div>

        {panelOpen && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
            <label>
              Mode:{' '}
              <select
                value={mode}
                onChange={(e) => updateParam('mode', e.target.value)}
                className="field-input"
                style={{ padding: '3px 6px', fontSize: '0.78rem' }}
              >
                <option value="classic">Classic</option>
                <option value="flip">Flip</option>
                <option value="nomercy">No Mercy</option>
              </select>
            </label>
            <label>
              Players ({playersCount}):{' '}
              <input
                type="range"
                min={2}
                max={10}
                value={playersCount}
                onChange={(e) => updateParam('players', e.target.value)}
              />
            </label>
            {mode === 'flip' && (
              <label>
                Side:{' '}
                <select
                  value={side}
                  onChange={(e) => updateParam('side', e.target.value)}
                  className="field-input"
                  style={{ padding: '3px 6px', fontSize: '0.78rem' }}
                >
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </label>
            )}
            <label>
              Phase:{' '}
              <select
                value={phaseOverride}
                onChange={(e) => setPhaseOverride(e.target.value as Phase)}
                className="field-input"
                style={{ padding: '3px 6px', fontSize: '0.78rem' }}
              >
                <option value="play">play</option>
                <option value="chooseColor">chooseColor</option>
                <option value="challengeWindow">challengeWindow</option>
                <option value="chooseSwapTarget">chooseSwapTarget</option>
                <option value="roundOver">roundOver</option>
                <option value="matchOver">matchOver</option>
              </select>
            </label>
            <label><input type="checkbox" checked={pendingStack} onChange={(e) => setPendingStack(e.target.checked)} /> Pending +10 stack</label>
            <label><input type="checkbox" checked={oneCard} onChange={(e) => setOneCard(e.target.checked)} /> Player on 1 card (UNO)</label>
            <label><input type="checkbox" checked={reversed} onChange={(e) => setReversed(e.target.checked)} /> Reversed direction</label>
            <label><input type="checkbox" checked={hasBot} onChange={(e) => setHasBot(e.target.checked)} /> Bot seat</label>
            <label><input type="checkbox" checked={hasAfk} onChange={(e) => setHasAfk(e.target.checked)} /> AFK seat</label>
            <label><input type="checkbox" checked={hasDisconnected} onChange={(e) => setHasDisconnected(e.target.checked)} /> Disconnected seat</label>
            <label><input type="checkbox" checked={hasEliminated} onChange={(e) => setHasEliminated(e.target.checked)} /> Eliminated seat</label>
          </div>
        )}
      </div>
    </div>
  );
}

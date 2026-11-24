import React from 'react';
import {
  ActiveColor,
  Card as CardModel,
  Mode,
  PendingDraw,
  PlayerPublicView,
  ReactionId,
  Side,
} from '@uno-archive/shared';
import { CARD_H, CARD_W, CardSvg } from './Card';
import { CardBack } from './CardBack';
import { getCardTilt, SceneSkin, ViewportMode } from './layout';
import { ReactionGlyph } from './ReactionGlyphs';

const ACTIVE_COLOR_HEX: Record<ActiveColor, string> = {
  red: '#d6453a',
  yellow: '#e3b334',
  green: '#389659',
  blue: '#3777ba',
  pink: '#cf4892',
  teal: '#25a39b',
  orange: '#e0762b',
  purple: '#824ac0',
};

export function SharedPatterns() {
  return (
    <defs>
      <pattern id="paper-pattern" patternUnits="userSpaceOnUse" width="120" height="168">
        <image href="/assets/paper.webp" width="120" height="168" preserveAspectRatio="xMidYMid slice" />
      </pattern>
      <pattern id="wood-pattern" patternUnits="userSpaceOnUse" width="650" height="400">
        <image href="/assets/wood.webp" width="650" height="400" preserveAspectRatio="xMidYMid slice" />
      </pattern>
      <radialGradient id="scene-vignette" cx="50%" cy="50%" r="65%">
        <stop offset="55%" stopColor="rgba(0,0,0,0)" />
        <stop offset="100%" stopColor="rgba(6,4,3,0.82)" />
      </radialGradient>
    </defs>
  );
}

export function Backdrop({
  width,
  height,
  skin,
}: {
  width: number;
  height: number;
  skin: SceneSkin;
}) {
  return (
    <g>
      <image
        href="/assets/backdrop-library.webp"
        x={0}
        y={0}
        width={width}
        height={height}
        preserveAspectRatio="xMidYMid slice"
      />
      <rect x={0} y={0} width={width} height={height} fill={skin.backdropOverlay} />
    </g>
  );
}

export function TableSurface({
  viewport,
  skin,
}: {
  viewport: ViewportMode;
  skin: SceneSkin;
}) {
  const isPortrait = viewport === 'portrait';
  const cx = isPortrait ? 195 : 340;
  const cy = isPortrait ? 315 : 258;
  const rx = isPortrait ? 168 : 292;
  const ry = isPortrait ? 185 : 158;

  return (
    <g>
      <ellipse cx={cx} cy={cy + 8} rx={rx + 6} ry={ry + 6} fill="rgba(0,0,0,0.62)" />
      <ellipse
        cx={cx}
        cy={cy}
        rx={rx}
        ry={ry}
        fill="url(#wood-pattern)"
        stroke={skin.tableRim}
        strokeWidth={6}
      />
      <ellipse cx={cx} cy={cy} rx={rx - 3} ry={ry - 3} fill={skin.tableTint} />
      <ellipse
        cx={cx}
        cy={cy}
        rx={rx - 14}
        ry={ry - 14}
        fill="none"
        stroke="rgba(230, 184, 110, 0.16)"
        strokeWidth={1.2}
      />
    </g>
  );
}

export function Candles({
  viewport,
  skin,
}: {
  viewport: ViewportMode;
  skin: SceneSkin;
}) {
  const points =
    viewport === 'portrait'
      ? [
          { x: 34, y: 122 },
          { x: 356, y: 122 },
        ]
      : [
          { x: 64, y: 128 },
          { x: 616, y: 128 },
        ];

  return (
    <g>
      {points.map((pt, i) => (
        <g key={i} transform={`translate(${pt.x}, ${pt.y})`}>
          <circle
            className="candle-glow"
            cx={0}
            cy={-10}
            r={34}
            fill={skin.candleGlow}
            opacity={0.14}
          />
          <rect x={-7} y={0} width={14} height={24} rx={2} fill="#d9cbb3" stroke="#5e4a35" strokeWidth={1} />
          <ellipse cx={0} cy={0} rx={7} ry={2.5} fill="#eee2cd" />
          <path
            className="candle-flame"
            d="M0,-16 C4,-10 5,-5 0,-1 C-5,-5 -4,-10 0,-16 Z"
            fill={skin.candleGlow}
          />
          <path
            className="candle-flame"
            d="M0,-12 C2,-8 2.4,-5 0,-2 C-2.4,-5 -2,-8 0,-12 Z"
            fill="#fff7d6"
          />
        </g>
      ))}
    </g>
  );
}

export function Plaque({
  roomName,
  viewport,
}: {
  roomName: string;
  viewport: ViewportMode;
}) {
  const isPortrait = viewport === 'portrait';
  const cx = isPortrait ? 195 : 340;
  const w = isPortrait ? 210 : 244;
  const h = isPortrait ? 30 : 34;
  const x = cx - w / 2;
  const y = isPortrait ? 12 : 14;

  return (
    <g>
      <line x1={x + 28} y1={0} x2={x + 28} y2={y + 3} stroke="#6c5238" strokeWidth={1.6} />
      <line x1={x + w - 28} y1={0} x2={x + w - 28} y2={y + 3} stroke="#6c5238" strokeWidth={1.6} />
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={4}
        fill="#2b1c12"
        stroke="#8b653c"
        strokeWidth={1.6}
      />
      <rect
        x={x + 4}
        y={y + 4}
        width={w - 8}
        height={h - 8}
        rx={2}
        fill="none"
        stroke="rgba(230, 184, 110, 0.25)"
        strokeWidth={0.9}
      />
      <text
        x={cx}
        y={y + h / 2 + 5}
        textAnchor="middle"
        fontFamily="var(--font-serif)"
        fontSize={isPortrait ? '13' : '14'}
        fontWeight="600"
        fill="#f0e2c8"
      >
        {roomName}
      </text>
    </g>
  );
}

/**
 * Faint dashed arrow arcing OVER the seated opponents (never in the centre).
 */
export function DirectionArrow({
  direction,
  viewport,
  skin,
}: {
  direction: 1 | -1;
  viewport: ViewportMode;
  skin: SceneSkin;
}) {
  const isPortrait = viewport === 'portrait';
  const path = isPortrait
    ? 'M 60 112 Q 195 44 330 112'
    : 'M 136 92 Q 340 24 544 92';
  const tipX = isPortrait ? 330 : 544;
  const tipY = isPortrait ? 112 : 92;

  return (
    <g
      className="direction-arrow-group"
      style={{ transform: direction === -1 ? 'scaleX(-1)' : 'scaleX(1)' }}
      opacity={0.48}
      aria-label={direction === 1 ? 'Play direction clockwise' : 'Play direction counter-clockwise'}
    >
      <path
        d={path}
        fill="none"
        stroke={skin.accentRing}
        strokeWidth={1.8}
        strokeDasharray="6 6"
      />
      <polygon
        points={`${tipX},${tipY} ${tipX - 10},${tipY - 7} ${tipX - 6},${tipY + 4}`}
        fill={skin.accentRing}
      />
    </g>
  );
}

export function Seat({
  player,
  x,
  y,
  mode,
  side,
  isCurrentTurn,
  isHost,
  countdownProgress,
  skin,
  canCatchUno = false,
  onCatchUno,
  activeReactionId,
}: {
  player: PlayerPublicView;
  x: number;
  y: number;
  mode: Mode;
  side: Side;
  isCurrentTurn: boolean;
  isHost: boolean;
  countdownProgress: number | null;
  skin: SceneSkin;
  canCatchUno?: boolean;
  onCatchUno?: (targetId: string) => void;
  activeReactionId?: ReactionId;
}) {
  const initials = player.name
    .split(/\s+/)
    .map((w) => w[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const isMercyDanger = mode === 'nomercy' && !player.eliminated && player.cardCount >= 20;
  const ringR = 22;
  const circumference = 2 * Math.PI * ringR;
  const dashOffset =
    countdownProgress !== null ? circumference * (1 - Math.max(0, Math.min(1, countdownProgress))) : 0;

  const fanCount = Math.min(5, player.cardCount);

  return (
    <g
      transform={`translate(${x}, ${y})`}
      opacity={player.eliminated ? 0.42 : 1}
      aria-label={`${player.name}, ${player.cardCount} cards`}
    >
      {/* Small fan of card backs behind seat */}
      {!player.eliminated && fanCount > 0 && (
        <g transform="translate(-14, -44)">
          {Array.from({ length: fanCount }, (_, i) => {
            const offset = (i - (fanCount - 1) / 2) * 8;
            const rot = (i - (fanCount - 1) / 2) * 9;
            return (
              <CardBack
                key={i}
                mode={mode}
                side={side}
                x={offset}
                y={0}
                rotation={rot}
                scale={0.3}
              />
            );
          })}
        </g>
      )}

      {/* Avatar circle */}
      <circle
        cx={0}
        cy={0}
        r={19}
        fill={isMercyDanger ? '#4a1412' : '#241811'}
        stroke={isMercyDanger ? '#df4a3a' : isCurrentTurn ? skin.accentRing : '#6a4e35'}
        strokeWidth={isCurrentTurn ? 2.6 : 1.6}
      />

      {/* Countdown ring for current turn */}
      {isCurrentTurn && countdownProgress !== null && (
        <circle
          cx={0}
          cy={0}
          r={ringR}
          fill="none"
          stroke={skin.accentRing}
          strokeWidth={2.5}
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform="rotate(-90)"
        />
      )}

      <text
        x={0}
        y={5}
        textAnchor="middle"
        fontSize="12"
        fontWeight="700"
        fontFamily="var(--font-serif)"
        fill="#f2e5ce"
      >
        {initials}
      </text>

      {/* Host crown SVG mark */}
      {isHost && (
        <path
          d="M-6,-22 L-4,-28 L0,-24 L4,-28 L6,-22 Z"
          fill="#e6b24c"
          stroke="#2b1c12"
          strokeWidth={0.8}
        />
      )}

      {/* Name + count pill */}
      <rect
        x={-38}
        y={21}
        width={76}
        height={18}
        rx={4}
        fill="rgba(18, 12, 8, 0.88)"
        stroke={isMercyDanger ? '#c94032' : '#573f2a'}
        strokeWidth={1}
      />
      <text
        x={-32}
        y={33}
        fontSize="9.5"
        fontWeight="500"
        fill="#efe3cf"
      >
        {player.name.length > 9 ? `${player.name.slice(0, 8)}…` : player.name}
      </text>
      <text
        x={32}
        y={33}
        textAnchor="end"
        fontSize="9.5"
        fontWeight="700"
        fill={isMercyDanger ? '#ff8a7e' : '#e6b24c'}
      >
        {player.cardCount}
      </text>

      {/* Status badges */}
      {player.cardCount === 1 && !player.eliminated && (
        <g
          transform="translate(22, -16)"
          style={{ cursor: canCatchUno ? 'pointer' : 'default' }}
          onClick={() => {
            if (canCatchUno) onCatchUno?.(player.id);
          }}
        >
          <rect
            x={canCatchUno ? -20 : -14}
            y={-8}
            width={canCatchUno ? 40 : 28}
            height={15}
            rx={3}
            fill={canCatchUno ? '#d94436' : '#b83227'}
            stroke="#f5e6cc"
            strokeWidth={canCatchUno ? 1.4 : 0.9}
          />
          <text x={0} y={3} textAnchor="middle" fontSize="8" fontWeight="800" fill="#fff">
            {canCatchUno ? 'CATCH!' : 'UNO'}
          </text>
        </g>
      )}
      {activeReactionId && (
        <g transform="translate(-14, -56)" className="reaction-float">
          <rect x={0} y={0} width={28} height={24} rx={6} fill="#1f150f" stroke="#e6a84c" strokeWidth={1.2} />
          <g transform="translate(5, 3)" style={{ color: '#f3e7d1' }}>
            <ReactionGlyph id={activeReactionId} size={18} />
          </g>
        </g>
      )}
      {(player.isBot || player.afk || !player.connected || player.eliminated) && (
        <text
          x={0}
          y={49}
          textAnchor="middle"
          fontSize="8.5"
          fontWeight="600"
          fill="#c4af92"
        >
          {player.eliminated
            ? 'Out'
            : !player.connected
              ? 'Offline'
              : player.afk
                ? 'AFK'
                : 'Bot'}
        </text>
      )}
    </g>
  );
}

export function CenterPiles({
  mode,
  side,
  drawPileCount,
  recentDiscards,
  currentColor,
  pendingDraw,
  colorBlindMode,
  viewport,
  flipAnimating,
  canDraw = false,
  onDraw,
}: {
  mode: Mode;
  side: Side;
  drawPileCount: number;
  recentDiscards: CardModel[];
  currentColor: ActiveColor;
  pendingDraw: PendingDraw | null;
  colorBlindMode: boolean;
  viewport: ViewportMode;
  flipAnimating: boolean;
  canDraw?: boolean;
  onDraw?: () => void;
}) {
  const isPortrait = viewport === 'portrait';
  const cx = isPortrait ? 195 : 340;
  const cy = isPortrait ? 316 : 244;
  const colorHex = ACTIVE_COLOR_HEX[currentColor];

  return (
    <g transform={`translate(${cx}, ${cy})`} className={flipAnimating ? 'flip-animating' : ''}>
      {/* Draw pile */}
      <g
        transform={`translate(${-CARD_W - 14}, ${-CARD_H / 2})`}
        style={{ cursor: canDraw ? 'pointer' : 'default' }}
        onClick={() => {
          if (canDraw) onDraw?.();
        }}
        role={canDraw ? 'button' : undefined}
        aria-label={pendingDraw ? `Take ${pendingDraw.count} cards` : 'Draw a card'}
      >
        <CardBack mode={mode} side={side} x={-3} y={3} />
        <CardBack mode={mode} side={side} x={0} y={0} />
        <rect
          x={pendingDraw ? 4 : 14}
          y={CARD_H + 6}
          width={pendingDraw ? 64 : 44}
          height={18}
          rx={4}
          fill={canDraw ? '#5c241c' : 'rgba(18, 12, 8, 0.86)'}
          stroke={canDraw ? '#e6a84c' : '#5c422c'}
          strokeWidth={1.2}
        />
        <text x={36} y={CARD_H + 18} textAnchor="middle" fontSize="10" fontWeight="700" fill="#efe3cf">
          {pendingDraw && canDraw ? `Take ${pendingDraw.count}` : drawPileCount}
        </text>
      </g>

      {/* Discard pile (last few cards with stable tilts derived from card.id) */}
      <g transform={`translate(14, ${-CARD_H / 2})`}>
        {recentDiscards.map((card) => (
          <CardSvg
            key={card.id}
            card={card}
            mode={mode}
            side={side}
            colorBlindMode={colorBlindMode}
            x={0}
            y={0}
            rotation={getCardTilt(card.id)}
          />
        ))}
      </g>

      {/* Active colour ring + text name */}
      <g transform={`translate(50, ${CARD_H / 2 + 16})`}>
        <circle cx={-26} cy={0} r={6} fill={colorHex} stroke="#f3e7d1" strokeWidth={1.4} />
        <text x={-14} y={4} fontSize="11" fontWeight="600" fill="#efe3cf">
          {currentColor.charAt(0).toUpperCase() + currentColor.slice(1)}
        </text>
      </g>

      {/* Flip side indicator */}
      {mode === 'flip' && (
        <g transform={`translate(0, ${-CARD_H / 2 - 20})`}>
          <rect
            x={-38}
            y={-11}
            width={76}
            height={19}
            rx={4}
            fill={side === 'dark' ? '#1c152e' : '#322316'}
            stroke={side === 'dark' ? '#58c0b8' : '#b88c4a'}
            strokeWidth={1.1}
          />
          <text x={0} y={2} textAnchor="middle" fontSize="10" fontWeight="600" fill="#efe3cf">
            {side === 'dark' ? 'Dark side' : 'Light side'}
          </text>
        </g>
      )}

      {/* Pending draw stack badge */}
      {pendingDraw && (
        <g transform={`translate(0, ${CARD_H / 2 + 38})`}>
          <rect
            x={-48}
            y={-11}
            width={96}
            height={21}
            rx={4}
            fill="#8c231c"
            stroke="#f5c678"
            strokeWidth={1.2}
          />
          <text x={0} y={3} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#fff6e8">
            +{pendingDraw.count} stacked
          </text>
        </g>
      )}
    </g>
  );
}

import React from 'react';
import { Card as CardModel, CardColor, CardFace, Mode, Side } from '@uno-archive/shared';

export const CARD_W = 72;
export const CARD_H = 104;

const COLOR_HEX: Record<CardColor, string> = {
  red: '#c6362c',
  yellow: '#d8a627',
  green: '#2d7a47',
  blue: '#265c96',
  pink: '#b8357b',
  teal: '#1b7f79',
  orange: '#cf6420',
  purple: '#643294',
  wild: '#231e1c',
};

const COLOR_LABEL: Record<CardColor, string> = {
  red: 'Red',
  yellow: 'Yellow',
  green: 'Green',
  blue: 'Blue',
  pink: 'Pink',
  teal: 'Teal',
  orange: 'Orange',
  purple: 'Purple',
  wild: 'Wild',
};

export function formatCardAriaLabel(face: CardFace, mode: Mode, side: Side): string {
  const prefix = mode === 'flip' ? `${side === 'dark' ? 'Dark' : 'Light'} side, ` : '';
  const color = face.color === 'wild' ? '' : `${COLOR_LABEL[face.color]} `;

  switch (face.kind) {
    case 'number':
      return `${prefix}${color}${face.value ?? 0}`;
    case 'skip':
      return `${prefix}${color}Skip`;
    case 'reverse':
      return `${prefix}${color}Reverse`;
    case 'draw':
      return `${prefix}${color}Draw ${face.value ?? 2}`;
    case 'wild':
      return `${prefix}Wild`;
    case 'wildDraw':
      return `${prefix}Wild Draw ${face.value ?? 4}`;
    case 'flip':
      return `${prefix}${color}Flip`;
    case 'skipEveryone':
      return `${prefix}${color}Skip Everyone`;
    case 'wildDrawColor':
      return `${prefix}Wild Draw Color`;
    case 'discardAll':
      return `${prefix}${color}Discard All`;
    case 'colorRoulette':
      return `${prefix}Wild Color Roulette`;
    case 'wildReverseDraw4':
      return `${prefix}Wild Reverse Draw 4`;
  }
}

function getCornerText(face: CardFace): string {
  switch (face.kind) {
    case 'number':
      return String(face.value ?? 0);
    case 'skip':
      return 'Ø';
    case 'reverse':
      return '⇄';
    case 'draw':
      return `+${face.value ?? 2}`;
    case 'wild':
      return 'W';
    case 'wildDraw':
      return `+${face.value ?? 4}`;
    case 'flip':
      return 'F';
    case 'skipEveryone':
      return 'ØØ';
    case 'wildDrawColor':
      return '+C';
    case 'discardAll':
      return 'DA';
    case 'colorRoulette':
      return 'CR';
    case 'wildReverseDraw4':
      return 'R+4';
  }
}

function ColorBlindMark({ color, x, y }: { color: CardColor; x: number; y: number }) {
  if (color === 'wild') return null;
  switch (color) {
    case 'red':
    case 'pink':
      return <circle cx={x} cy={y} r={3.2} fill="#fff" opacity={0.9} />;
    case 'yellow':
    case 'orange':
      return <polygon points={`${x},${y - 3.6} ${x + 3.6},${y + 3} ${x - 3.6},${y + 3}`} fill="#fff" opacity={0.9} />;
    case 'green':
    case 'teal':
      return <rect x={x - 3} y={y - 3} width={6} height={6} fill="#fff" opacity={0.9} />;
    case 'blue':
    case 'purple':
      return <polygon points={`${x},${y - 3.8} ${x + 3.8},${y} ${x},${y + 3.8} ${x - 3.8},${y}`} fill="#fff" opacity={0.9} />;
  }
}

function CenterSymbol({ face, isDark }: { face: CardFace; isDark: boolean }) {
  const ink = face.color === 'wild' ? '#f7f1e3' : COLOR_HEX[face.color];

  if (face.kind === 'number') {
    return (
      <text
        x={CARD_W / 2}
        y={CARD_H / 2 + 12}
        textAnchor="middle"
        fontSize="36"
        fontWeight="800"
        fontFamily="var(--font-sans)"
        fill={ink}
        stroke={isDark ? '#0e0c14' : '#ffffff'}
        strokeWidth="1.2"
      >
        {face.value ?? 0}
      </text>
    );
  }

  if (face.kind === 'skip') {
    return (
      <g transform={`translate(${CARD_W / 2}, ${CARD_H / 2})`}>
        <circle r={16} fill="none" stroke={ink} strokeWidth={4.5} />
        <line x1={-11} y1={11} x2={11} y2={-11} stroke={ink} strokeWidth={4.5} />
      </g>
    );
  }

  if (face.kind === 'skipEveryone') {
    return (
      <g transform={`translate(${CARD_W / 2}, ${CARD_H / 2})`}>
        <circle r={17} fill="none" stroke={ink} strokeWidth={3.5} />
        <circle r={10} fill="none" stroke={ink} strokeWidth={3.2} />
        <line x1={-12} y1={12} x2={12} y2={-12} stroke={ink} strokeWidth={3.5} />
      </g>
    );
  }

  if (face.kind === 'reverse') {
    return (
      <g transform={`translate(${CARD_W / 2}, ${CARD_H / 2})`} fill={ink}>
        <path d="M-12,-4 L4,-4 L4,-11 L15,0 L4,11 L4,4 L-12,4 Z" transform="translate(0,-7) scale(0.75)" />
        <path d="M12,-4 L-4,-4 L-4,-11 L-15,0 L-4,11 L-4,4 L12,4 Z" transform="translate(0,7) scale(0.75)" />
      </g>
    );
  }

  if (face.kind === 'flip') {
    return (
      <g transform={`translate(${CARD_W / 2}, ${CARD_H / 2})`} fill="none" stroke={ink} strokeWidth={3.2}>
        <path d="M-13,-4 A13,13 0 0,1 11,-8" />
        <polyline points="6,-11 12,-8 9,-2" />
        <path d="M13,4 A13,13 0 0,1 -11,8" />
        <polyline points="-6,11 -12,8 -9,2" />
      </g>
    );
  }

  if (face.kind === 'discardAll') {
    return (
      <g transform={`translate(${CARD_W / 2}, ${CARD_H / 2})`}>
        <rect x={-13} y={-13} width={16} height={22} rx={2.5} fill="none" stroke={ink} strokeWidth={2.5} />
        <rect x={-7} y={-9} width={16} height={22} rx={2.5} fill="#fff" stroke={ink} strokeWidth={2.5} />
        <path d="M-2,2 L5,2 M2,-2 L6,2 L2,6" fill="none" stroke={ink} strokeWidth={2.2} />
      </g>
    );
  }

  if (face.kind === 'draw') {
    return (
      <g transform={`translate(${CARD_W / 2}, ${CARD_H / 2})`}>
        <rect x={-14} y={-14} width={15} height={22} rx={2.5} fill={ink} stroke="#fff" strokeWidth={1.5} />
        <rect x={-4} y={-8} width={15} height={22} rx={2.5} fill={ink} stroke="#fff" strokeWidth={1.5} />
        <text x={4} y={8} textAnchor="middle" fontSize="13" fontWeight="800" fill="#fff">
          +{face.value ?? 2}
        </text>
      </g>
    );
  }

  // Wild variants: 4-quadrant emblem + label
  const qColors = isDark
    ? ['#b8357b', '#1b7f79', '#cf6420', '#643294']
    : ['#c6362c', '#265c96', '#d8a627', '#2d7a47'];

  const label =
    face.kind === 'wild'
      ? ''
      : face.kind === 'wildDraw'
        ? `+${face.value ?? 4}`
        : face.kind === 'wildReverseDraw4'
          ? 'R+4'
          : face.kind === 'wildDrawColor'
            ? '+C'
            : 'CR';

  return (
    <g transform={`translate(${CARD_W / 2}, ${CARD_H / 2})`}>
      <path d="M0,0 L0,-16 A16,16 0 0,1 16,0 Z" fill={qColors[0]} />
      <path d="M0,0 L16,0 A16,16 0 0,1 0,16 Z" fill={qColors[1]} />
      <path d="M0,0 L0,16 A16,16 0 0,1 -16,0 Z" fill={qColors[2]} />
      <path d="M0,0 L-16,0 A16,16 0 0,1 0,-16 Z" fill={qColors[3]} />
      <circle r={16} fill="none" stroke="#fff" strokeWidth={1.5} />
      {label && (
        <text
          x={0}
          y={5}
          textAnchor="middle"
          fontSize="13"
          fontWeight="800"
          fill="#fff"
          stroke="#120c08"
          strokeWidth="0.8"
        >
          {label}
        </text>
      )}
    </g>
  );
}

export interface CardSvgProps {
  card: CardModel;
  mode: Mode;
  side: Side;
  colorBlindMode?: boolean;
  x?: number;
  y?: number;
  rotation?: number;
  scale?: number;
}

export const CardSvg = React.memo(function CardSvg({
  card,
  mode,
  side,
  colorBlindMode = false,
  x = 0,
  y = 0,
  rotation = 0,
  scale = 1,
}: CardSvgProps) {
  const face: CardFace = side === 'dark' && card.dark ? card.dark : card.light;
  const isDark = mode === 'flip' && side === 'dark';
  const bg = COLOR_HEX[face.color];
  const border = isDark ? '#14111b' : '#f5efe2';
  const ovalFill = isDark ? '#181422' : '#f7f1e3';
  const corner = getCornerText(face);
  const label = formatCardAriaLabel(face, mode, side);

  return (
    <g
      transform={`translate(${x}, ${y}) rotate(${rotation}) scale(${scale})`}
      aria-label={label}
      role="img"
    >
      {/* Outer border */}
      <rect
        x={0}
        y={0}
        width={CARD_W}
        height={CARD_H}
        rx={7}
        fill={border}
        stroke="rgba(0,0,0,0.45)"
        strokeWidth={1}
      />
      {/* Coloured card body */}
      <rect x={4} y={4} width={CARD_W - 8} height={CARD_H - 8} rx={5} fill={bg} />
      {/* Slanted UNO oval */}
      <ellipse
        cx={CARD_W / 2}
        cy={CARD_H / 2}
        rx={24}
        ry={37}
        transform={`rotate(24 ${CARD_W / 2} ${CARD_H / 2})`}
        fill={ovalFill}
        opacity={0.94}
      />
      {/* Centre symbol */}
      <CenterSymbol face={face} isDark={isDark} />
      {/* Top-left corner index */}
      <text
        x={9}
        y={17}
        fontSize="11"
        fontWeight="800"
        fontFamily="var(--font-sans)"
        fill="#fff"
      >
        {corner}
      </text>
      {colorBlindMode && <ColorBlindMark color={face.color} x={13} y={25} />}
      {/* Bottom-right corner index rotated 180 */}
      <g transform={`rotate(180 ${CARD_W / 2} ${CARD_H / 2})`}>
        <text
          x={9}
          y={17}
          fontSize="11"
          fontWeight="800"
          fontFamily="var(--font-sans)"
          fill="#fff"
        >
          {corner}
        </text>
        {colorBlindMode && <ColorBlindMark color={face.color} x={13} y={25} />}
      </g>
      {/* Shared kraft-paper texture multiplied over card */}
      <rect
        x={0}
        y={0}
        width={CARD_W}
        height={CARD_H}
        rx={7}
        fill="url(#paper-pattern)"
        style={{ mixBlendMode: 'multiply' }}
        opacity={0.34}
        pointerEvents="none"
      />
    </g>
  );
});

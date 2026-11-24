import React from 'react';
import { Mode, Side } from '@uno-archive/shared';
import { CARD_H, CARD_W } from './Card';

export interface CardBackProps {
  mode: Mode;
  side?: Side;
  x?: number;
  y?: number;
  rotation?: number;
  scale?: number;
}

export const CardBack = React.memo(function CardBack({
  mode,
  side = 'light',
  x = 0,
  y = 0,
  rotation = 0,
  scale = 1,
}: CardBackProps) {
  const isFlipDark = mode === 'flip' && side === 'dark';
  const border = isFlipDark ? '#14111b' : '#f2ead9';
  const body =
    mode === 'nomercy' ? '#1c0b0a' : isFlipDark ? '#1a162b' : mode === 'flip' ? '#1c2a3a' : '#1b1410';
  const oval =
    mode === 'nomercy' ? '#9e211b' : isFlipDark ? '#277a74' : mode === 'flip' ? '#2c6f8c' : '#b83227';
  const badgeText = mode === 'nomercy' ? 'MERCY' : mode === 'flip' ? 'FLIP' : 'UNO';

  return (
    <g
      transform={`translate(${x}, ${y}) rotate(${rotation}) scale(${scale})`}
      aria-label={`${mode} card back`}
      role="img"
    >
      <rect
        x={0}
        y={0}
        width={CARD_W}
        height={CARD_H}
        rx={7}
        fill={border}
        stroke="rgba(0,0,0,0.5)"
        strokeWidth={1}
      />
      <rect x={4} y={4} width={CARD_W - 8} height={CARD_H - 8} rx={5} fill={body} />
      <ellipse
        cx={CARD_W / 2}
        cy={CARD_H / 2}
        rx={22}
        ry={35}
        transform={`rotate(24 ${CARD_W / 2} ${CARD_H / 2})`}
        fill={oval}
      />
      <text
        x={CARD_W / 2}
        y={CARD_H / 2 + 5}
        textAnchor="middle"
        fontSize={mode === 'nomercy' ? '13' : '16'}
        fontWeight="800"
        fontFamily="var(--font-serif)"
        fill="#f6ebd6"
        transform={`rotate(-16 ${CARD_W / 2} ${CARD_H / 2})`}
      >
        {badgeText}
      </text>
      <rect
        x={0}
        y={0}
        width={CARD_W}
        height={CARD_H}
        rx={7}
        fill="url(#paper-pattern)"
        style={{ mixBlendMode: 'multiply' }}
        opacity={0.3}
        pointerEvents="none"
      />
    </g>
  );
});

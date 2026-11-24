import { Mode, Side } from '@uno-archive/shared';

export type ViewportMode = 'landscape' | 'portrait';

export interface SeatPosition {
  x: number;
  y: number;
  angleDeg: number;
}

/**
 * Computes curved opponent seat positions around the top arc of the table.
 * Supports 1 to 9 opponents (i.e. 2 to 10 total players, with local player at bottom).
 */
export function computeOpponentPositions(
  opponentCount: number,
  viewport: ViewportMode,
): SeatPosition[] {
  if (opponentCount <= 0) return [];

  const isPortrait = viewport === 'portrait';
  const cx = isPortrait ? 195 : 340;
  const cy = isPortrait ? 255 : 238;
  const rx = isPortrait ? 148 : 246;
  const ry = isPortrait ? 132 : 126;

  // Arc spans from left-ish to right-ish across the top of the table
  const startDeg = isPortrait ? 200 : 196;
  const endDeg = isPortrait ? 340 : 344;

  if (opponentCount === 1) {
    const rad = (270 * Math.PI) / 180;
    return [
      {
        x: Math.round(cx + rx * Math.cos(rad)),
        y: Math.round(cy + ry * Math.sin(rad)),
        angleDeg: 270,
      },
    ];
  }

  const positions: SeatPosition[] = [];
  for (let i = 0; i < opponentCount; i++) {
    const t = i / (opponentCount - 1);
    const deg = startDeg + t * (endDeg - startDeg);
    const rad = (deg * Math.PI) / 180;
    positions.push({
      x: Math.round(cx + rx * Math.cos(rad)),
      y: Math.round(cy + ry * Math.sin(rad)),
      angleDeg: deg,
    });
  }
  return positions;
}

/**
 * Deterministic slight tilt in degrees (-9..+9) derived from card.id so discard
 * piles never jitter across re-renders.
 */
export function getCardTilt(cardId: number): number {
  const hash = ((cardId * 2654435761) >>> 0) % 19;
  return hash - 9;
}

export interface SceneSkin {
  backdropOverlay: string;
  tableRim: string;
  tableTint: string;
  candleGlow: string;
  vignetteEdge: string;
  accentRing: string;
}

export function getSceneSkin(mode: Mode, side: Side): SceneSkin {
  if (mode === 'flip' && side === 'dark') {
    return {
      backdropOverlay: 'rgba(26, 12, 38, 0.62)',
      tableRim: '#3b6b72',
      tableTint: 'rgba(22, 16, 42, 0.56)',
      candleGlow: '#7ad7d0',
      vignetteEdge: 'rgba(10, 6, 22, 0.88)',
      accentRing: '#63d2c6',
    };
  }
  if (mode === 'nomercy') {
    return {
      backdropOverlay: 'rgba(32, 8, 8, 0.65)',
      tableRim: '#8a251d',
      tableTint: 'rgba(28, 10, 8, 0.62)',
      candleGlow: '#e85d3f',
      vignetteEdge: 'rgba(16, 4, 4, 0.92)',
      accentRing: '#df4a3a',
    };
  }
  // Classic & Flip Light: warm candlelit dungeon library
  return {
    backdropOverlay: 'rgba(22, 14, 8, 0.48)',
    tableRim: '#6d4c2f',
    tableTint: 'rgba(42, 26, 14, 0.34)',
    candleGlow: '#f2b857',
    vignetteEdge: 'rgba(10, 6, 4, 0.85)',
    accentRing: '#e6a84c',
  };
}

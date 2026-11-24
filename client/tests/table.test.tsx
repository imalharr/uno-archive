import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Card, CardFace, Mode, Side } from '@uno-archive/shared';
import { CardSvg, formatCardAriaLabel } from '../src/components/table/Card';
import { computeOpponentPositions, getCardTilt } from '../src/components/table/layout';
import {
  computeClockOffset,
  estimateServerNow,
  loadStoredSession,
  saveStoredSession,
} from '../src/store/useAppStore';

const ALL_FACES: { mode: Mode; side: Side; face: CardFace }[] = [
  { mode: 'classic', side: 'light', face: { color: 'red', kind: 'number', value: 7 } },
  { mode: 'classic', side: 'light', face: { color: 'blue', kind: 'skip' } },
  { mode: 'classic', side: 'light', face: { color: 'green', kind: 'reverse' } },
  { mode: 'classic', side: 'light', face: { color: 'yellow', kind: 'draw', value: 2 } },
  { mode: 'classic', side: 'light', face: { color: 'wild', kind: 'wild' } },
  { mode: 'classic', side: 'light', face: { color: 'wild', kind: 'wildDraw', value: 4 } },
  { mode: 'flip', side: 'light', face: { color: 'red', kind: 'flip' } },
  { mode: 'flip', side: 'light', face: { color: 'blue', kind: 'draw', value: 1 } },
  { mode: 'flip', side: 'light', face: { color: 'wild', kind: 'wildDraw', value: 2 } },
  { mode: 'flip', side: 'dark', face: { color: 'teal', kind: 'draw', value: 5 } },
  { mode: 'flip', side: 'dark', face: { color: 'pink', kind: 'skipEveryone' } },
  { mode: 'flip', side: 'dark', face: { color: 'wild', kind: 'wildDrawColor' } },
  { mode: 'nomercy', side: 'light', face: { color: 'red', kind: 'discardAll' } },
  { mode: 'nomercy', side: 'light', face: { color: 'wild', kind: 'colorRoulette' } },
  { mode: 'nomercy', side: 'light', face: { color: 'wild', kind: 'wildReverseDraw4', value: 4 } },
  { mode: 'nomercy', side: 'light', face: { color: 'wild', kind: 'wildDraw', value: 6 } },
  { mode: 'nomercy', side: 'light', face: { color: 'wild', kind: 'wildDraw', value: 10 } },
];

describe('Client table & store unit tests', () => {
  it('renders every card kind across all three modes with accessible aria-labels', () => {
    for (let i = 0; i < ALL_FACES.length; i++) {
      const item = ALL_FACES[i]!;
      const card: Card =
        item.side === 'dark'
          ? { id: i + 1, light: { color: 'red', kind: 'number', value: 1 }, dark: item.face }
          : { id: i + 1, light: item.face };

      const { container } = render(
        <svg>
          <CardSvg card={card} mode={item.mode} side={item.side} colorBlindMode />
        </svg>,
      );

      const expectedLabel = formatCardAriaLabel(item.face, item.mode, item.side);
      const group = container.querySelector(`[aria-label="${expectedLabel}"]`);
      expect(group).not.toBeNull();
    }
  });

  it('computes valid curved seat positions for 2 to 10 players in landscape and portrait', () => {
    for (const totalPlayers of [2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      const oppCount = totalPlayers - 1;
      const land = computeOpponentPositions(oppCount, 'landscape');
      const port = computeOpponentPositions(oppCount, 'portrait');
      expect(land).toHaveLength(oppCount);
      expect(port).toHaveLength(oppCount);

      for (const pos of land) {
        expect(pos.x).toBeGreaterThan(20);
        expect(pos.x).toBeLessThan(660);
        expect(pos.y).toBeGreaterThan(20);
        expect(pos.y).toBeLessThan(450);
      }
      for (const pos of port) {
        expect(pos.x).toBeGreaterThan(10);
        expect(pos.x).toBeLessThan(380);
      }
    }
  });

  it('derives stable card tilt from card id', () => {
    expect(getCardTilt(42)).toBe(getCardTilt(42));
    expect(getCardTilt(42)).toBeGreaterThanOrEqual(-9);
    expect(getCardTilt(42)).toBeLessThanOrEqual(9);
  });

  it('persists and clears reconnect session in localStorage', () => {
    saveStoredSession(null);
    expect(loadStoredSession()).toBeNull();

    const session = {
      code: 'KQ7F2',
      playerToken: 'abcdef1234567890abcdef1234567890',
      playerId: 'p_123',
      name: 'Malhar',
    };
    saveStoredSession(session);
    expect(loadStoredSession()).toEqual(session);

    saveStoredSession(null);
    expect(loadStoredSession()).toBeNull();
  });

  it('computes server clock offset accurately', () => {
    const localNow = 1_700_000_000_000;
    const serverTime = localNow + 2500;
    const offset = computeClockOffset(serverTime, localNow);
    expect(offset).toBe(2500);
    expect(estimateServerNow(offset, localNow + 1000)).toBe(serverTime + 1000);
  });
});

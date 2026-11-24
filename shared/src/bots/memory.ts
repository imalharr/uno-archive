import { ActiveColor, GameEvent, GameView } from '../types.js';
import { BotMemory } from './types.js';

export function createBotMemory(): BotMemory {
  return {
    lackedColors: {},
    playedByColor: {},
    recentBigGains: {},
    turnsObserved: 0,
  };
}

export function updateBotMemory(
  memory: BotMemory,
  events: readonly GameEvent[],
  view: Pick<GameView, 'currentColor'>,
): BotMemory {
  if (events.length === 0) return memory;

  const lackedColors: Record<string, ActiveColor[]> = {};
  for (const [k, v] of Object.entries(memory.lackedColors)) {
    lackedColors[k] = v.slice();
  }
  const playedByColor: Record<string, number> = { ...memory.playedByColor };
  const recentBigGains: Record<string, number> = { ...memory.recentBigGains };
  let turnsObserved = memory.turnsObserved;

  for (const ev of events) {
    switch (ev.type) {
      case 'cardPlayed': {
        turnsObserved++;
        if (ev.face.color !== 'wild') {
          const c = ev.face.color;
          playedByColor[c] = (playedByColor[c] ?? 0) + 1;
          // Playing a color proves they have/had it, so clear it from lackedColors
          const list = lackedColors[ev.playerId];
          if (list) {
            lackedColors[ev.playerId] = list.filter((x) => x !== c);
          }
        }
        break;
      }
      case 'cardsDrawn': {
        if (ev.reason === 'draw' || ev.reason === 'drawUntilPlayable') {
          const cur = view.currentColor;
          const list = lackedColors[ev.playerId] ?? [];
          if (!list.includes(cur)) {
            lackedColors[ev.playerId] = [...list, cur];
          }
        }
        if (ev.count >= 4) {
          recentBigGains[ev.playerId] = turnsObserved;
        }
        break;
      }
      case 'handsSwapped': {
        // Swapping hands invalidates color-lack knowledge for both players
        delete lackedColors[ev.playerAId];
        delete lackedColors[ev.playerBId];
        break;
      }
      case 'handsPassed': {
        for (const k of Object.keys(lackedColors)) {
          delete lackedColors[k];
        }
        break;
      }
      case 'sideFlipped':
      case 'reshuffled': {
        for (const k of Object.keys(playedByColor)) {
          delete playedByColor[k];
        }
        if (ev.type === 'sideFlipped') {
          for (const k of Object.keys(lackedColors)) {
            delete lackedColors[k];
          }
        }
        break;
      }
      default:
        break;
    }
  }

  return {
    lackedColors,
    playedByColor,
    recentBigGains,
    turnsObserved,
  };
}

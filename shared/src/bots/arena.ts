import { applyAction, createGame, viewFor } from '../engine.js';
import { BotDifficulty, GameState, Mode, MODES } from '../types.js';
import { buildBotObservation, chooseBotAction } from './brain.js';
import { createBotMemory, updateBotMemory } from './memory.js';
import { BotMemory } from './types.js';

export interface ArenaModeStats {
  mode: Mode;
  games: number;
  wins: Record<BotDifficulty, number>;
  avgTurns: number;
}

function getActorId(state: GameState): string {
  if (state.phase === 'chooseColor' && state.pendingColorChoice) {
    return state.pendingColorChoice.playerId;
  }
  if (state.phase === 'chooseSwapTarget' && state.pendingSwapPlayerId) {
    return state.pendingSwapPlayerId;
  }
  if (state.phase === 'challengeWindow' && state.pendingChallenge) {
    return state.pendingChallenge.challengerId;
  }
  return state.players[state.currentPlayerIndex]!.id;
}

export function runArenaForMode(mode: Mode, games = 600, baseSeed = 1000): ArenaModeStats {
  const wins: Record<BotDifficulty, number> = { easy: 0, normal: 0, hard: 0 };
  let totalTurns = 0;

  const difficulties: BotDifficulty[] = ['easy', 'normal', 'hard'];

  for (let g = 0; g < games; g++) {
    // Rotate seat order each game to eliminate first-player bias
    const rotated = [
      difficulties[g % 3]!,
      difficulties[(g + 1) % 3]!,
      difficulties[(g + 2) % 3]!,
    ];
    const players = rotated.map((diff, i) => ({
      id: `${diff}_${i}`,
      name: diff,
      isBot: true,
    }));
    const diffById = new Map<string, BotDifficulty>(
      players.map((p, i) => [p.id, rotated[i]!]),
    );
    const memories = new Map<string, BotMemory>(
      players.map((p) => [p.id, createBotMemory()]),
    );

    let state = createGame(mode, players, { targetScore: 0 }, baseSeed + g * 17);
    let botRng = (baseSeed + g * 97 + 1) >>> 0;
    let turns = 0;

    while (state.phase !== 'roundOver' && state.phase !== 'matchOver' && turns < 1200) {
      turns++;
      // Let UNO-vulnerable player or catchers act occasionally
      const actorId =
        state.unoVulnerablePlayerId && turns % 2 === 1
          ? state.unoVulnerablePlayerId
          : getActorId(state);

      const view = viewFor(state, actorId);
      const obs = buildBotObservation(view);
      const mem = memories.get(actorId)!;
      const diff = diffById.get(actorId)!;
      const decision = chooseBotAction(obs, mem, diff, botRng);
      botRng = decision.rngState;
      memories.set(actorId, decision.memory);

      if (!decision.action) {
        // Fallback to active actor if UNO check returned null
        const fallbackId = getActorId(state);
        const fView = viewFor(state, fallbackId);
        const fDec = chooseBotAction(
          buildBotObservation(fView),
          memories.get(fallbackId)!,
          diffById.get(fallbackId)!,
          botRng,
        );
        botRng = fDec.rngState;
        if (!fDec.action) break;
        const res = applyAction(state, fDec.action);
        if (!res.ok) break;
        state = res.state;
        for (const p of players) {
          memories.set(p.id, updateBotMemory(memories.get(p.id)!, res.events, viewFor(state, p.id)));
        }
        continue;
      }

      const res = applyAction(state, decision.action);
      if (!res.ok) break;
      state = res.state;
      for (const p of players) {
        memories.set(p.id, updateBotMemory(memories.get(p.id)!, res.events, viewFor(state, p.id)));
      }
    }

    totalTurns += turns;
    const winnerId = state.matchWinnerId ?? state.roundWinnerId;
    if (winnerId) {
      const winDiff = diffById.get(winnerId);
      if (winDiff) wins[winDiff]++;
    }
  }

  return {
    mode,
    games,
    wins,
    avgTurns: Math.round((totalTurns / games) * 10) / 10,
  };
}

function formatCi(wins: number, n: number): string {
  const p = wins / n;
  const se = Math.sqrt((p * (1 - p)) / n);
  const ci = 1.96 * se * 100;
  return `${(p * 100).toFixed(1)}% ± ${ci.toFixed(1)}%`;
}

// Run CLI when invoked directly
const nodeProc = (globalThis as { process?: { argv?: string[] } }).process;
const entryArg = nodeProc?.argv?.[1];
const isDirectRun = Boolean(entryArg && entryArg.replace(/\\/g, '/').endsWith('/arena.ts'));

if (isDirectRun) {
  const gamesPerMode = Number(nodeProc?.argv?.[2] ?? 1000) || 1000;
  console.log(`UNO Archive Bot Arena (${gamesPerMode} games per mode, 3-seat rotated Easy/Normal/Hard)\n`);
  console.log('| Mode | Easy | Normal | Hard | Avg Turns |');
  console.log('| --- | --- | --- | --- | --- |');
  for (const mode of MODES) {
    const stats = runArenaForMode(mode, gamesPerMode);
    console.log(
      `| ${mode} | ${formatCi(stats.wins.easy, stats.games)} | ${formatCi(stats.wins.normal, stats.games)} | ${formatCi(stats.wins.hard, stats.games)} | ${stats.avgTurns} |`,
    );
  }
}

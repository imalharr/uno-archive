/**
 * Pure, JSON-serializable Mulberry32 PRNG.
 * All functions take the current 32-bit unsigned integer state and return
 * the next value alongside the updated rngState.
 */

export function normalizeSeed(seed: number): number {
  return (seed >>> 0) || 1;
}

export function nextFloat(rngState: number): { value: number; rngState: number } {
  let t = (rngState + 0x6d2b79f5) >>> 0;
  const nextState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, rngState: nextState };
}

export function nextInt(rngState: number, maxExclusive: number): { value: number; rngState: number } {
  if (maxExclusive <= 0) {
    return { value: 0, rngState };
  }
  const res = nextFloat(rngState);
  return {
    value: Math.floor(res.value * maxExclusive),
    rngState: res.rngState,
  };
}

export function shuffle<T>(items: readonly T[], rngState: number): { items: T[]; rngState: number } {
  const result = items.slice();
  let state = rngState;
  for (let i = result.length - 1; i > 0; i--) {
    const step = nextInt(state, i + 1);
    state = step.rngState;
    const j = step.value;
    const tmp = result[i]!;
    result[i] = result[j]!;
    result[j] = tmp;
  }
  return { items: result, rngState: state };
}

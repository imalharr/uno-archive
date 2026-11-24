import { GameEvent, PlayerPublicView } from '@uno-archive/shared';

export type AnimationSpeed = 'normal' | 'fast' | 'off';

export interface QueuedAnimation {
  id: number;
  event: GameEvent;
  announcement: string;
  durationMs: number;
}

export function describeEvent(event: GameEvent, players: readonly PlayerPublicView[]): string {
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? 'A player';

  switch (event.type) {
    case 'cardPlayed': {
      const f = event.face;
      const label =
        f.kind === 'number'
          ? `${f.color} ${f.value ?? 0}`
          : f.color === 'wild'
            ? f.kind
            : `${f.color} ${f.kind}`;
      return event.jumpIn
        ? `${nameOf(event.playerId)} jumped in with ${label}`
        : `${nameOf(event.playerId)} played ${label}`;
    }
    case 'cardsDrawn':
      return `${nameOf(event.playerId)} drew ${event.count} card${event.count === 1 ? '' : 's'}`;
    case 'playerSkipped':
      return `${nameOf(event.playerId)} was skipped`;
    case 'directionReversed':
      return `Play direction reversed`;
    case 'sideFlipped':
      return `Deck flipped to the ${event.side} side (${event.newColor})`;
    case 'colorChosen':
      return `${nameOf(event.playerId)} chose ${event.color}`;
    case 'handsSwapped':
      return `${nameOf(event.playerAId)} swapped hands with ${nameOf(event.playerBId)}`;
    case 'handsPassed':
      return `Everyone passed their hand`;
    case 'unoCalled':
      return `${nameOf(event.playerId)} called UNO`;
    case 'unoCaught':
      return `${nameOf(event.catcherId)} caught ${nameOf(event.targetId)} (+${event.penalty})`;
    case 'challengeResolved':
      return event.guilty
        ? `Challenge succeeded: ${nameOf(event.offenderId)} drew ${event.cardsDrawn}`
        : `Challenge failed: ${nameOf(event.challengerId)} drew ${event.cardsDrawn}`;
    case 'playerEliminated':
      return `${nameOf(event.playerId)} was knocked out (${event.cardCount} cards)`;
    case 'discardAll':
      return `${nameOf(event.playerId)} discarded all ${event.color} cards`;
    case 'colorRouletteResolved':
      return `${nameOf(event.playerId)} drew ${event.cardsDrawn} in Colour Roulette (${event.color})`;
    case 'reshuffled':
      return `Discard pile reshuffled (${event.count} cards)`;
    case 'roundOver':
      return `${nameOf(event.winnerId)} won round ${event.round} (+${event.points} points)`;
    case 'matchOver':
      return `${nameOf(event.winnerId)} won the match`;
  }
}

export function getAnimationDurationMs(
  event: GameEvent,
  speed: AnimationSpeed,
  backlogSize: number,
  prefersReducedMotion = false,
): number {
  if (prefersReducedMotion || speed === 'off') return 0;
  // Fast-forward when a large burst of events queues up
  if (backlogSize > 4) return 60;

  const base =
    event.type === 'sideFlipped' || event.type === 'playerEliminated'
      ? 420
      : event.type === 'handsSwapped' || event.type === 'handsPassed'
        ? 380
        : 280;

  return speed === 'fast' ? Math.round(base * 0.55) : base;
}

export class EventAnimationQueue {
  private queue: QueuedAnimation[] = [];
  private nextId = 1;
  private active: QueuedAnimation | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly onChange: (active: QueuedAnimation | null, latestAnnouncement: string) => void;
  private latestAnnouncement = '';

  constructor(onChange: (active: QueuedAnimation | null, latestAnnouncement: string) => void) {
    this.onChange = onChange;
  }

  enqueue(
    events: readonly GameEvent[],
    players: readonly PlayerPublicView[],
    speed: AnimationSpeed,
    prefersReducedMotion = false,
  ): void {
    if (events.length === 0) return;

    const totalBacklog = this.queue.length + events.length;
    for (const event of events) {
      const announcement = describeEvent(event, players);
      this.latestAnnouncement = announcement;
      const durationMs = getAnimationDurationMs(event, speed, totalBacklog, prefersReducedMotion);
      if (durationMs > 0) {
        this.queue.push({ id: this.nextId++, event, announcement, durationMs });
      }
    }

    if (this.queue.length === 0) {
      this.onChange(null, this.latestAnnouncement);
      return;
    }

    if (!this.active) {
      this.pump();
    }
  }

  private pump(): void {
    const next = this.queue.shift() ?? null;
    this.active = next;
    this.onChange(this.active, this.active?.announcement ?? this.latestAnnouncement);
    if (!next) return;

    this.timer = setTimeout(() => {
      this.timer = null;
      this.pump();
    }, next.durationMs);
  }

  clear(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.queue = [];
    this.active = null;
    this.onChange(null, this.latestAnnouncement);
  }
}

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createGame, GameEvent, viewFor } from '@uno-archive/shared';
import { ChatPanel } from '../src/components/table/ChatPanel';
import {
  ChallengeDialog,
  ScoreboardOverlay,
  SwapTargetDialog,
  WildColorPicker,
} from '../src/components/table/GameOverlays';
import { GameTable } from '../src/components/table/GameTable';
import { EventAnimationQueue, getAnimationDurationMs } from '../src/services/animationQueue';

describe('Phase 4 gameplay UI, animation queue, chat, and keyboard tests', () => {
  it('renders WildColorPicker for both light and Flip dark sides and dispatches chosen color', () => {
    const onPick = vi.fn();
    const { rerender } = render(
      <WildColorPicker mode="classic" side="light" colorBlindMode={false} disabled={false} onPick={onPick} />,
    );
    fireEvent.click(screen.getByText('Red'));
    expect(onPick).toHaveBeenCalledWith('red');

    rerender(
      <WildColorPicker mode="flip" side="dark" colorBlindMode disabled={false} onPick={onPick} />,
    );
    fireEvent.click(screen.getByText('Teal'));
    expect(onPick).toHaveBeenCalledWith('teal');
  });

  it('renders ChallengeDialog, SwapTargetDialog, and ScoreboardOverlay', () => {
    const base = createGame(
      'classic',
      [
        { id: 'p1', name: 'Alice' },
        { id: 'p2', name: 'Bob' },
      ],
      undefined,
      7,
    );
    const view = viewFor(
      {
        ...base,
        phase: 'challengeWindow',
        pendingChallenge: {
          offenderId: 'p2',
          challengerId: 'p1',
          cardKind: 'wildDraw',
          chosenColor: 'green',
          previousColor: 'red',
          offenderHadMatchingColor: false,
          drawCount: 4,
        },
      },
      'p1',
    );

    const onChallenge = vi.fn();
    const onAccept = vi.fn();
    render(
      <ChallengeDialog view={view} disabled={false} onChallenge={onChallenge} onAccept={onAccept} />,
    );
    fireEvent.click(screen.getByText('Challenge'));
    expect(onChallenge).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByText('Accept penalty'));
    expect(onAccept).toHaveBeenCalledOnce();

    const onSelect = vi.fn();
    render(<SwapTargetDialog view={view} disabled={false} onSelect={onSelect} />);
    fireEvent.click(screen.getByText('Bob'));
    expect(onSelect).toHaveBeenCalledWith('p2');

    const onNext = vi.fn();
    render(
      <ScoreboardOverlay
        view={{ ...view, phase: 'roundOver', roundWinnerId: 'p1' }}
        roundOver={{
          seq: 5,
          round: 1,
          winnerId: 'p1',
          pointsAwarded: 45,
          scores: { p1: 45, p2: 0 },
          roundHistory: [],
          nextRoundDeadline: Date.now() + 10_000,
        }}
        matchOver={null}
        isHost
        clockOffsetMs={0}
        onNextRound={onNext}
      />,
    );
    expect(screen.getByText(/Alice wins round 1/)).toBeTruthy();
  });

  it('orders EventAnimationQueue and fast-forwards large event bursts', () => {
    vi.useFakeTimers();
    const seen: string[] = [];
    const players = [
      { id: 'p1', name: 'Alice', cardCount: 5, isBot: false, afk: false, eliminated: false, connected: true },
    ];
    const q = new EventAnimationQueue((active) => {
      if (active) seen.push(active.event.type);
    });

    const events: GameEvent[] = [
      { type: 'cardsDrawn', playerId: 'p1', count: 2, reason: 'draw' },
      { type: 'unoCalled', playerId: 'p1' },
    ];
    q.enqueue(events, players, 'normal', false);
    expect(seen).toEqual(['cardsDrawn']);
    vi.advanceTimersByTime(300);
    expect(seen).toEqual(['cardsDrawn', 'unoCalled']);

    // Fast-forward check when backlog > 4
    expect(getAnimationDurationMs(events[0]!, 'normal', 6, false)).toBe(60);
    expect(getAnimationDurationMs(events[0]!, 'off', 1, false)).toBe(0);
    expect(getAnimationDurationMs(events[0]!, 'normal', 1, true)).toBe(0);

    q.clear();
    vi.useRealTimers();
  });

  it('escapes HTML in ChatPanel and throttles reactions', () => {
    const onSendChat = vi.fn().mockResolvedValue({ ok: true });
    const onSendReaction = vi.fn().mockResolvedValue({ ok: true });

    const { container } = render(
      <ChatPanel
        open
        messages={[
          {
            id: 'm1',
            playerId: 'p1',
            playerName: 'Alice',
            text: '<script>alert(1)</script>',
            timestamp: Date.now(),
          },
        ]}
        onClose={() => {}}
        onSendChat={onSendChat}
        onSendReaction={onSendReaction}
      />,
    );

    // Must render as literal text, never an injected <script> tag
    expect(container.querySelector('script')).toBeNull();
    expect(screen.getByText('<script>alert(1)</script>')).toBeTruthy();

    // Reaction throttle: second immediate click within 400ms is throttled locally
    const fireBtn = screen.getByLabelText('React: Fire');
    fireEvent.click(fireBtn);
    fireEvent.click(fireBtn);
    expect(onSendReaction).toHaveBeenCalledTimes(1);
  });

  it('supports keyboard shortcuts D (draw) and U (call UNO)', () => {
    const base = createGame(
      'classic',
      [
        { id: 'p1', name: 'Alice' },
        { id: 'p2', name: 'Bob' },
      ],
      undefined,
      11,
    );
    const view = viewFor(
      { ...base, currentPlayerIndex: 0, phase: 'play', unoVulnerablePlayerId: 'p1' },
      'p1',
    );
    const onAction = vi.fn();

    render(
      <GameTable
        roomName="Archive"
        hostId="p1"
        view={view}
        turnDeadline={null}
        clockOffsetMs={0}
        colorBlindMode={false}
        onToggleColorBlind={() => {}}
        onAction={onAction}
      />,
    );

    fireEvent.keyDown(window, { key: 'd' });
    expect(onAction).toHaveBeenCalledWith({ type: 'drawCard' });

    fireEvent.keyDown(window, { key: 'u' });
    expect(onAction).toHaveBeenCalledWith({ type: 'callUno' });
  });
});

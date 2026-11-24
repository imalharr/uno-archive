import React from 'react';
import { Card as CardModel, Mode, Side } from '@uno-archive/shared';
import { CARD_H, CARD_W, CardSvg, formatCardAriaLabel } from './Card';

export interface HandProps {
  cards: CardModel[];
  legalCardIds: ReadonlySet<number>;
  isMyTurn: boolean;
  mode: Mode;
  side: Side;
  colorBlindMode: boolean;
  isPortrait: boolean;
  disabled?: boolean;
  selectedCardId?: number | null;
  shakingCardId?: number | null;
  onCardClick?: (cardId: number, isLegal: boolean) => void;
}

export const Hand = React.memo(function Hand({
  cards,
  legalCardIds,
  isMyTurn,
  mode,
  side,
  colorBlindMode,
  isPortrait,
  disabled = false,
  selectedCardId = null,
  shakingCardId = null,
  onCardClick,
}: HandProps) {
  if (cards.length === 0) {
    return (
      <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '12px', fontSize: '0.88rem' }}>
        No cards in hand
      </div>
    );
  }

  if (isPortrait) {
    return (
      <div className="mobile-hand-strip" role="list" aria-label="Your hand">
        {cards.map((card) => {
          const isLegal = legalCardIds.has(card.id);
          const isJumpIn = !isMyTurn && isLegal;
          const isSelected = selectedCardId === card.id;
          const isShaking = shakingCardId === card.id;
          const face = side === 'dark' && card.dark ? card.dark : card.light;
          return (
            <button
              key={card.id}
              type="button"
              role="listitem"
              disabled={disabled}
              aria-label={formatCardAriaLabel(face, mode, side)}
              aria-pressed={isSelected}
              onClick={() => onCardClick?.(card.id, isLegal)}
              className={`hand-card-btn ${isLegal ? 'hand-card-legal' : 'hand-card-illegal'} ${isSelected ? 'hand-card-selected' : ''} ${isJumpIn ? 'hand-card-jumpin' : ''} ${isShaking ? 'hand-card-shake' : ''}`}
              style={{ flex: '0 0 auto', cursor: isLegal && !disabled ? 'pointer' : 'default' }}
            >
              <svg width={76} height={110} viewBox={`0 0 ${CARD_W} ${CARD_H}`}>
                <CardSvg card={card} mode={mode} side={side} colorBlindMode={colorBlindMode} />
              </svg>
            </button>
          );
        })}
      </div>
    );
  }

  // Desktop curved fan
  const n = cards.length;
  const maxSpreadDeg = Math.min(34, n * 3.2);
  const overlap = n > 14 ? -34 : n > 9 ? -26 : -16;

  return (
    <div
      role="list"
      aria-label="Your hand"
      style={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'flex-end',
        padding: '18px 24px 10px',
        overflowX: 'auto',
      }}
    >
      {cards.map((card, i) => {
        const t = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
        const rot = t * (maxSpreadDeg / 2);
        const arcY = Math.round(t * t * 14);
        const isLegal = legalCardIds.has(card.id);
        const isJumpIn = !isMyTurn && isLegal;
        const isSelected = selectedCardId === card.id;
        const isShaking = shakingCardId === card.id;
        const face = side === 'dark' && card.dark ? card.dark : card.light;

        return (
          <button
            key={card.id}
            type="button"
            role="listitem"
            disabled={disabled}
            aria-label={formatCardAriaLabel(face, mode, side)}
            aria-pressed={isSelected}
            onClick={() => onCardClick?.(card.id, isLegal)}
            className={`hand-card-btn ${isLegal ? 'hand-card-legal' : 'hand-card-illegal'} ${isSelected ? 'hand-card-selected' : ''} ${isJumpIn ? 'hand-card-jumpin' : ''} ${isShaking ? 'hand-card-shake' : ''}`}
            style={{
              marginLeft: i === 0 ? 0 : overlap,
              transform: isLegal
                ? `translateY(${arcY - 10}px) rotate(${rot}deg)`
                : `translateY(${arcY}px) rotate(${rot}deg)`,
              zIndex: isSelected ? 40 : i + 1,
              cursor: isLegal && !disabled ? 'pointer' : 'default',
            }}
          >
            <svg width={76} height={110} viewBox={`0 0 ${CARD_W} ${CARD_H}`}>
              <CardSvg card={card} mode={mode} side={side} colorBlindMode={colorBlindMode} />
            </svg>
          </button>
        );
      })}
    </div>
  );
});

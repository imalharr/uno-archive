import { FormEvent, useRef, useState } from 'react';
import {
  AckResponse,
  ChatMessage,
  REACTION_IDS,
  ReactionId,
} from '@uno-archive/shared';
import { REACTION_LABELS, ReactionGlyph } from './ReactionGlyphs';

export function ChatPanel({
  open,
  messages,
  onClose,
  onSendChat,
  onSendReaction,
}: {
  open: boolean;
  messages: ChatMessage[];
  onClose: () => void;
  onSendChat: (text: string) => Promise<AckResponse>;
  onSendReaction: (reactionId: ReactionId) => Promise<AckResponse>;
}) {
  const [draft, setDraft] = useState('');
  const [throttleNote, setThrottleNote] = useState<string | null>(null);
  const lastReactionAt = useRef(0);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    const res = await onSendChat(trimmed);
    if (res.ok) {
      setDraft('');
      setThrottleNote(null);
    } else if (res.code === 'RATE_LIMITED') {
      setThrottleNote('Slow down — 1 message per 0.7s.');
    } else {
      setThrottleNote(res.message);
    }
  };

  const handleReaction = async (id: ReactionId) => {
    const now = Date.now();
    if (now - lastReactionAt.current < 400) {
      setThrottleNote('Wait a moment before reacting again.');
      return;
    }
    lastReactionAt.current = now;
    const res = await onSendReaction(id);
    if (!res.ok && res.code === 'RATE_LIMITED') {
      setThrottleNote('Wait a moment before reacting again.');
    } else {
      setThrottleNote(null);
    }
  };

  return (
    <aside
      aria-label="Room chat"
      className="parchment-panel"
      style={{
        position: 'fixed',
        right: 12,
        bottom: 12,
        width: 'min(340px, calc(100vw - 24px))',
        maxHeight: '62dvh',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        zIndex: 42,
        padding: '14px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong className="font-serif" style={{ color: 'var(--accent-candle)' }}>
          Table chat
        </strong>
        <button type="button" className="btn btn-small" onClick={onClose}>
          Close
        </button>
      </div>

      {/* Reactions bar (8 custom SVG glyphs) */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }} role="group" aria-label="Reactions">
        {REACTION_IDS.map((id) => (
          <button
            key={id}
            type="button"
            className="btn btn-small"
            style={{ padding: '5px 7px' }}
            aria-label={`React: ${REACTION_LABELS[id]}`}
            title={REACTION_LABELS[id]}
            onClick={() => void handleReaction(id)}
          >
            <ReactionGlyph id={id} size={16} />
          </button>
        ))}
      </div>

      {/* Message list (escaped plain text, no HTML injection) */}
      <div
        style={{
          flex: '1 1 auto',
          overflowY: 'auto',
          minHeight: '120px',
          maxHeight: '220px',
          border: '1px solid var(--border-wood)',
          borderRadius: '4px',
          padding: '8px',
          background: '#120c08',
          fontSize: '0.84rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
        }}
      >
        {messages.length === 0 ? (
          <span style={{ color: 'var(--text-muted)' }}>No messages yet.</span>
        ) : (
          messages.map((m) => (
            <div key={m.id} style={{ wordBreak: 'break-word' }}>
              <strong style={{ color: 'var(--accent-candle)' }}>{m.playerName}: </strong>
              <span>{m.text}</span>
            </div>
          ))
        )}
      </div>

      {throttleNote && (
        <div role="status" style={{ fontSize: '0.78rem', color: '#ff9f94' }}>
          {throttleNote}
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', gap: '6px' }}>
        <input
          className="field-input"
          value={draft}
          maxLength={200}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Say something..."
          aria-label="Chat message"
          style={{ flex: 1, padding: '7px 9px', fontSize: '0.86rem' }}
        />
        <button type="submit" className="btn btn-primary btn-small" disabled={!draft.trim()}>
          Send
        </button>
      </form>
      <div style={{ textAlign: 'right', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
        {draft.length}/200
      </div>
    </aside>
  );
}

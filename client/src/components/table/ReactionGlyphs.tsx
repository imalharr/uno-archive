import { ReactionId } from '@uno-archive/shared';

export const REACTION_LABELS: Record<ReactionId, string> = {
  laugh: 'Laugh',
  cry: 'Cry',
  fire: 'Fire',
  skull: 'Skull',
  clap: 'Clap',
  eyes: 'Eyes',
  rage: 'Rage',
  gg: 'GG',
};

/**
 * Custom SVG glyphs for all 8 reactions in the candlelit dungeon-library style.
 * Zero Unicode emoji.
 */
export function ReactionGlyph({ id, size = 20 }: { id: ReactionId; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {id === 'laugh' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M8 14c1 2.2 2.5 3 4 3s3-.8 4-3H8z" fill="currentColor" />
          <path d="M8 9.5l2 1-2 1M16 9.5l-2 1 2 1" />
        </>
      )}
      {id === 'cry' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M9 16c1-1.2 2-1.7 3-1.7s2 .5 3 1.7" />
          <circle cx="9" cy="10" r="1" fill="currentColor" />
          <circle cx="15" cy="10" r="1" fill="currentColor" />
          <path d="M15.5 12.5v3" stroke="#68b6e0" />
        </>
      )}
      {id === 'fire' && (
        <path
          d="M12 3c2 3 5 5.2 5 9.5A5 5 0 0 1 7 12.5C7 9.5 9 7.8 9.8 6.5c.3 1.5 1.2 2.2 2.2 2.2 0-2-.5-3.8 0-5.7z"
          fill="#e6843c"
          stroke="#f5c678"
        />
      )}
      {id === 'skull' && (
        <>
          <path d="M6 12a6 6 0 1 1 12 0c0 2-1 3.3-2 4v2H8v-2c-1-.7-2-2-2-4z" />
          <circle cx="9.5" cy="11.5" r="1.3" fill="currentColor" />
          <circle cx="14.5" cy="11.5" r="1.3" fill="currentColor" />
          <path d="M10 18v2M14 18v2" />
        </>
      )}
      {id === 'clap' && (
        <>
          <path d="M8 14l4-7 2 1-3 5 4-4 2 2-5 6a4 4 0 0 1-5-1l1-2z" />
          <path d="M6 5l1.5 1.5M10 3v2M15 4l-1 1.5" stroke="#e6a84c" />
        </>
      )}
      {id === 'eyes' && (
        <>
          <ellipse cx="8" cy="12" rx="3.2" ry="4.5" />
          <ellipse cx="16" cy="12" rx="3.2" ry="4.5" />
          <circle cx="9" cy="12" r="1.4" fill="currentColor" />
          <circle cx="17" cy="12" r="1.4" fill="currentColor" />
        </>
      )}
      {id === 'rage' && (
        <>
          <circle cx="12" cy="12" r="9" stroke="#df4a3a" />
          <path d="M8 9l3 1.5M16 9l-3 1.5" stroke="#df4a3a" />
          <path d="M8.5 16c1.2-1.2 2.3-1.5 3.5-1.5s2.3.3 3.5 1.5" stroke="#df4a3a" />
        </>
      )}
      {id === 'gg' && (
        <text
          x="12"
          y="16"
          textAnchor="middle"
          fontSize="11"
          fontWeight="800"
          fill="currentColor"
          stroke="none"
          fontFamily="var(--font-serif)"
        >
          GG
        </text>
      )}
    </svg>
  );
}

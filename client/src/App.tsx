import { DEFAULT_SETTINGS, MODES } from '@uno-archive/shared';

export function App() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: '2rem' }}>
      <h1>UNO Archive</h1>
      <p>Modes loaded from shared engine: {MODES.join(', ')}</p>
      <p>Default starting hand: {DEFAULT_SETTINGS.startingHand} cards</p>
    </main>
  );
}

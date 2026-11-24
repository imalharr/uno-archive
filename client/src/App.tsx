import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { DevTablePage } from './pages/DevTablePage';
import { HomePage } from './pages/HomePage';
import { RoomPage } from './pages/RoomPage';
import { useAppStore } from './store/useAppStore';

function ServerGate({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const wakeStatus = useAppStore((s) => s.wakeStatus);
  const wakeStartedAt = useAppStore((s) => s.wakeStartedAt);
  const initWakeAndSocket = useAppStore((s) => s.initWakeAndSocket);
  const [elapsed, setElapsed] = useState(0);

  const isDevFixture = import.meta.env.DEV && location.pathname === '/dev/table';

  useEffect(() => {
    if (isDevFixture) return;
    void initWakeAndSocket();
  }, [isDevFixture, initWakeAndSocket]);

  useEffect(() => {
    if (wakeStatus !== 'waking' || !wakeStartedAt) return;
    const id = window.setInterval(() => {
      setElapsed(Math.floor((Date.now() - wakeStartedAt) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [wakeStatus, wakeStartedAt]);

  if (isDevFixture || wakeStatus === 'ready') {
    return <>{children}</>;
  }

  return (
    <main className="library-page">
      <div className="parchment-panel" style={{ textAlign: 'center', maxWidth: '380px' }}>
        <h1 style={{ margin: '0 0 8px', fontSize: '1.4rem', color: 'var(--accent-candle)' }}>
          Waking the server
        </h1>
        <p style={{ margin: '0 0 10px', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
          Lighting the candles in the archive...
        </p>
        <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
          Elapsed: {elapsed}s
        </p>
      </div>
    </main>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <ServerGate>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/room/:code" element={<RoomPage />} />
          {import.meta.env.DEV && <Route path="/dev/table" element={<DevTablePage />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ServerGate>
    </BrowserRouter>
  );
}

import { useEffect, useState } from 'react';
import { api, type Status } from './api';
import { ChatPanel } from './ChatPanel';
import { SetupWizard } from './SetupWizard';

const SETUP_DONE = 4;

export function App() {
  const [status, setStatus] = useState<Status | null>(null);
  const [step, setStep] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showSetup, setShowSetup] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkNote, setCheckNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([api.status(), api.setup()])
      .then(([s, w]) => {
        if (!live) return;
        setStatus(s);
        setStep(w.step);
        // "?setup=1" always opens the wizard, even after setup was finished once.
        const forceSetup = new URLSearchParams(location.search).has('setup');
        setShowSetup(w.step < SETUP_DONE || forceSetup);
      })
      .catch((e: Error) => live && setLoadError(e.message));
    return () => {
      live = false;
    };
  }, []);

  function moveStep(n: number) {
    setStep(n);
    api.setSetup(n).catch((e: Error) =>
      setCheckNote({ ok: false, text: `Could not save your setup step: ${e.message}. It may jump back after a reload.` }),
    );
  }

  async function checkNow() {
    setChecking(true);
    setCheckNote(null);
    try {
      const r = await api.check();
      setCheckNote({ ok: r.ok, text: r.ok ? (r.message ?? 'Connected.') : (r.error ?? 'Failed.') });
    } catch (e) {
      setCheckNote({ ok: false, text: (e as Error).message });
    } finally {
      setChecking(false);
    }
  }

  async function forgetKey() {
    try {
      setStatus(await api.deleteKey());
      setCheckNote(null);
    } catch (e) {
      setCheckNote({ ok: false, text: (e as Error).message });
    }
  }

  if (loadError) {
    return (
      <main className="shell">
        <h1>Agent Desk</h1>
        <div className="note err" role="alert">
          Could not reach the server: {loadError}. Is it running? Try: npm run dev
        </div>
        <button onClick={() => location.reload()}>Retry</button>
      </main>
    );
  }

  if (status === null || step === null) {
    return (
      <main className="shell">
        <h1>Agent Desk</h1>
        <p className="note load">Loading…</p>
      </main>
    );
  }

  return (
    <main className="shell">
      <header className="top">
        <h1>Agent Desk</h1>
        <div className="row">
          <span className="badge">{status.hasKey ? `Key ${status.maskedKey}` : 'No key'}</span>
          <button onClick={() => void checkNow()} disabled={checking || !status.hasKey}>
            {checking ? 'Checking…' : 'Check'}
          </button>
          <button onClick={() => setShowSetup((v) => !v)}>{showSetup ? 'Close setup' : 'Setup'}</button>
        </div>
      </header>
      {checkNote && (
        <div className={`note ${checkNote.ok ? 'ok' : 'err'}`} role={checkNote.ok ? 'status' : 'alert'}>
          {checkNote.text}
        </div>
      )}
      {showSetup && (
        <SetupWizard
          status={status}
          step={Math.min(step, 3)}
          onStep={moveStep}
          onStatus={setStatus}
          onDone={() => {
            moveStep(SETUP_DONE);
            setShowSetup(false);
          }}
        />
      )}
      <ChatPanel />
      {status.hasKey && (
        <div className="row">
          <span className="muted">
            {status.model} · key stays on the server ({status.keySource})
          </span>
          <button className="danger" onClick={() => void forgetKey()}>
            Forget key
          </button>
        </div>
      )}
    </main>
  );
}

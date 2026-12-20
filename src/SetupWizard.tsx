import { useState } from 'react';
import { api, type Status } from './api';

const STEP_NAMES = ['Choose', 'Check', 'Key', 'Hello'];

type Props = { status: Status; step: number; onStep: (n: number) => void; onStatus: (s: Status) => void; onDone: () => void };

export function SetupWizard({ status, step, onStep, onStatus, onDone }: Props) {
  const [baseUrl, setBaseUrl] = useState(status.baseUrl);
  const [model, setModel] = useState(status.model);
  const [keyDraft, setKeyDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-label="First-run setup">
      <div className="steps">
        {STEP_NAMES.map((n, i) => (
          <button
            key={n}
            type="button"
            className={i === step ? 'on' : ''}
            aria-current={i === step ? 'step' : undefined}
            disabled={busy}
            onClick={() => onStep(i)}
          >
            {i + 1}. {n}
          </button>
        ))}
      </div>
      <h2>Set up your agent</h2>
      {busy && <p className="note load">Working…</p>}
      {error && <div className="note err" role="alert">{error}</div>}
      {note && <div className={`note ${note.ok ? 'ok' : 'err'}`} role="status">{note.text}</div>}

      {step === 0 && (
        <div>
          <p className="muted">Pick the AI endpoint and model. Defaults work with an OpenAI-style API.</p>
          <label htmlFor="baseUrl">Endpoint address</label>
          <input id="baseUrl" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
          <label htmlFor="model">Model name</label>
          <input id="model" value={model} onChange={(e) => setModel(e.target.value)} />
          <p />
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                onStatus(await api.setConfig(baseUrl.trim(), model.trim()));
                onStep(1);
              })
            }
          >
            Save and continue
          </button>
        </div>
      )}

      {step === 1 && (
        <div>
          <p className="muted">Check that the endpoint can be reached. No key is needed for this.</p>
          <div className="row">
            <button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const r = await api.probe();
                  setNote({ ok: r.ok, text: r.ok ? (r.message ?? 'Reachable.') : (r.error ?? 'Unreachable.') });
                })
              }
            >
              Check reachability
            </button>
            <button className="primary" disabled={busy} onClick={() => onStep(2)}>
              Continue
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div>
          <p className="muted">
            Paste your API key. It is stored on the server only — this page will show just the last 4
            characters.
          </p>
          {status.hasKey && <p className="badge">Saved key: {status.maskedKey}</p>}
          <label htmlFor="apiKey">API key</label>
          <input
            id="apiKey"
            type="password"
            autoComplete="off"
            value={keyDraft}
            placeholder="Paste key here"
            onChange={(e) => setKeyDraft(e.target.value)}
          />
          <p />
          <div className="row">
            <button
              className="primary"
              disabled={busy || keyDraft.trim().length < 8}
              onClick={() =>
                void run(async () => {
                  onStatus(await api.saveKey(keyDraft.trim()));
                  setKeyDraft('');
                  onStep(3);
                })
              }
            >
              Save key
            </button>
            {status.hasKey && (
              <button disabled={busy} onClick={() => onStep(3)}>
                Use saved key
              </button>
            )}
          </div>
        </div>
      )}

      {step === 3 && (
        <div>
          <p className="muted">Last step: confirm the key works, then say hello.</p>
          <div className="row">
            <button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const r = await api.check();
                  setNote({ ok: r.ok, text: r.ok ? (r.message ?? 'Connected.') : (r.error ?? 'Failed.') });
                })
              }
            >
              Check connection
            </button>
            <button className="primary" disabled={busy} onClick={onDone}>
              Start chatting
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

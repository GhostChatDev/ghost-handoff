// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SetupWizard } from '../src/SetupWizard';
import type { Status } from '../src/api';

const baseStatus: Status = {
  hasKey: false,
  maskedKey: null,
  keySource: 'none',
  baseUrl: 'https://api.example.com/v1',
  model: 'test-model',
};

function mockRoutes() {
  const state = { step: 0, status: { ...baseStatus } };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = String(url);
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      const ok = (b: unknown) =>
        new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
      if (path === '/api/config') {
        state.status = { ...state.status, baseUrl: String(body.baseUrl), model: String(body.model) };
        return ok(state.status);
      }
      if (path === '/api/probe') return ok({ ok: true, message: 'Endpoint reachable.' });
      if (path === '/api/keys' && init?.method === 'POST') {
        state.status = { ...state.status, hasKey: true, maskedKey: '…wxyz', keySource: 'saved' };
        return ok(state.status);
      }
      if (path === '/api/check') return ok({ ok: true, message: 'Connected.' });
      if (path === '/api/setup' && init?.method === 'POST') {
        state.step = Number(body.step);
        return ok({ step: state.step });
      }
      if (path === '/api/setup') return ok({ step: state.step });
      throw new Error(`no route ${path}`);
    }),
  );
  return state;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('step 5: first-run wizard', () => {
  it('walks all 4 steps: choose, check, key, hello', async () => {
    const state = mockRoutes();
    const steps: number[] = [];
    let done = false;
    const { rerender } = render(
      <SetupWizard
        status={state.status}
        step={0}
        onStep={(n) => {
          steps.push(n);
          void fetch('/api/setup', { method: 'POST', body: JSON.stringify({ step: n }) });
        }}
        onStatus={(s) => {
          state.status = s;
        }}
        onDone={() => {
          done = true;
        }}
      />,
    );
    const rerenderAt = (n: number) =>
      rerender(
        <SetupWizard
          status={state.status}
          step={n}
          onStep={(s) => {
            steps.push(s);
            void fetch('/api/setup', { method: 'POST', body: JSON.stringify({ step: s }) });
          }}
          onStatus={(s) => {
            state.status = s;
          }}
          onDone={() => {
            done = true;
          }}
        />,
      );

    // 1. choose
    fireEvent.click(screen.getByRole('button', { name: /Save and continue/i }));
    await waitFor(() => expect(steps).toContain(1));
    rerenderAt(1);
    // 2. check
    fireEvent.click(screen.getByRole('button', { name: /Check reachability/i }));
    await waitFor(() => expect(screen.getByText(/Endpoint reachable/i)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(steps).toContain(2));
    rerenderAt(2);
    // 3. key
    fireEvent.change(screen.getByLabelText('API key'), { target: { value: 'sk-test-1234wxyz' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save key' }));
    await waitFor(() => expect(steps).toContain(3));
    rerenderAt(3);
    // 4. hello
    fireEvent.click(screen.getByRole('button', { name: /Check connection/i }));
    await waitFor(() => expect(screen.getByText('Connected.')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Start chatting/i }));
    expect(done).toBe(true);
    expect(steps).toEqual([1, 2, 3]);
    // reload keeps the right step (server remembered it)
    const kept = (await (await fetch('/api/setup')).json()) as { step: number };
    expect(kept.step).toBe(3);
    // The real reload proof (App remount against a remembering server) is in tests/wizardReload.test.tsx.
  });

  it('shows a clear error when a step fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: 'bad address' }), { status: 400 })),
    );
    render(
      <SetupWizard status={baseStatus} step={0} onStep={() => undefined} onStatus={() => undefined} onDone={() => undefined} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Save and continue/i }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('bad address'));
  });
});

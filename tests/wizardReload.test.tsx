// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../src/App';

// A stand-in server that REALLY remembers the step: POST writes it, GET reads it.
// If the app stopped saving the step, the remount below would show step 1 again.
function serverThatRemembers() {
  const state = { step: 0 };
  const status = {
    hasKey: false,
    maskedKey: null,
    keySource: 'none',
    baseUrl: 'https://api.example.com/v1',
    model: 'test-model',
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = String(url).split('?')[0];
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      const ok = (b: unknown) =>
        new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
      if (path === '/api/status') return ok(status);
      if (path === '/api/history') return ok({ messages: [] });
      if (path === '/api/config') return ok(status);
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

describe('the wizard step survives a page reload (real App, remembering server)', () => {
  it('walk to step 2, remount the app, and step 2 is still shown', async () => {
    const state = serverThatRemembers();
    const first = render(<App />);
    await waitFor(() => expect(screen.getByRole('button', { name: /Save and continue/i })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Save and continue/i }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.getByLabelText('API key')).toBeTruthy());
    expect(state.step).toBe(2);

    // "reload": tear the page down and mount a fresh App against the same server state
    first.unmount();
    render(<App />);
    await waitFor(() => expect(screen.getByLabelText('API key')).toBeTruthy());
    expect(screen.getByRole('button', { name: '3. Key' }).getAttribute('aria-current')).toBe('step');
  });

  it('shows an error when the step cannot be saved, instead of silently losing it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const path = String(url).split('?')[0];
        const ok = (b: unknown) =>
          new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
        if (path === '/api/status')
          return ok({ hasKey: false, maskedKey: null, keySource: 'none', baseUrl: 'https://api.example.com/v1', model: 'm' });
        if (path === '/api/history') return ok({ messages: [] });
        if (path === '/api/setup' && init?.method === 'POST')
          return new Response(JSON.stringify({ error: 'disk full' }), { status: 500, headers: { 'content-type': 'application/json' } });
        if (path === '/api/setup') return ok({ step: 0 });
        throw new Error(`no route ${path}`);
      }),
    );
    render(<App />);
    await waitFor(() => expect(screen.getByRole('button', { name: '2. Check' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: '2. Check' }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toMatch(/could not save your setup step/i),
    );
  });
});

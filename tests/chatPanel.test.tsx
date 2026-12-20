// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ChatPanel } from '../src/ChatPanel';

function mockFetch(routes: Record<string, () => { status?: number; body: unknown }>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const path = String(url).split('?')[0];
      const route = routes[path];
      if (!route) throw new Error(`no route for ${path}`);
      const { status = 200, body } = route();
      return new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('step 4: chat screen states', () => {
  it('shows loading, then the empty state', async () => {
    let release!: (v: unknown) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise((r) => (release = r))),
    );
    render(<ChatPanel />);
    expect(screen.getByText(/Loading history/i)).toBeTruthy();
    release(
      new Response(JSON.stringify({ messages: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    await waitFor(() => expect(screen.getByText(/No messages yet/i)).toBeTruthy());
  });

  it('sends a message and shows the reply', async () => {
    mockFetch({
      '/api/history': () => ({ body: { messages: [] } }),
      '/api/chat': () => ({ body: { reply: 'Echo: Hi agent' } }),
    });
    render(<ChatPanel />);
    await waitFor(() => expect(screen.getByText(/No messages yet/i)).toBeTruthy());
    fireEvent.change(screen.getByLabelText(/Your message/i), { target: { value: 'Hi agent' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(screen.getByText(/Waiting for the agent/i)).toBeTruthy();
    await waitFor(() => expect(screen.getByText('Echo: Hi agent')).toBeTruthy());
    expect(screen.getByText('Hi agent')).toBeTruthy();
  });

  it('shows a plain error when the server fails', async () => {
    mockFetch({
      '/api/history': () => ({ body: { messages: [] } }),
      '/api/chat': () => ({ status: 502, body: { error: 'The AI service rejected the key.' } }),
    });
    render(<ChatPanel />);
    await waitFor(() => expect(screen.getByText(/No messages yet/i)).toBeTruthy());
    fireEvent.change(screen.getByLabelText(/Your message/i), { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('rejected the key'),
    );
  });

  it('shows an error when history cannot load', async () => {
    mockFetch({ '/api/history': () => ({ status: 500, body: { error: 'store broken' } }) });
    render(<ChatPanel />);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('store broken'));
  });

  it('a send made while history is still loading keeps both the old history and the new exchange', async () => {
    let releaseHistory!: (r: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const path = String(url).split('?')[0];
        const ok = (b: unknown) =>
          new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
        if (path === '/api/history') return new Promise<Response>((r) => (releaseHistory = r));
        if (path === '/api/chat') return Promise.resolve(ok({ reply: 'Echo: early bird' }));
        throw new Error(`no route ${path}`);
      }),
    );
    render(<ChatPanel />);
    expect(screen.getByText(/Loading history/i)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Your message/i), { target: { value: 'early bird' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(screen.getByText('Echo: early bird')).toBeTruthy());
    // the late history arrives: it must not wipe the new exchange
    releaseHistory(
      new Response(JSON.stringify({ messages: [{ role: 'agent', text: 'Older saved reply', at: 1 }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    await waitFor(() => expect(screen.getByText('Older saved reply')).toBeTruthy());
    expect(screen.getByText('early bird')).toBeTruthy();
    expect(screen.getByText('Echo: early bird')).toBeTruthy();
  });

  it('a failed send puts the text back in the box so nothing must be retyped', async () => {
    mockFetch({
      '/api/history': () => ({ body: { messages: [] } }),
      '/api/chat': () => ({ body: { ok: false, error: 'No API key saved yet. Add one in setup first.' } }),
    });
    render(<ChatPanel />);
    await waitFor(() => expect(screen.getByText(/No messages yet/i)).toBeTruthy());
    const box = screen.getByLabelText(/Your message/i) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'A long thought I do not want to retype' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('No API key'));
    expect(box.value).toBe('A long thought I do not want to retype');
    // the failed bubble is removed from the list, so a retry cannot show it twice
    expect(screen.queryByText('A long thought I do not want to retype', { selector: '.msg' })).toBeNull();
  });
});

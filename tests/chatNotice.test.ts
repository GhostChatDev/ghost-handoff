import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDeskApp } from '../server/app';

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'desk-notice-'));
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('sending without a key is a notice, not a failed request', () => {
  it('returns 200 with ok:false and a plain message, and keeps the message', async () => {
    const app = createDeskApp({ dataDir: dir, env: {} });
    const res = await app.request('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'Hello before setup' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; error: string };
    expect(body.ok).toBe(false);
    expect(body.error).toMatch(/key/i);
    const hist = (await (await app.request('/api/history')).json()) as {
      messages: { role: string; text: string }[];
    };
    // A failed send stores nothing: the text lives in the composer until a send succeeds,
    // so retrying it can never duplicate the message in history.
    expect(hist.messages).toHaveLength(0);
    expect(hist.messages.map((m) => m.text)).toEqual([]);
    expect(JSON.stringify(hist)).not.toContain('Hello before setup');
  });

  it('a real bad input is still a 400', async () => {
    const app = createDeskApp({ dataDir: dir, env: {} });
    const res = await app.request('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: '' }),
    });
    expect(res.status).toBe(400);
  });
});

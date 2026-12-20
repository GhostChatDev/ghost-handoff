import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDeskApp } from '../server/app';
import { startFakeAgent } from './helpers/fakeAgent';

const KEY = 'right-key-1234';
let fake: Awaited<ReturnType<typeof startFakeAgent>>;
let dir: string;

beforeAll(async () => {
  fake = await startFakeAgent(KEY);
  dir = mkdtempSync(join(tmpdir(), 'desk-retry-'));
});
afterAll(async () => {
  await fake.close();
  rmSync(dir, { recursive: true, force: true });
});

function app(key?: string) {
  return createDeskApp({ dataDir: dir, env: { key, baseUrl: fake.url } });
}

async function send(a: ReturnType<typeof app>, message: string) {
  return a.request('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message }),
  });
}

type Hist = { messages: { role: string; text: string }[] };

describe('retrying a failed send does not duplicate the message', () => {
  it('no key, then key saved, then Send again: history is user+agent, once', async () => {
    const a = app();
    const first = await send(a, 'Hello');
    expect(first.status).toBe(200);
    expect(((await first.json()) as { ok: boolean }).ok).toBe(false);
    // a failed send must not leave the message in saved history
    let hist = (await (await a.request('/api/history')).json()) as Hist;
    expect(hist.messages).toHaveLength(0);

    await a.request('/api/keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: KEY }),
    });
    const second = await send(a, 'Hello');
    expect(second.status).toBe(200);
    hist = (await (await a.request('/api/history')).json()) as Hist;
    expect(hist.messages.map((m) => `${m.role}:${m.text}`)).toEqual(['user:Hello', 'agent:Echo: Hello']);
  });
});

describe('the origin guard rejects rebinding and understands IPv6', () => {
  it('a rebinding page (own hostname, resolves to loopback) is refused', async () => {
    const res = await app(KEY).request('/api/config', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        host: 'evil.example:3001',
        origin: 'http://evil.example:3001',
      },
      body: JSON.stringify({ baseUrl: 'https://evil.example/v1' }),
    });
    expect(res.status).toBe(403);
    const status = (await (await app(KEY).request('/api/status')).json()) as { baseUrl: string };
    expect(status.baseUrl).toBe(fake.url);
  });

  it('the app opened at http://[::1]:3001 can write', async () => {
    const res = await app(KEY).request('/api/setup', {
      method: 'POST',
      headers: { 'content-type': 'application/json', host: '[::1]:3001', origin: 'http://[::1]:3001' },
      body: JSON.stringify({ step: 1 }),
    });
    expect(res.status).toBe(200);
  });

  it('localhost and 127.0.0.1 origins still work', async () => {
    for (const origin of ['http://localhost:5173', 'http://127.0.0.1:5173']) {
      const res = await app(KEY).request('/api/setup', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin },
        body: JSON.stringify({ step: 1 }),
      });
      expect(res.status).toBe(200);
    }
  });
});

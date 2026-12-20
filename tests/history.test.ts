import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDeskApp } from '../server/app';
import { startFakeAgent } from './helpers/fakeAgent';

const KEY = 'desk-history-key-5511';
let fake: Awaited<ReturnType<typeof startFakeAgent>>;
let dir: string;

beforeAll(async () => {
  fake = await startFakeAgent(KEY);
  dir = mkdtempSync(join(tmpdir(), 'desk-history-'));
});
afterAll(async () => {
  await fake.close();
  rmSync(dir, { recursive: true, force: true });
});

function freshApp() {
  return createDeskApp({ dataDir: dir, env: { key: KEY, baseUrl: fake.url, model: 'fake-model' } });
}

describe('step 6: history survives a restart', () => {
  it('a new server instance reads the same messages back', async () => {
    const first = freshApp();
    const res = await first.request('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'Remember this' }),
    });
    expect(res.status).toBe(200);

    // "restart": throw the app away, build a new one over the same data dir
    const second = freshApp();
    const hist = (await (await second.request('/api/history')).json()) as {
      messages: { role: string; text: string }[];
    };
    expect(hist.messages.length).toBe(2);
    expect(hist.messages[0]).toMatchObject({ role: 'user', text: 'Remember this' });
    expect(hist.messages[1]).toMatchObject({ role: 'agent', text: 'Echo: Remember this' });
  });

  it('wizard step survives a restart too', async () => {
    const first = freshApp();
    await first.request('/api/setup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ step: 2 }),
    });
    const second = freshApp();
    const kept = (await (await second.request('/api/setup')).json()) as { step: number };
    expect(kept.step).toBe(2);
  });

  it('rejects bad step values', async () => {
    const a = freshApp();
    for (const step of [-1, 5, 1.5, 'two']) {
      const res = await a.request('/api/setup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ step }),
      });
      expect(res.status).toBe(400);
    }
  });
});

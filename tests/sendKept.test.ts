import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDeskApp } from '../server/app';
import { startFakeAgent } from './helpers/fakeAgent';

async function send(app: ReturnType<typeof createDeskApp>, message: string) {
  return app.request('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message }),
  });
}

type Hist = { messages: { role: string; text: string }[] };

// A failed send keeps the text in the composer, not in history: storing it here
// would duplicate the message when the person retries after fixing the key.
describe('a failed send keeps the text for retry without duplicating history', () => {
  let dir: string;
  let fake: Awaited<ReturnType<typeof startFakeAgent>>;

  beforeEach(async () => {
    fake = await startFakeAgent('right-key-1234');
    dir = mkdtempSync(join(tmpdir(), 'desk-kept-'));
  });
  afterEach(async () => {
    await fake.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('no key: plain notice, nothing stored, a later successful send appears once', async () => {
    const first = createDeskApp({ dataDir: dir, env: { baseUrl: fake.url } });
    const res = await send(first, 'Typed with no key');
    expect(res.status).toBe(200);
    expect(((await res.json()) as { ok: boolean }).ok).toBe(false);
    const second = createDeskApp({ dataDir: dir, env: { baseUrl: fake.url } });
    let hist = (await (await second.request('/api/history')).json()) as Hist;
    expect(hist.messages).toHaveLength(0);
    // fix the key and send the same text again: exactly one user + one agent message
    await second.request('/api/keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: 'right-key-1234' }),
    });
    expect((await send(second, 'Typed with no key')).status).toBe(200);
    hist = (await (await second.request('/api/history')).json()) as Hist;
    expect(hist.messages.map((m) => m.role)).toEqual(['user', 'agent']);
  });

  it('wrong key: 502, nothing stored, no agent reply', async () => {
    const app = createDeskApp({ dataDir: dir, env: { key: 'wrong-key', baseUrl: fake.url } });
    expect((await send(app, 'Typed with wrong key')).status).toBe(502);
    const hist = (await (await app.request('/api/history')).json()) as Hist;
    expect(hist.messages).toHaveLength(0);
  });
});

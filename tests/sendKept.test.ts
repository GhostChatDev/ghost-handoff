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

describe('a failed send keeps what the person wrote', () => {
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

  it('no key: error is shown, the message is still in history after a restart', async () => {
    const first = createDeskApp({ dataDir: dir, env: { baseUrl: fake.url } });
    const res = await send(first, 'Typed with no key');
    expect(res.status).toBe(200);
    expect(((await res.json()) as { ok: boolean }).ok).toBe(false);
    const second = createDeskApp({ dataDir: dir, env: { baseUrl: fake.url } });
    const hist = (await (await second.request('/api/history')).json()) as Hist;
    expect(hist.messages).toHaveLength(1);
    expect(hist.messages[0]).toMatchObject({ role: 'user', text: 'Typed with no key' });
  });

  it('wrong key: 502, user message kept, no agent reply stored', async () => {
    const app = createDeskApp({ dataDir: dir, env: { key: 'wrong-key', baseUrl: fake.url } });
    expect((await send(app, 'Typed with wrong key')).status).toBe(502);
    const hist = (await (await app.request('/api/history')).json()) as Hist;
    expect(hist.messages.map((m) => m.text)).toEqual(['Typed with wrong key']);
  });
});

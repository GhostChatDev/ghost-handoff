import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDeskApp } from '../server/app';
import { startFakeAgent } from './helpers/fakeAgent';

let fake: Awaited<ReturnType<typeof startFakeAgent>>;
let dir: string;

beforeAll(async () => {
  fake = await startFakeAgent('right-key-1234');
  dir = mkdtempSync(join(tmpdir(), 'desk-kept-'));
});
afterAll(async () => {
  await fake.close();
  rmSync(dir, { recursive: true, force: true });
});

async function send(app: ReturnType<typeof createDeskApp>, message: string) {
  return app.request('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message }),
  });
}

describe('a failed send keeps what the person wrote', () => {
  it('no key: error is shown, the message is still in history after a restart', async () => {
    const first = createDeskApp({ dataDir: dir, env: { baseUrl: fake.url } });
    expect((await send(first, 'Typed with no key')).status).toBe(400);
    const second = createDeskApp({ dataDir: dir, env: { baseUrl: fake.url } });
    const hist = (await (await second.request('/api/history')).json()) as {
      messages: { role: string; text: string }[];
    };
    expect(hist.messages).toHaveLength(1);
    expect(hist.messages[0]).toMatchObject({ role: 'user', text: 'Typed with no key' });
  });

  it('wrong key: 502, user message kept, no agent reply stored', async () => {
    const app = createDeskApp({ dataDir: dir, env: { key: 'wrong-key', baseUrl: fake.url } });
    expect((await send(app, 'Typed with wrong key')).status).toBe(502);
    const hist = (await (await app.request('/api/history')).json()) as {
      messages: { role: string; text: string }[];
    };
    expect(hist.messages.map((m) => m.text)).toEqual(['Typed with no key', 'Typed with wrong key']);
  });
});

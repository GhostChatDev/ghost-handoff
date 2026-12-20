import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDeskApp } from '../server/app';
import { startFakeAgent } from './helpers/fakeAgent';

const KEY = 'desk-check-key-77b2';
let fake: Awaited<ReturnType<typeof startFakeAgent>>;
let dir: string;

beforeAll(async () => {
  fake = await startFakeAgent(KEY);
  dir = mkdtempSync(join(tmpdir(), 'desk-check-'));
});
afterAll(async () => {
  await fake.close();
  rmSync(dir, { recursive: true, force: true });
});

function app(key?: string, baseUrl = fake.url) {
  return createDeskApp({ dataDir: dir, env: { key, baseUrl, model: 'fake-model' } });
}

async function check(a: ReturnType<typeof app>) {
  const res = await a.request('/api/check', { method: 'POST' });
  return { status: res.status, body: (await res.json()) as { ok: boolean; message?: string; error?: string; kind?: string } };
}

describe('step 3: connection check', () => {
  it('ok: a clear connected message', async () => {
    const { status, body } = await check(app(KEY));
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.message).toMatch(/connected/i);
  });

  it('wrong key: a different, clear message', async () => {
    const { status, body } = await check(app('wrong-key-000000'));
    expect(status).toBe(200);
    expect(body.ok).toBe(false);
    expect(body.kind).toBe('wrong-key');
    expect(body.error).toMatch(/rejected/i);
  });

  it('unreachable: a third, different message', async () => {
    const { status, body } = await check(app(KEY, 'http://127.0.0.1:9/v1'));
    expect(status).toBe(200);
    expect(body.ok).toBe(false);
    expect(body.kind).toBe('unreachable');
    expect(body.error).toMatch(/reach/i);
  });

  it('the three messages are all different', async () => {
    const ok = await check(app(KEY));
    const bad = await check(app('wrong-key-000000'));
    const down = await check(app(KEY, 'http://127.0.0.1:9/v1'));
    const texts = [ok.body.message, bad.body.error, down.body.error];
    expect(new Set(texts).size).toBe(3);
  });

  it('no key saved: asks for a key, does not call out', async () => {
    const { body } = await check(app(undefined));
    expect(body.ok).toBe(false);
    expect(body.error).toMatch(/key/i);
  });
});

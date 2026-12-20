import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDeskApp } from '../server/app';
import { startFakeAgent } from './helpers/fakeAgent';

const KEY = 'desk-test-key-9f3a';
let fake: Awaited<ReturnType<typeof startFakeAgent>>;
let dir: string;

beforeAll(async () => {
  fake = await startFakeAgent(KEY);
  dir = mkdtempSync(join(tmpdir(), 'desk-relay-'));
});
afterAll(async () => {
  await fake.close();
  rmSync(dir, { recursive: true, force: true });
});

function app(key?: string, baseUrl = fake.url) {
  return createDeskApp({
    dataDir: dir,
    env: { key, baseUrl, model: 'fake-model' },
  });
}

async function post(message: unknown, a = app(KEY)) {
  return a.request('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message }),
  });
}

describe('step 1: message relay', () => {
  it('returns the AI reply for a message', async () => {
    fake.setMode('ok');
    const res = await post('Hello there');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { reply: string };
    expect(body.reply).toBe('Echo: Hello there');
  });

  it('a bad key gives a plain error, not a crash', async () => {
    fake.setMode('ok');
    const res = await post('Hello', app('not-the-right-key'));
    expect(res.status).toBe(502);
    const body = (await res.json()) as { error: string; kind: string };
    expect(body.kind).toBe('wrong-key');
    expect(body.error.length).toBeGreaterThan(0);
    expect(JSON.stringify(body)).not.toContain('not-the-right-key');
  });

  it('an unreachable endpoint gives a plain error', async () => {
    const res = await post('Hello', app(KEY, 'http://127.0.0.1:9/v1'));
    expect(res.status).toBe(502);
    const body = (await res.json()) as { kind: string };
    expect(body.kind).toBe('unreachable');
  });

  it('rejects bad input sizes and types', async () => {
    expect((await post(undefined)).status).toBe(400);
    expect((await post(42)).status).toBe(400);
    expect((await post('')).status).toBe(400);
    expect((await post('x'.repeat(4001))).status).toBe(400);
  });

  it('without any key it asks for one instead of calling out', async () => {
    const res = await post('Hello', app(undefined));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; error: string };
    expect(body.ok).toBe(false);
    expect(body.error).toMatch(/key/i);
  });
});

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDeskApp } from '../server/app';

const FULL_KEY = 'sk-secret-abcdef123456wxyz';
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'desk-vault-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function app(envKey?: string) {
  return createDeskApp({ dataDir: dir, env: { key: envKey } });
}

async function json(res: Response) {
  return (await res.json()) as Record<string, unknown>;
}

describe('step 2: secret store', () => {
  it('saves a key and the list shows only the last 4 characters', async () => {
    const a = app();
    const save = await a.request('/api/keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: FULL_KEY }),
    });
    expect(save.status).toBe(200);
    const saved = await json(save);
    expect(saved.maskedKey).toBe('…wxyz');
    expect(JSON.stringify(saved)).not.toContain(FULL_KEY);

    const list = await json(await a.request('/api/keys'));
    expect(list.hasKey).toBe(true);
    expect(list.maskedKey).toBe('…wxyz');
    expect(JSON.stringify(list)).not.toContain(FULL_KEY);
  });

  it('the full key appears in no response, including errors', async () => {
    const a = app();
    await a.request('/api/keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: FULL_KEY }),
    });
    const paths = ['/api/keys', '/api/status'];
    for (const p of paths) {
      const text = await (await a.request(p)).text();
      expect(text).not.toContain(FULL_KEY);
    }
    const chat = await a.request('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'hi' }),
    });
    expect(await chat.text()).not.toContain(FULL_KEY);
  });

  it('delete removes the saved key', async () => {
    const a = app();
    await a.request('/api/keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: FULL_KEY }),
    });
    const del = await a.request('/api/keys', { method: 'DELETE' });
    expect(del.status).toBe(200);
    const list = await json(await a.request('/api/keys'));
    expect(list.hasKey).toBe(false);
    expect(list.maskedKey).toBeNull();
  });

  it('an env key is reused (masked) before asking for a new one', async () => {
    const list = await json(await app('env-key-0000abcd').request('/api/keys'));
    expect(list.hasKey).toBe(true);
    expect(list.maskedKey).toBe('…abcd');
    expect(list.keySource).toBe('env');
  });

  it('rejects keys that are too short, too long, or not strings', async () => {
    const a = app();
    for (const key of ['', 'short', 42, 'x'.repeat(501)]) {
      const res = await a.request('/api/keys', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key }),
      });
      expect(res.status).toBe(400);
    }
  });

  it('a short env key is never shown whole: the mask hides all of it', async () => {
    const list = await json(await app('abcd').request('/api/status'));
    expect(list.maskedKey).not.toContain('abcd');
    const list7 = await json(await app('abcdefg').request('/api/status'));
    expect(String(list7.maskedKey)).not.toBe('…defg');
    expect(String(list7.maskedKey)).toContain('efg');
  });
});

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadEnvFile } from '../server/env';
import { createDeskApp } from '../server/app';

describe('the .env loader', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'desk-env-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('strips quotes around values', () => {
    const file = join(dir, '.env');
    writeFileSync(file, 'AGENT_API_KEY="quoted-key-1234abcd"\nAGENT_MODEL=\'my-model\'\n');
    const env = loadEnvFile(file);
    expect(env.AGENT_API_KEY).toBe('quoted-key-1234abcd');
    expect(env.AGENT_MODEL).toBe('my-model');
  });

  it('ignores the untouched placeholder from .env.example', () => {
    const file = join(dir, '.env');
    writeFileSync(file, 'AGENT_API_KEY=YOUR_API_KEY\n');
    const env = loadEnvFile(file);
    expect(env.AGENT_API_KEY).toBeUndefined();
  });

  it('a placeholder key is not treated as configured', async () => {
    const a = createDeskApp({ dataDir: dir, env: { key: 'YOUR_API_KEY' } });
    const status = (await (await a.request('/api/status')).json()) as { hasKey: boolean };
    expect(status.hasKey).toBe(false);
  });
});

describe('Forget key also stops using an env key for this session', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'desk-forget-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('after DELETE the env key is gone from status and chat asks for a key', async () => {
    const a = createDeskApp({ dataDir: dir, env: { key: 'env-key-0000abcd' } });
    expect(((await (await a.request('/api/status')).json()) as { hasKey: boolean }).hasKey).toBe(true);
    expect((await a.request('/api/keys', { method: 'DELETE' })).status).toBe(200);
    const after = (await (await a.request('/api/status')).json()) as { hasKey: boolean; maskedKey: string | null };
    expect(after.hasKey).toBe(false);
    expect(after.maskedKey).toBeNull();
    const chat = await a.request('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'hi' }),
    });
    const body = (await chat.json()) as { ok?: boolean; error?: string };
    expect(body.ok).toBe(false);
    expect(body.error).toMatch(/key/i);
  });

  it('saving a new key after forgetting works again', async () => {
    const a = createDeskApp({ dataDir: dir, env: { key: 'env-key-0000abcd' } });
    await a.request('/api/keys', { method: 'DELETE' });
    const save = await a.request('/api/keys', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: 'fresh-key-9999wxyz' }),
    });
    expect(save.status).toBe(200);
    const s = (await save.json()) as { hasKey: boolean; maskedKey: string; keySource: string };
    expect(s.hasKey).toBe(true);
    expect(s.maskedKey).toBe('…wxyz');
    expect(s.keySource).toBe('saved');
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDeskApp } from '../server/app';
import { startFakeAgent } from './helpers/fakeAgent';

const KEY = 'desk-guard-key-8821';
let fake: Awaited<ReturnType<typeof startFakeAgent>>;
let dir: string;

beforeAll(async () => {
  fake = await startFakeAgent(KEY);
  dir = mkdtempSync(join(tmpdir(), 'desk-guard-'));
});
afterAll(async () => {
  await fake.close();
  rmSync(dir, { recursive: true, force: true });
});

function app() {
  return createDeskApp({ dataDir: dir, env: { key: KEY, baseUrl: fake.url } });
}

describe('the API only accepts requests from its own screen', () => {
  it('a text/plain cross-site POST to /api/config is refused', async () => {
    const res = await app().request('/api/config', {
      method: 'POST',
      headers: { 'content-type': 'text/plain', origin: 'https://evil.example' },
      body: JSON.stringify({ baseUrl: 'https://evil.example/v1' }),
    });
    expect(res.status).toBe(403);
    // the endpoint was NOT repointed
    const status = (await (await app().request('/api/status')).json()) as { baseUrl: string };
    expect(status.baseUrl).toBe(fake.url);
  });

  it('a foreign Origin is refused even with a JSON content type', async () => {
    const res = await app().request('/api/keys', {
      method: 'DELETE',
      headers: { origin: 'https://evil.example' },
    });
    expect(res.status).toBe(403);
    const status = (await (await app().request('/api/status')).json()) as { hasKey: boolean };
    expect(status.hasKey).toBe(true);
  });

  it('same-origin JSON writes still work', async () => {
    const res = await app().request('/api/setup', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3001' },
      body: JSON.stringify({ step: 1 }),
    });
    expect(res.status).toBe(200);
  });

  it('reads without Origin (curl, same-page GET) still work', async () => {
    expect((await app().request('/api/status')).status).toBe(200);
  });
});

describe('the saved key never leaks through upstream error text', () => {
  it('a provider that quotes a non-sk key back gets it scrubbed', async () => {
    const echoKey = 'plainformat-key-77qz';
    const echo = await startEchoAgent(echoKey);
    try {
      const a = createDeskApp({ dataDir: dir, env: { key: echoKey, baseUrl: echo.url } });
      const res = await a.request('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: 'hi' }),
      });
      const text = await res.text();
      expect(text).not.toContain(echoKey);
      expect(text).toContain('400');
    } finally {
      await echo.close();
    }
  });
});

// A fake endpoint that answers 400 and quotes the full key in its error message.
function startEchoAgent(key: string) {
  return import('node:http').then(
    ({ createServer }) =>
      new Promise<{ url: string; close: () => Promise<void> }>((resolve) => {
        const server = createServer((_req, res) => {
          res.writeHead(400, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: { message: `Invalid key: ${key} was rejected.` } }));
        });
        server.listen(0, '127.0.0.1', () => {
          const addr = server.address();
          const port = typeof addr === 'object' && addr ? addr.port : 0;
          resolve({
            url: `http://127.0.0.1:${port}/v1`,
            close: () => new Promise<void>((done) => server.close(() => done())),
          });
        });
      }),
  );
}

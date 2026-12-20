import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDeskApp } from '../server/app';

function app(dir: string) {
  return createDeskApp({ dataDir: dir, env: {} });
}

describe('DNS rebinding cannot read either: the Host must be loopback', () => {
  it('a GET with a rebound Host and no Origin is refused', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'desk-host-'));
    try {
      const res = await app(dir).request('/api/history', {
        headers: { host: 'evil.example:3001' },
      });
      expect(res.status).toBe(403);
      const status = await app(dir).request('/api/status', {
        headers: { host: 'evil.example:3001' },
      });
      expect(status.status).toBe(403);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('normal local reads still work (localhost, 127.0.0.1, [::1], no Host)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'desk-host-'));
    try {
      for (const host of ['localhost:3001', '127.0.0.1:5173', '[::1]:3001', undefined]) {
        const res = await app(dir).request('/api/history', host ? { headers: { host } } : undefined);
        expect(res.status).toBe(200);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

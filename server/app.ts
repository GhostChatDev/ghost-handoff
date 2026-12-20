import { Hono } from 'hono';
import { KeyVault } from './vault';
import { sendToAgent } from './relay';

export type DeskOptions = {
  dataDir: string;
  env: { key?: string; baseUrl?: string; model?: string };
};

const MAX_MESSAGE = 4000;

export function createDeskApp(opts: DeskOptions) {
  const vault = new KeyVault(opts.dataDir, opts.env);
  const app = new Hono();

  app.get('/api/keys', (c) => c.json(vault.summary()));

  app.post('/api/keys', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Send a JSON body with a "key" string.' }, 400);
    }
    const key = (body as { key?: unknown })?.key;
    if (typeof key !== 'string' || key.trim().length < 8 || key.length > 500) {
      return c.json({ error: 'The key must be a string of 8 to 500 characters.' }, 400);
    }
    vault.saveKey(key.trim());
    return c.json(vault.summary());
  });

  app.delete('/api/keys', (c) => {
    vault.deleteKey();
    return c.json(vault.summary());
  });

  app.get('/api/status', (c) => c.json(vault.summary()));

  app.post('/api/chat', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Send a JSON body with a "message" string.' }, 400);
    }
    const message = (body as { message?: unknown })?.message;
    if (typeof message !== 'string' || message.trim().length === 0) {
      return c.json({ error: 'The message must be a non-empty string.' }, 400);
    }
    if (message.length > MAX_MESSAGE) {
      return c.json({ error: `Messages are limited to ${MAX_MESSAGE} characters.` }, 400);
    }
    const key = vault.getSecret();
    if (!key) {
      return c.json({ error: 'No API key saved yet. Add one in setup first.' }, 400);
    }
    const result = await sendToAgent(vault.getConfig(), key, message);
    if (!result.ok) {
      return c.json({ error: result.error, kind: result.kind }, 502);
    }
    return c.json({ reply: result.reply });
  });

  return app;
}

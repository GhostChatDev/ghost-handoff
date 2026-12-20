import { Hono } from 'hono';
import { KeyVault } from './vault';
import { DeskStore } from './store';
import { sendToAgent, checkConnection } from './relay';

export type DeskOptions = {
  dataDir: string;
  env: { key?: string; baseUrl?: string; model?: string };
};

const MAX_MESSAGE = 4000;

export function createDeskApp(opts: DeskOptions) {
  const vault = new KeyVault(opts.dataDir, opts.env);
  const store = new DeskStore(opts.dataDir);
  const app = new Hono();

  // Guard against other web pages using this server (CSRF / DNS rebinding):
  // a write must come from our own screen. The Origin must itself be a loopback
  // address (never trust the Host header — a rebinding page controls it), and
  // writes must be JSON, which a cross-site form or text/plain fetch cannot send.
  const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
  app.use('/api/*', async (c, next) => {
    // Reads carry no Origin, so the Host itself must be loopback: a rebinding
    // page reaches us under its own hostname and is refused on every route.
    const host = c.req.header('host');
    if (host) {
      const hostname = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0];
      if (!LOOPBACK.has(hostname)) {
        return c.json({ error: 'This server only answers on localhost.' }, 403);
      }
    }
    const origin = c.req.header('origin');
    if (origin) {
      let local = false;
      try {
        local = LOOPBACK.has(new URL(origin).hostname);
      } catch {
        local = false;
      }
      if (!local) return c.json({ error: 'Requests from other sites are not allowed.' }, 403);
    }
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      const ct = (c.req.header('content-type') ?? '').toLowerCase();
      if (ct && !ct.startsWith('application/json')) {
        return c.json({ error: 'Writes must be JSON (content-type: application/json).' }, 403);
      }
    }
    await next();
  });

  app.get('/api/history', (c) => c.json({ messages: store.messages() }));

  app.get('/api/setup', (c) => c.json({ step: store.setupStep() }));

  app.post('/api/setup', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Send JSON with a "step" number.' }, 400);
    }
    const step = (body as { step?: unknown })?.step;
    if (typeof step !== 'number' || !Number.isInteger(step) || step < 0 || step > 4) {
      return c.json({ error: 'Step must be a whole number from 0 to 4.' }, 400);
    }
    store.setSetupStep(step);
    return c.json({ step });
  });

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

  // Keyless reachability probe for the wizard's "check" step (before a key exists).
  app.post('/api/probe', async (c) => {
    const cfg = vault.getConfig();
    try {
      const res = await fetch(`${cfg.baseUrl.replace(/\/$/, '')}/models`, {
        signal: AbortSignal.timeout(10_000),
      });
      return c.json({
        ok: true,
        message:
          res.status === 401 || res.status === 403
            ? 'Endpoint reachable. It asks for a key — add yours in the next step.'
            : 'Endpoint reachable and answering.',
      });
    } catch {
      return c.json({
        ok: false,
        error: 'Could not reach that address. Check the URL and your connection.',
      });
    }
  });

  app.post('/api/config', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Send JSON with baseUrl and/or model.' }, 400);
    }
    const { baseUrl, model } = (body ?? {}) as { baseUrl?: unknown; model?: unknown };
    if (baseUrl !== undefined) {
      if (typeof baseUrl !== 'string' || baseUrl.length > 300 || !/^https?:\/\//.test(baseUrl)) {
        return c.json({ error: 'The address must start with http:// or https:// (max 300 chars).' }, 400);
      }
    }
    if (model !== undefined && (typeof model !== 'string' || model.length === 0 || model.length > 100)) {
      return c.json({ error: 'The model name must be 1 to 100 characters.' }, 400);
    }
    vault.setConfig({ baseUrl: baseUrl as string | undefined, model: model as string | undefined });
    return c.json(vault.summary());
  });

  app.post('/api/check', async (c) => {
    const key = vault.getSecret();
    if (!key) {
      return c.json({ ok: false, error: 'No API key saved yet. Add one first.' });
    }
    const result = await checkConnection(vault.getConfig(), key);
    return c.json(result);
  });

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
    // Store only a completed exchange: a failed send must not leave a copy in
    // history, or retrying the restored text would show the message twice.
    const key = vault.getSecret();
    if (!key) {
      // A missing key is an expected setup state, not a failed request: answer 200
      // with ok:false so the screen shows a plain notice and no console error.
      return c.json({ ok: false, error: 'No API key saved yet. Add one in setup first.' });
    }
    const result = await sendToAgent(vault.getConfig(), key, message);
    if (!result.ok) {
      return c.json({ error: result.error, kind: result.kind }, 502);
    }
    store.append({ role: 'user', text: message, at: Date.now() });
    store.append({ role: 'agent', text: result.reply, at: Date.now() });
    return c.json({ reply: result.reply });
  });

  return app;
}

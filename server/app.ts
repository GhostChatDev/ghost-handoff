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

  // Guard against other web pages using this server (CSRF): a write must come
  // from our own screen. Foreign Origin is refused; writes must be JSON, which
  // a cross-site form or text/plain fetch cannot send without a CORS preflight.
  app.use('/api/*', async (c, next) => {
    const origin = c.req.header('origin');
    if (origin) {
      let sameHost = false;
      try {
        const reqHost = c.req.header('host') ?? new URL(c.req.url).host;
        sameHost = new URL(origin).hostname === reqHost.split(':')[0];
      } catch {
        sameHost = false;
      }
      if (!sameHost) return c.json({ error: 'Requests from other sites are not allowed.' }, 403);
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
    // Keep what the person wrote even when the agent can't answer, so a failed send is not lost.
    store.append({ role: 'user', text: message, at: Date.now() });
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
    store.append({ role: 'agent', text: result.reply, at: Date.now() });
    return c.json({ reply: result.reply });
  });

  return app;
}

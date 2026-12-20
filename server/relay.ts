import type { DeskConfig } from './vault';

export type RelayFailure = { kind: 'wrong-key' | 'unreachable' | 'bad-reply'; error: string };
export type RelayResult = { ok: true; reply: string } | ({ ok: false } & RelayFailure);

const TIMEOUT_MS = 30_000;

async function callEndpoint(
  cfg: DeskConfig,
  key: string,
  path: string,
  init: RequestInit,
): Promise<Response | RelayFailure> {
  try {
    const res = await fetch(`${cfg.baseUrl.replace(/\/$/, '')}${path}`, {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        authorization: `Bearer ${key}`,
        'content-type': 'application/json',
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res;
  } catch {
    return {
      kind: 'unreachable',
      error: 'Could not reach the AI endpoint. Check the address and your internet connection.',
    };
  }
}

function isFailure(v: Response | RelayFailure): v is RelayFailure {
  return !(v instanceof Response);
}

async function failureFrom(res: Response, key: string): Promise<RelayFailure> {
  if (res.status === 401 || res.status === 403) {
    return { kind: 'wrong-key', error: 'The AI service rejected the key. Check it and save again.' };
  }
  let detail = '';
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    detail = body.error?.message ?? '';
  } catch {
    /* non-JSON error body: keep the generic message */
  }
  // Upstream messages can quote the key back: strip the actual saved key first
  // (any format), then anything else key-shaped.
  if (key.length >= 8) detail = detail.split(key).join('…');
  detail = detail.replace(/sk-[A-Za-z0-9_-]+/g, '…').slice(0, 200);
  return {
    kind: 'bad-reply',
    error: `The AI service returned an error (${res.status}).${detail ? ` ${detail}` : ''}`,
  };
}

/** Step 1: send one message, return the reply text or a plain failure. */
export async function sendToAgent(
  cfg: DeskConfig,
  key: string,
  message: string,
): Promise<RelayResult> {
  const res = await callEndpoint(cfg, key, '/chat/completions', {
    method: 'POST',
    body: JSON.stringify({
      model: cfg.model,
      messages: [{ role: 'user', content: message }],
    }),
  });
  if (isFailure(res)) return { ok: false, ...res };
  if (!res.ok) return { ok: false, ...(await failureFrom(res, key)) };
  try {
    const body = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const reply = body.choices?.[0]?.message?.content;
    if (typeof reply !== 'string' || reply.length === 0) throw new Error('empty');
    return { ok: true, reply };
  } catch {
    return { ok: false, kind: 'bad-reply', error: 'The AI service sent a reply we could not read.' };
  }
}

/** Step 3: connection check — ok / wrong key / unreachable, three plain messages. */
export async function checkConnection(
  cfg: DeskConfig,
  key: string,
): Promise<{ ok: true; message: string } | ({ ok: false } & RelayFailure)> {
  const res = await callEndpoint(cfg, key, '/models', { method: 'GET' });
  if (isFailure(res)) return { ok: false, ...res };
  if (res.status === 401 || res.status === 403) {
    return {
      ok: false,
      kind: 'wrong-key',
      error: 'Connected, but the key was rejected. Save a valid key.',
    };
  }
  if (!res.ok) return { ok: false, ...(await failureFrom(res, key)) };
  return { ok: true, message: 'Connected. The endpoint answered and the key was accepted.' };
}

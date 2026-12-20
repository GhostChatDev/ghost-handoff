export type Status = {
  hasKey: boolean;
  maskedKey: string | null;
  keySource: 'saved' | 'env' | 'none';
  baseUrl: string;
  model: string;
};

export type ChatMessage = { role: 'user' | 'agent'; text: string; at: number };

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  return body;
}

export const api = {
  status: () => call<Status>('/api/status'),
  saveKey: (key: string) => call<Status>('/api/keys', { method: 'POST', body: JSON.stringify({ key }) }),
  deleteKey: () => call<Status>('/api/keys', { method: 'DELETE' }),
  setConfig: (baseUrl: string, model: string) =>
    call<Status>('/api/config', { method: 'POST', body: JSON.stringify({ baseUrl, model }) }),
  probe: () => call<{ ok: boolean; message?: string; error?: string }>('/api/probe', { method: 'POST' }),
  check: () => call<{ ok: boolean; message?: string; error?: string }>('/api/check', { method: 'POST' }),
  chat: (message: string) =>
    call<{ reply?: string; ok?: boolean; error?: string }>('/api/chat', { method: 'POST', body: JSON.stringify({ message }) }),
  history: () => call<{ messages: ChatMessage[] }>('/api/history'),
  setup: () => call<{ step: number }>('/api/setup'),
  setSetup: (step: number) => call<{ step: number }>('/api/setup', { method: 'POST', body: JSON.stringify({ step }) }),
};

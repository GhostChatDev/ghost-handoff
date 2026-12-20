import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export type FakeMode = 'ok' | 'reject-key' | 'garbage';

/** A tiny local stand-in for an OpenAI-style endpoint, used only by tests. */
export function startFakeAgent(validKey: string) {
  let mode: FakeMode = 'ok';
  const server: Server = createServer((req, res) => {
    const auth = req.headers.authorization ?? '';
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (mode === 'garbage') return send(200, { not: 'a completion' });
    if (mode === 'reject-key' || auth !== `Bearer ${validKey}`) {
      return send(401, { error: { message: 'Incorrect API key provided.' } });
    }
    if (req.method === 'GET' && req.url === '/v1/models') {
      return send(200, { data: [{ id: 'fake-model' }] });
    }
    if (req.method === 'POST' && req.url === '/v1/chat/completions') {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        const body = JSON.parse(raw) as { messages: { role: string; content: string }[] };
        const last = body.messages[body.messages.length - 1];
        send(200, {
          choices: [{ message: { role: 'assistant', content: `Echo: ${last.content}` } }],
        });
      });
      return;
    }
    send(404, { error: { message: 'unknown path' } });
  });
  return new Promise<{ url: string; setMode: (m: FakeMode) => void; close: () => Promise<void> }>(
    (resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const port = (server.address() as AddressInfo).port;
        resolve({
          url: `http://127.0.0.1:${port}/v1`,
          setMode: (m) => {
            mode = m;
          },
          close: () =>
            new Promise<void>((done) => {
              server.close(() => done());
            }),
        });
      });
    },
  );
}

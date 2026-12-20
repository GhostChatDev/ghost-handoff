import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { readFileSync, existsSync } from 'node:fs';
import { createDeskApp } from './app';

// Minimal .env loader: server-side only, never exposed to the browser.
if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const app = createDeskApp({
  dataDir: process.env.AGENT_DATA_DIR ?? './data',
  env: {
    key: process.env.AGENT_API_KEY,
    baseUrl: process.env.AGENT_BASE_URL,
    model: process.env.AGENT_MODEL,
  },
});

// Serve the built screen when it exists (npm run build, then npm start).
if (existsSync('dist/index.html')) {
  app.use('/*', serveStatic({ root: './dist' }));
  app.get('*', serveStatic({ path: './dist/index.html' }));
}

const port = Number(process.env.PORT ?? 3001);
// Local tool for one person on one machine: do not accept connections from other devices.
serve({ fetch: app.fetch, port, hostname: '127.0.0.1' }, () => {
  console.log(`Agent Desk server on http://localhost:${port}`);
});

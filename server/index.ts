import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { existsSync } from 'node:fs';
import { createDeskApp } from './app';
import { loadEnvFile } from './env';

// Server-side secrets only, never exposed to the browser.
const fileEnv = loadEnvFile('.env');
const pick = (name: string) => process.env[name] ?? fileEnv[name];

const app = createDeskApp({
  dataDir: pick('AGENT_DATA_DIR') ?? './data',
  env: {
    key: pick('AGENT_API_KEY'),
    baseUrl: pick('AGENT_BASE_URL'),
    model: pick('AGENT_MODEL'),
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

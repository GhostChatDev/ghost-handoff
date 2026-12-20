import { existsSync, readFileSync } from 'node:fs';

/**
 * Minimal .env reader: server-side only, never exposed to the browser.
 * Strips matching quotes and ignores comments and the untouched placeholder,
 * so copying .env.example without editing it does not look "configured".
 */
export function loadEnvFile(path: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!existsSync(path)) return out;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    let value = m[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (value === '' || value === 'YOUR_API_KEY') continue;
    out[m[1]] = value;
  }
  return out;
}

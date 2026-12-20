import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export type DeskConfig = { baseUrl: string; model: string };
type VaultFile = { apiKey?: string; baseUrl?: string; model?: string };

export const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
export const DEFAULT_MODEL = 'gpt-4o-mini';

/**
 * Server-side secret store. The full key lives only in this JSON file
 * (gitignored). Nothing here ever returns the full key to a route handler
 * that talks to the browser — only maskKey() output.
 */
export class KeyVault {
  private file: string;
  private data: VaultFile;
  // "Forget key" also stops using the env key until a new one is saved or the server restarts.
  private envKeyIgnored = false;

  constructor(
    dataDir: string,
    private env: { key?: string; baseUrl?: string; model?: string },
  ) {
    // The untouched .env.example placeholder is not a key.
    if (this.env.key === 'YOUR_API_KEY') this.env = { ...this.env, key: undefined };
    mkdirSync(dataDir, { recursive: true });
    this.file = join(dataDir, 'vault.json');
    this.data = {};
    if (existsSync(this.file)) {
      try {
        const parsed = JSON.parse(readFileSync(this.file, 'utf8')) as VaultFile | null;
        if (parsed && typeof parsed === 'object') this.data = parsed;
        else console.warn('vault.json was unreadable; starting without a saved key.');
      } catch {
        console.warn('vault.json was corrupted; starting without a saved key.');
      }
    }
  }

  private save() {
    writeFileSync(this.file, JSON.stringify(this.data, null, 2), { mode: 0o600 });
  }

  /** The real key, for server-side calls to the AI only. Never sent out. */
  getSecret(): string | undefined {
    return this.data.apiKey || (this.envKeyIgnored ? undefined : this.env.key) || undefined;
  }

  getConfig(): DeskConfig {
    return {
      baseUrl: this.data.baseUrl || this.env.baseUrl || DEFAULT_BASE_URL,
      model: this.data.model || this.env.model || DEFAULT_MODEL,
    };
  }

  setConfig(cfg: Partial<DeskConfig>) {
    if (cfg.baseUrl !== undefined) this.data.baseUrl = cfg.baseUrl;
    if (cfg.model !== undefined) this.data.model = cfg.model;
    this.save();
  }

  saveKey(key: string) {
    this.data.apiKey = key;
    this.envKeyIgnored = false;
    this.save();
  }

  deleteKey() {
    delete this.data.apiKey;
    this.envKeyIgnored = true;
    this.save();
  }

  /** Safe summary for the browser: masked key only. */
  summary() {
    const secret = this.getSecret();
    return {
      hasKey: Boolean(secret),
      maskedKey: secret ? maskKey(secret) : null,
      keySource: this.data.apiKey ? 'saved' : secret ? 'env' : 'none',
      ...this.getConfig(),
    };
  }
}

export function maskKey(key: string): string {
  // Never reveal more than half of a short key; a key of 4 or fewer chars is fully hidden.
  const shown = Math.min(4, Math.floor(key.length / 2));
  return shown === 0 ? '…' : `…${key.slice(-shown)}`;
}

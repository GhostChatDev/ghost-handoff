import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export type StoredMessage = { role: 'user' | 'agent'; text: string; at: number };
type StoreFile = { messages: StoredMessage[]; setupStep: number };

const MAX_MESSAGES = 500;

/** Chat history + wizard progress in one JSON file, so both survive a restart. */
export class DeskStore {
  private file: string;
  private data: StoreFile;

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true });
    this.file = join(dataDir, 'desk.json');
    this.data = { messages: [], setupStep: 0 };
    if (existsSync(this.file)) {
      try {
        const parsed = JSON.parse(readFileSync(this.file, 'utf8')) as Partial<StoreFile> | null;
        if (parsed && Array.isArray(parsed.messages)) {
          this.data = { messages: parsed.messages, setupStep: Number(parsed.setupStep) || 0 };
        } else {
          console.warn('desk.json was unreadable; starting with empty history.');
        }
      } catch {
        console.warn('desk.json was corrupted; starting with empty history.');
      }
    }
  }

  private save() {
    writeFileSync(this.file, JSON.stringify(this.data, null, 2));
  }

  messages(): StoredMessage[] {
    return this.data.messages;
  }

  append(msg: StoredMessage) {
    this.data.messages.push(msg);
    if (this.data.messages.length > MAX_MESSAGES) {
      this.data.messages = this.data.messages.slice(-MAX_MESSAGES);
    }
    this.save();
  }

  setupStep(): number {
    return this.data.setupStep;
  }

  setSetupStep(step: number) {
    this.data.setupStep = step;
    this.save();
  }
}

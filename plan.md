# Agent Desk — Build Plan

Working name: **Agent Desk** · Size: **Medium (6 steps)** · Careful lane: **secrets (API keys)**

## Promise
A person can add an AI key once, send a task to an AI agent, and watch the answer — without ever putting the key in the browser.

## Origin
Built fresh after studying the OpenHands Agent Canvas repo (MIT licence) for ideas only.
No code, names, comments or assets were copied. See "Ideas taken" below.

## Assumed choices (change these before step 1 if wrong)
- ASSUMED feature: a small control screen for talking to one AI agent through one OpenAI-style endpoint.
- ASSUMED stack: Node 22, TypeScript, Hono (server), React + Vite (screen), Vitest (tests), a JSON file for storage.
- ASSUMED audience: one person on one machine, v1. Not multi-user.

## Version 1 — Must
1. A person can save an API key on the server. The browser only ever sees "…last 4 characters".
2. A person can check the connection and get a clear message if it fails.
3. A person can send a message and see the reply.
4. Every screen shows loading, empty and error states.
5. A first-run setup walks: choose → check → key → hello.

## Later
Several servers, more than one agent, scheduled tasks, desktop app, translations, login accounts.

## Never in v1
Running code or touching files on the person's machine.

## Main path
open → paste key → tap Check → type a message → see the reply. (4 taps)

## Ideas taken from studying OpenHands (general techniques, no code)
| Idea | Why it is general |
|---|---|
| Thin screen; server holds secrets and talks to the AI | Standard backend-for-frontend pattern |
| Secret stored under the name of the setting it feeds | Standard environment-variable convention; our own names |
| Reuse an existing key before asking for a new one | Normal fallback order |
| First-run steps: choose, check, credentials, hello | Common setup-wizard flow; new wording and screens |
| Fake-server mode for UI tests | Common test technique; our own fake |
| Server contract first, then the screen | Basic contract-first ordering |

Left out on purpose: multi-backend switching, automations, desktop app, their agent protocol (needs their server code), their look/logo/name.

## Build plan — riskiest first, tests first in every step
| # | Step | Done when | Size | Risk |
|---|---|---|---|---|
| 1 | Server route sends one message to the AI endpoint and returns the text | A test with a fake AI returns the reply. A bad key returns a plain error, not a crash. | S | high |
| 2 | Secret store: save, list masked, delete | A test saves a key and the list shows only the last 4 characters. The full key appears in no response or log. | S | high |
| 3 | Connection-check endpoint plus a Check button | A test shows ok / wrong key / unreachable as three different messages. | S | med |
| 4 | Chat screen with empty, loading and error states | A component test sends a message and shows the reply; shows an error when the server fails; works at 375px width. | M | med |
| 5 | First-run setup (4 steps) | A test walks all 4 steps; reloading keeps you at the right step. | M | low |
| 6 | Save chat history so it is there tomorrow | A test restarts the server and reads the same messages back. | S | med |

After each step: type check, lint, and the related tests. Full test suite at the end.
Each step ≈ one sitting, ~400 changed lines at most. Something runs after every step.

## Cut first if late
Step 6 (history) → step 5 (wizard becomes a single form) → polish. Never cut: step 2 (key safety) and step 1 (the core call).

## Security rules
- Keys live on the server only. Never in the browser, never in logs, never in git.
- The key file is gitignored. `.env.example` uses `YOUR_API_KEY` placeholders only.
- Every server route validates input sizes and types.
- Use a throwaway key for testing, never a main one.

## Clean-room proof (after the build)
Compare our file names and function names against the OpenHands file list; check nothing says "OpenHands" or "Canvas".
Honest limit: this proves no names or paths match; it cannot prove idea overlap is zero — the intended overlap is listed above.

## Estimate
Likely 1,000–3,000 credits (estimate from Ghost Chat's typical simple-web-app range, not measured). Bad case: double. Does not include your own testing with a real key.

## Licence note
OpenHands is MIT: reading and copying are allowed if the copyright notice travels with copies. We copy nothing, so no notice is required. Their name and logo are not covered — don't reuse them. Not legal advice; ask a professional before shipping anything derived.

## What version 1 does
- Save an API key on the server (the UI only shows the last 4 characters).
- Check the connection with clear ok / wrong-key / unreachable messages.
- Send a message and see the reply, with loading, empty and error states.
- A 4-step first-run setup: choose → check → key → hello.
- Chat history that survives a restart.

## What it does NOT do (yet)
Multiple servers, multiple agents, scheduled tasks, desktop app, accounts, or running code on your machine.

## Stack (planned)
- Node 22 + TypeScript
- Hono — small server
- React + Vite — the screen
- Vitest — tests
- A JSON file — storage for one user on one machine

## Getting started (once built)
```sh
npm install
cp .env.example .env   # put YOUR_API_KEY here, server-side only
npm run dev
```
Then open the local address, paste a key in setup, tap Check, and send a message.

## Safety
- Keys live on the server only: never in the browser, logs or git.
- The key file is gitignored.
- Test with a throwaway key, never your main one.
- Single-user by design. Do not expose this to the internet as-is.

## Build order
Riskiest first: the AI call → the key vault → connection check → chat screen → setup wizard → history. Every step has a testable "done when" in [plan.md](plan.md). Tests are written before the code they check.

## Origin and licence
Original work. Built after studying the OpenHands Agent Canvas repository (MIT) for general ideas only — no code, names or assets copied. The ideas taken and why they are general techniques are listed in plan.md. Not legal advice.

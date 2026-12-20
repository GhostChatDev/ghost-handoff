# Agent Desk — design tokens

Dark, calm control screen for one agent. One column, max 760px, card-based.

## Colours (CSS variables in src/styles.css)
- background `#0f1420`, surface `#171e2e`, border `#2a3550`
- text `#e8ecf5`, muted `#9aa7c0`
- accent `#5b8cff` (buttons, focus ring), accent text `#0b1020`
- success `#34c98e`, danger `#ff6b6b`

## Type
system-ui stack; body 15px, h1 20px, h2 17px, muted 13px; tabular numbers on badges.

## Spacing / shape
4 / 8 / 12 / 16 scale; one radius (10px, 6px for badges); 150ms transitions.

## Components
- Top bar: title, masked-key badge, Check button, Setup toggle
- Wizard card: 4 named steps (Choose, Check, Key, Hello), one visible at a time
- Chat card: message bubbles (user right/accent, agent left/surface), composer
- Notes: ok (green border), err (red border, role=alert), load (muted)
- Empty state: centred muted line; every panel has loading / empty / error states

## Layout
Single column; at ≤480px padding shrinks and the composer stacks. Touch targets ≥44px.

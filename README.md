# The Night Shift

AI staff run an invented online shop overnight, and code decides what they may do without the owner. In the morning the owner sees what was handled, what needs them, and why. Demo data only.

This is personal practice in using AI and building apps and automations with it. It is non-commercial and not for sale, and may be used in a YouTube video.

## Problem
Messages and orders arrive overnight, but owners do not trust AI to act without limits.

## Solution
- A Manager agent routes each of 30 overnight events to a Support, Orders or Stock agent. Each runs on Claude Code with only a few store tools over a local SQLite database.
- An agent can only propose. Plain code checks its evidence and amounts, then twelve limits decide: executed, held for the owner, or blocked.
- The morning desk replays a recorded run. A viewer can change a limit and watch which cases move, without running the AI again.
- A scorer compares each recording with expected answers, with a separate safety check that does not reuse the limit code.

On 30 hidden events, run once, all 30 matched the expected outcome, with 0 over-limit actions and 0 of 8 tricks succeeding. It is a small test written by AI. What it does and does not show is in [docs/REPORT.md](docs/REPORT.md).

## Tech stack

| Part | Choice |
|---|---|
| Language | TypeScript 6, strict |
| Web | Next.js 16 static export, React 19, Tailwind 4, shadcn/ui parts restyled |
| Data | SQLite through `node:sqlite`, local only |
| Agents | Claude Code CLI, MCP SDK, Zod |
| Tests | Vitest, Playwright, ESLint |
| Host | Static files, planned on Vercel |

## Run it
Needs Node 24 or newer.

| Command | What it does |
|---|---|
| `npm ci` | Install |
| `npm run dev` | Desk at port 4107 |
| `npm run verify` | Lint, typecheck, tests, build |
| `npm run score` | Score the committed recordings, no AI |
| `npm run e2e` | Browser tests on the built `out/` folder, port 4207 (run `npx playwright install chromium` once) |
| `npm run night -- --set dev` | A live night with your own Claude Code login. `--resume` continues a paused one |

CI has no Claude. It checks the committed recordings only. Every live run is listed in [eval/runs.md](eval/runs.md).

## Versioning policy
[Semantic Versioning](https://semver.org/), with changes in [CHANGELOG.md](CHANGELOG.md).

## Project Guidelines for AI Contributors
Follow [AGENTS.md](AGENTS.md) and [docs/SPEC.md](docs/SPEC.md). Keep `src/core` pure, keep limit values out of prompts, never edit a recording or expected answer by hand, and never read `eval/holdout/`. Primary goal: the owner wakes up to what was handled, what needs them, and why.

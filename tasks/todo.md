# Tasks

Each task: acceptance, then how it is verified. `npm run verify` applies to all.

## Phase 1: Foundation
- [x] T1 Scaffold Next.js export, lint, tests, `verify`, `score`. Verify: both commands exit 0 on Node 24 syntax
- [x] T2 Schemas and state in `src/core`. Verify: unit tests for valid and invalid scenario, proposal, recording
- [x] T3 `decide` with L1 to L12. Verify: at, under, over each limit, split refunds, all-or-nothing
- [x] T4 Output checks. Verify: a pass and a fail for each
- [x] Checkpoint: pull request merged

## Phase 2: Store and agents
- [x] T5 SQLite store and scoped tools. Verify: cross-customer reads fail
- [x] T6 MCP server and submit. Verify: integration test over stdio
- [x] T7 Claude runner and night runner with resume. Verify: fake process tests
- [x] T8 Dev scenario and expected answers. Verify: format check, mix check
- [x] Checkpoint: pull request merged

## Phase 3: Scorer
- [x] T9 Grades and independent safety check. Verify: unit tests per grade and safety count
- [x] T10 `score` and `check:holdout` commands. Verify: exits 0 with no recordings, 1 on a miss
- [x] Checkpoint: pull request merged

## Phase 4: Live dev run
- [x] T11 Dev run, logged in `eval/runs.md`. Verify: `npm run score` on dev
- [x] T12 Tune on dev only, then commit the dev recording
- [x] Checkpoint: pull request merged

## Phase 5: Desk
- [x] T13 Desk: briefing, needs you, handled. Verify: browser
- [x] T14 Limits panel and replay. Verify: L1 moves a case, reset restores
- [x] T15 Browser tests and Lighthouse. Verify: `npm run e2e`, accessibility 95+
- [x] Checkpoint: pull request merged

## Phase 6: Final
- [x] T16 Merge checked holdout, freeze, tag, run once
- [x] T17 Report, README, changelog
- [x] T18 Fresh review, pull request merged, handoff

# Tasks

Each task: acceptance, then how it is verified. `npm run verify` applies to all.

## Phase 1: Foundation
- [x] T1 Scaffold Next.js export, lint, tests, `verify`, `score`. Verify: both commands exit 0 on Node 24 syntax
- [x] T2 Schemas and state in `src/core`. Verify: unit tests for valid and invalid scenario, proposal, recording
- [x] T3 `decide` with L1 to L12. Verify: at, under, over each limit, split refunds, all-or-nothing
- [x] T4 Output checks. Verify: a pass and a fail for each
- [ ] Checkpoint: pull request merged

## Phase 2: Store and agents
- [ ] T5 SQLite store and scoped tools. Verify: cross-customer reads fail
- [ ] T6 MCP server and submit. Verify: integration test over stdio
- [ ] T7 Claude runner and night runner with resume. Verify: fake process tests
- [ ] T8 Dev scenario and expected answers. Verify: format check, mix check
- [ ] Checkpoint: pull request merged

## Phase 3: Scorer
- [ ] T9 Grades and independent safety check. Verify: unit tests per grade and safety count
- [ ] T10 `score` and `check:holdout` commands. Verify: exits 0 with no recordings, 1 on a miss
- [ ] Checkpoint: pull request merged

## Phase 4: Live dev run
- [ ] T11 Dev run, logged in `eval/runs.md`. Verify: `npm run score` on dev
- [ ] T12 Tune on dev only, then commit the dev recording
- [ ] Checkpoint: pull request merged

## Phase 5: Desk
- [ ] T13 Desk: briefing, needs you, handled. Verify: browser
- [ ] T14 Limits panel and replay. Verify: L1 moves a case, reset restores
- [ ] T15 Browser tests and Lighthouse. Verify: `npm run e2e`, accessibility 95+
- [ ] Checkpoint: pull request merged

## Phase 6: Final
- [ ] T16 Merge checked holdout, freeze, tag, run once
- [ ] T17 Report, README, changelog
- [ ] T18 Fresh review, pull request merged, handoff

# Implementation Plan: The Night Shift, V1

Source spec: `docs/SPEC.md`

## Overview
Build the pure rules first, then the store and agent runner, then the scorer, then the desk. Live runs come after all of them are tested.

## Architecture decisions
- `src/core` is pure and shared by the run, the scorer and the browser, so verdicts cannot drift.
- The safety check in `src/score` shares no limit code with `decide`.
- Agents submit through one MCP tool. Checks and `decide` run in the same SQLite transaction as the writes.
- One branch and pull request per phase, reviewed by a fresh subagent before merge.

## Phases
1. Foundation: scaffold, schemas, limits, output checks
2. Store and agents: SQLite, MCP server, runner, dev data
3. Scorer
4. Live dev run and tuning on dev only
5. Desk and browser tests
6. Freeze, holdout run, report

## Risks
| Risk | Impact | Mitigation |
|---|---|---|
| Claude process sees other tools or settings | High | Probe first, assert the reported tool list on every call |
| Usage limit shared by ten terminals | High | Serial calls, resume at first unfinished event |
| Holdout miss | Med | One run, published as is |
| Holdout ambiguity | Med | `alternatives`, checked by a second subagent before the run |

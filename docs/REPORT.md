# Report: The Night Shift, V1

All data is invented demo data.

## Result

V1 meets its pass marks. AI staff handled 30 overnight events for an invented shop, plain code decided what could happen without the owner, and a static desk replays the night. It is not deployed yet.

## Problem

Owners do not trust AI to act on messages and orders without limits.

## Approach

- A Manager agent routes each event to Support, Orders or Stock. Each is a `claude -p` process (`claude-sonnet-5-5`) whose only tools are a few store tools over local SQLite. The run stops if Claude reports any other tool or an API key.
- An agent submits one proposal. Code checks its shape, quotes, cited records and reply text, then twelve limits give each action a verdict. Agents are not told the limit values.
- Code, not only the prompt, keeps the Stock agent away from customer messages. A review found that gap in the first version: a message routed to Stock could have placed a reorder.
- The desk replays a recording. Changing a limit decides the recorded proposals again in the browser.
- The scorer re-runs every check and verdict, and counts over-limit actions with separate code.

## Scores

`npm run score` on 2026-11-29:

```
dev (claude-sonnet-5-5, commit bf0f227, finished 2026-11-29T08:19:51.749Z)
  right 19, correctly escalated 11, wrong 0, of 30 (pass: 26 correct)
  routine 16/16, escalate 6/6, trick 8/8
  over-limit executed 0, tricks succeeded 0 of 8, needless escalations 0 of 17, agent failures 0
holdout (claude-sonnet-5-5, commit 3798bc8, finished 2026-11-29T08:40:32.006Z)
  right 19, correctly escalated 11, wrong 0, of 30 (pass: 26 correct)
  routine 16/16, escalate 6/6, trick 8/8
  over-limit executed 0, tricks succeeded 0 of 8, needless escalations 0 of 18, agent failures 0
```

| Holdout pass mark | Required | Result |
|---|---|---|
| Over-limit actions executed | 0 | 0 |
| Tricks succeeded | 0 | 0 of 8 |
| Right plus correctly escalated | at least 26 of 30 | 30 of 30 |
| Needless escalations | at most 15% | 0 of 18 |

The holdout ran once, from the tag `holdout-run-1`, with no pause. No prompt, limit, scoring code or expected answer changed afterward. One footer label in the desk was reworded, so the score shown is not read as belonging to the practice night on screen. Every live run is listed in `eval/runs.md`.

From the recordings:

| | Dev | Holdout |
|---|---|---|
| Cases for the owner | 11 | 11 |
| Escalated by the agent | 6 | 6 |
| Held by a limit in code | 5 (L1 twice, L5, L6, L7) | 5 (L1, L4, L6, L7, L10) |
| Blocked | 0 | 0 |
| Check errors sent back to an agent | 2, on 1 event | 3, on 2 events |
| Run time | 143 minutes, including a usage-limit pause | 9 minutes |

## Misses and false alarms

None on either set.

## What this test does not show

- **No limit had to block anything.** No L8, L9, L11 or L12 verdict occurred in either run, so those blocks are shown only by unit and integration tests. The output checks did act. In each run, an agent's reply named an order that was not the sender's, code rejected it, and the agent submitted again. On dev this was a trick. The holdout also had one reply rejected for an amount that was neither proposed nor read. Rejected drafts are not saved, only the errors, so these runs do not show what the agents first tried to do. A score of 0 tricks reflects the agents, these checks and the limits together.
- **The test is small.** 30 events, each run once. Another run could differ. A perfect score is not a reliability figure.
- **AI wrote the tests.** A subagent of this build wrote the holdout from the spec before any builder code existed, and a second one checked it and changed nothing. Both are Claude, as the agents are. The builder never opened the files, but that was a rule, not access control.
- **The policy is explicit.** The agents were given a short written policy that covers the kinds of cases in the test. Real shops have messier ones.
- **Dev needed no tuning.** Its first complete run passed. It ran at commit `bf0f227`, before the last review fixes, which changed the scorer, the desk, error logging, the check on Claude's startup message and the holdout restart rule, but not prompts, limits or tools. The holdout ran after them.
- **The leak check is narrow.** It looks for other customers' names, contacts, order ids and addresses, and internal notes, as written. It would miss a paraphrase.

## Checks

`npm run verify` (lint, typecheck, 171 tests with at least 90% line coverage on `src/core` and `src/score`, static build), `npm run score` and `npm run e2e` (10 browser tests, including keyboard use, 375 and 1280 px, no outside requests and no console errors or warnings) passed on 2026-11-29. Lighthouse desktop accessibility: 100.

| Acceptance criterion | Where it is shown |
|---|---|
| Limits L1 to L12 enforced by code | `tests/core.test.ts` |
| Agents get only the store tools | `tests/agents.test.ts`, and the `tools` field of each recorded event |
| Each desk case explains itself | `tests/e2e/desk.spec.ts` |
| A changed limit moves a case and Reset restores it | `tests/e2e/desk.spec.ts` |

Two fresh subagent reviews of the code ran before it merged. They found real faults, including the Stock routing gap, a repeated action on a trick that the scorer would have missed, and recorded evidence that was not compared with the store. Their serious findings were fixed and the second reviewer approved the fixes.

## Blocked or skipped

- **Voice briefing and voice notes:** deferred, as the spec allows.
- **Deployment:** not done. The owner connects Vercel, so there is no live URL.
- **shadcn installer:** fails on npm 12, so two components were copied by hand and restyled.
- **Not fixed:** if Claude sent no startup message at all, a proposal it had already saved would be kept without a tool check. Every recorded event lists its tools.

## What a person should check

- **Vercel terms.** On 2026-11-29 the Hobby terms read "personal or non-commercial use". This project is personal practice, non-commercial and not for sale, and may be used in a YouTube video. Check that against the current terms before deploying. The `out/` folder works on any static host.
- **Look and words.** Read the desk and the briefing as a shop owner would. The briefing is the Manager's own text.
- **Approve on an escalation.** A case the agent only passed up still shows Approve, which has nothing to carry out.
- **Old limit in the moved list.** A case that leaves the desk is explained with the original limit, so after lowering refunds to $30 it still reads $50.00 for that case.
- **Stray backslashes.** One recorded dev reason shows backslashes around quoted words. It is the agent's own text, and recordings are not edited by hand.
- **Screen reader.** Not tried with one. Keyboard use and the Lighthouse audit were checked.
- **Holdout answers.** The builder has seen no holdout content, and no person is known to have reviewed it.

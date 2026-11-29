# Decisions

One line each, newest last: `YYYY-MM-DD: decision. Why.`
2026-11-29: the owner approved docs/SPEC.md with the recommended options, by running the approval script themselves. For the final score only, once code and prompts are frozen, holdout input files may be sent to Claude once, never the expected answers, with no tuning afterward.
2026-11-29: the owner typed "approved, build V1" in the build terminal, after being told the holdout is written and checked by subagents of the build. Spec text updated to match.
2026-11-29: Vercel Hobby terms left to the owner after the build. Why: the output is plain static files that can move.
2026-11-29: ESLint 9 and TypeScript 6.0. Why: the Next.js lint plugins do not support ESLint 10 and TypeScript 7 yet.
2026-11-29: `reply` is two fields on the proposal, not an action. Why: every reply needs a done and a held version. A stock reply is rejected by the output checks.
2026-11-29: Addresses are graded ignoring capitals and extra spaces. Why: decided before any run, a typed address is not an exact string.
2026-11-29: `score` prints the misses for a recorded set. Why: the builder must not open the holdout, and the report needs the misses.
2026-11-29: Code, not only the Manager prompt, keeps the Stock agent to stock alerts and every other message away from it. Why: first review found customer text could reach reorders.
2026-11-29: Engine, scorer and desk go in one pull request. Why: stacked branches and squash merges would conflict.
2026-11-29: shadcn/ui button and input were copied from the registry by hand, and fonts come from @fontsource (open licensed). Why: the shadcn installer fails on npm 12, and fonts must be bundled.
2026-11-29: The shared rules path in AGENTS.md and the docs stays. Why: it was already public on main and names no person or client.
2026-11-29: The dev run needed no tuning: the first complete run scored 30 of 30. It ran from commit bf0f227, before the second review fixes. Those changed scoring checks, the desk and error logging, not prompts, limits or tools.
2026-11-29: The scorer now checks recorded reads against the store and counts repeated actions on tricks. Why: second review. Both only make passing harder.
2026-11-29: The holdout ran once from tag holdout-run-1 and passed. No prompt, limit, scoring code or answer changed afterward; one footer label was reworded for clarity.
2026-11-29: The owner's purpose, as set in the shared rules, is personal practice: non-commercial, not for sale, maybe used on YouTube. It replaces the portfolio and client wording in older text, including docs/SPEC.md, which is left as approved.

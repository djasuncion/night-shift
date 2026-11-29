# Decisions

One line each, newest last: `YYYY-MM-DD: decision. Why.`
2026-11-29: the owner approved docs/SPEC.md with the recommended options, by running the approval script themselves. For the final score only, once code and prompts are frozen, holdout input files may be sent to Claude once, never the expected answers, with no tuning afterward.
2026-11-29: the owner typed "approved, build V1" in the build terminal, after being told the holdout is written and checked by subagents of the build. Spec text updated to match.
2026-11-29: Vercel Hobby terms left to the owner after the build. Why: the output is plain static files that can move.
2026-11-29: ESLint 9 and TypeScript 6.0. Why: the Next.js lint plugins do not support ESLint 10 and TypeScript 7 yet.
2026-11-29: `reply` is two fields on the proposal, not an action. Why: every reply needs a done and a held version. A stock reply is rejected by the output checks.
2026-11-29: Addresses are graded ignoring capitals and extra spaces. Why: decided before any run, a typed address is not an exact string.
2026-11-29: `score` prints the misses for a recorded set. Why: the builder must not open the holdout, and the report needs the misses.

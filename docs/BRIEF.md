# The Night Shift: brief

Input for `/spec`. Demand and competitors have not been researched.

## Wow moment
The owner wakes up to what was handled, what needs them, and why.

## V1
- One invented online store, about 30 overnight events on simulated chat and email.
- Support, Orders, Stock and Manager agents run on Claude Code with a local SQLite database.
- Limits are enforced in code, such as refunds above a set amount always waiting.
- Morning desk with reason and evidence for each action.
- Viewer can change a limit and see which cases land on the desk.
- Voice: pre-generated morning briefing and customer voice notes. Cut first if time runs short.

## Score
Scripted events with expected outcomes, including attempts to trick the AI. Report right, wrong and correctly escalated.

## Limits
- No real phone, WhatsApp or Telegram in V1.
- Public demo replays a recorded run.

## Cost
$0 beyond the existing Claude plan and PC. Nothing runs unless it is started.

## Finished means
Working demo, a report (`docs/REPORT.md`) with scores and misses.

## To decide in the spec
- Tech stack, and where the public demo is hosted (check that the host's terms allow this personal, non-commercial use)
- Pass marks for the score
- Who creates `eval/holdout/`, so the builder does not tune on it
- Visual style

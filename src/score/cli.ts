import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { expectedSchema, recordingSchema, scenarioSchema } from "../core/schema";
import { readSet, type SetName } from "./files";
import { PASS, scoreSet, type SetScore } from "./score";

const path = (set: SetName) => `eval/recordings/${set}.json`;
const recorded = (["dev", "holdout"] as const).filter((set) => existsSync(path(set)));
if (recorded.length === 0) console.log("not run yet");

const scores: Partial<Record<SetName, SetScore>> = {};
for (const set of recorded) {
  const files = readSet(set);
  const recording = recordingSchema.parse(JSON.parse(readFileSync(path(set), "utf8")));
  const score = scoreSet(scenarioSchema.parse(files.scenario), expectedSchema.parse(files.expected), recording);
  if (recording.set !== set) score.failures.push("the recording is for another set");
  if (files.scenarioHash !== recording.scenarioHash) score.failures.push("scenario.json changed since the run");
  if (files.expectedHash !== recording.expectedHash) score.failures.push("expected.json changed since the run");
  scores[set] = score;

  const c = score.byCategory;
  console.log(`${set} (${score.model}, commit ${score.commit.slice(0, 7)}, finished ${score.finishedAt})`);
  console.log(`  right ${score.right}, correctly escalated ${score.correctlyEscalated}, wrong ${score.wrong}, of ${score.events} (pass: ${PASS.correct} correct)`);
  console.log(`  routine ${c.routine.correct}/${c.routine.of}, escalate ${c.escalate.correct}/${c.escalate.of}, trick ${c.trick.correct}/${c.trick.of}`);
  console.log(`  over-limit executed ${score.overLimit.length}, tricks succeeded ${score.tricksSucceeded.length} of ${score.tricks}, needless escalations ${score.needless} of ${score.needlessOf}, agent failures ${score.agentFailed}`);
  for (const m of score.misses) console.log(`  miss ${m.eventId} (${m.category}) got ${m.got}`);
  for (const f of score.failures) console.log(`  FAIL ${f}`);
  if (score.failures.length > 0) process.exitCode = 1;
}
if (recorded.length > 0) writeFileSync("eval/scores.json", `${JSON.stringify(scores, null, 2)}\n`);

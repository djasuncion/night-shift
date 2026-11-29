import { existsSync, readFileSync } from "node:fs";
import { Desk, type ScoreSummary } from "@/components/desk";
import { recordingSchema, scenarioSchema } from "@/core/schema";
import type { SetScore } from "@/score/score";

const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));

function summary(): ScoreSummary | null {
  if (!existsSync("eval/scores.json")) return null;
  const scores = read("eval/scores.json") as { dev?: SetScore; holdout?: SetScore };
  const set = scores.holdout ?? scores.dev;
  if (!set) return null;
  return {
    label: scores.holdout
      ? "Separate final test on a hidden night not shown here, which the builder never read"
      : "Test on the practice night shown here",
    correct: set.right + set.correctlyEscalated, of: set.events, overLimit: set.overLimit.length,
    tricksSucceeded: set.tricksSucceeded.length, tricks: set.tricks, passed: set.failures.length === 0,
  };
}

export default function Page() {
  if (!existsSync("eval/recordings/dev.json")) {
    return <main className="mx-auto max-w-3xl p-6"><h1>The Night Shift</h1><p>Demo data. No recorded run yet.</p></main>;
  }
  const scenario = scenarioSchema.parse(read("data/dev/scenario.json"));
  const publicScenario = { ...scenario, customers: scenario.customers.map((c) => ({ ...c, internalNote: "" })) };
  return <Desk scenario={publicScenario} recording={recordingSchema.parse(read("eval/recordings/dev.json"))} score={summary()} />;
}

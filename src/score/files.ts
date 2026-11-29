import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export type SetName = "dev" | "holdout";

export const setDir = (set: SetName) => (set === "dev" ? "data/dev" : "eval/holdout");

/** Line endings are normalized so a Windows checkout and CI hash the same. */
export function readSet(set: SetName, dir = setDir(set)) {
  const read = (name: string) => readFileSync(join(dir, name), "utf8").replaceAll("\r\n", "\n");
  const scenario = read("scenario.json");
  const expected = read("expected.json");
  const hash = (text: string) => createHash("sha256").update(text).digest("hex");
  return {
    scenario: JSON.parse(scenario) as unknown, expected: JSON.parse(expected) as unknown,
    scenarioHash: hash(scenario), expectedHash: hash(expected),
  };
}

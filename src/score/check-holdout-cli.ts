import { parseArgs } from "node:util";
import { checkSet } from "./check-set";
import { readSet, setDir, type SetName } from "./files";

const { values } = parseArgs({ options: { dir: { type: "string" }, set: { type: "string", default: "holdout" } } });
const set: SetName = values.set === "dev" ? "dev" : "holdout";
const files = readSet(set, values.dir ?? setDir(set));
const errors = checkSet(files.scenario, files.expected);
for (const e of errors) console.log(e);
console.log(errors.length === 0 ? "format ok" : `${errors.length} problems`);
if (errors.length > 0) process.exitCode = 1;

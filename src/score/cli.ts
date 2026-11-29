import { existsSync } from "node:fs";

const recorded = ["dev", "holdout"].filter((set) => existsSync(`eval/recordings/${set}.json`));
if (recorded.length > 0) {
  console.error(`Recordings exist (${recorded.join(", ")}) but the scorer is not built yet.`);
  process.exit(1);
}
console.log("not run yet");

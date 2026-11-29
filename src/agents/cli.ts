import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { recordingSchema, scenarioSchema } from "../core/schema";
import { checkSet } from "../score/check-set";
import { Store } from "../store/store";
import { callClaude, MODEL, ToolMismatch } from "./claude";
import { Paused, runNight } from "./night";

const { values } = parseArgs({ options: { set: { type: "string" }, resume: { type: "boolean", default: false } } });
const set = values.set;
if (set !== "dev" && set !== "holdout") throw new Error("use --set dev or --set holdout");

const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();
const dir = set === "dev" ? "data/dev" : "eval/holdout";
const read = (name: string) => readFileSync(join(dir, name), "utf8").replaceAll("\r\n", "\n");
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const out = `eval/recordings/${set}.json`;
const log = "eval/runs.md";
const dbPath = resolve(`.night/${set}.db`);
const logRun = (line: string) => appendFileSync(log, `- ${new Date().toISOString()} · ${set} · ${line}\n`);

if (git("status", "--porcelain", "--", ".", `:!${log}`)) throw new Error("commit your changes first, the recording stores the commit");
const commit = git("rev-parse", "HEAD");
if (set === "holdout") {
  const earlier = readFileSync(log, "utf8");
  if (existsSync(out) || (!values.resume && earlier.includes(" · holdout · "))) throw new Error("the holdout has already been run");
  if (git("rev-parse", "holdout-run-1^{commit}") !== commit) throw new Error("the holdout only runs from the tag holdout-run-1");
  if (existsSync(dbPath) && !values.resume) throw new Error("the holdout run already started, use --resume");
  if (values.resume && !existsSync(dbPath)) throw new Error("there is no holdout run to resume, and it never restarts");
}

mkdirSync(".night", { recursive: true });
if (existsSync(dbPath) && !values.resume) {
  const old = new Store(dbPath);
  const from = old.getMeta("commit");
  if (from && !old.getMeta("done")) logRun(`${from.slice(0, 7)} · ${MODEL} · abandoned after ${old.results().length} events`);
  old.close();
  rmSync(dbPath);
}
const scenario = scenarioSchema.parse(JSON.parse(read("scenario.json")));
const problems = checkSet(scenario, JSON.parse(read("expected.json")));
if (problems.length > 0) throw new Error(`${problems.length} format problems, run npm run check:holdout`);
const fresh = !existsSync(dbPath);
const store = new Store(dbPath);
if (fresh) {
  store.seed(scenario);
  store.setMeta("commit", commit);
} else if (store.getMeta("commit") !== commit) {
  throw new Error(`this night started from ${store.getMeta("commit")}, resume from that commit`);
}

if (store.getMeta("unsafe")) throw new Error(`this night stopped for safety and cannot resume: ${store.getMeta("unsafe")}`);
const cwd = mkdtempSync(join(tmpdir(), "night-shift-"));
try {
  const header = { set, commit, scenarioHash: hash(read("scenario.json")), expectedHash: hash(read("expected.json")) } as const;
  const recording = await runNight(store, dbPath, callClaude(cwd), header, (line) => console.log(line));
  writeFileSync(out, `${JSON.stringify(recordingSchema.parse(recording), null, 2)}\n`);
  store.setMeta("done", "yes");
  const failed = recording.events.filter((e) => e.outcome.kind === "agent_failed").length;
  logRun(`${commit.slice(0, 7)} · ${MODEL} · complete, ${recording.events.length} events, ${failed} agent failures, ${recording.pauses.length} pauses`);
  console.log(`saved ${out}`);
} catch (error) {
  if (!(error instanceof Paused)) {
    logRun(`${commit.slice(0, 7)} · ${MODEL} · stopped after ${store.results().length} events: ${error instanceof ToolMismatch ? "tool mismatch" : "crash"}`);
    throw error;
  }
  console.error(`paused: ${error.message}. Continue with --resume.`);
  process.exitCode = 2;
} finally {
  store.close();
  rmSync(cwd, { recursive: true, force: true });
}

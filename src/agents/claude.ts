import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { delimiter, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { TOOL_NAMES, type Role } from "./tools";

export const MODEL = "claude-sonnet-5-5";
export const TIMEOUT_MS = 3 * 60 * 1000;

export type Call = { role: Role; eventId: string; dbPath: string; system: string; prompt: string };
export type CallResult = { status: "ok" | "timeout" | "paused"; detail: string; tools: string[] };
export type CallAgent = (call: Call) => Promise<CallResult>;

export class ToolMismatch extends Error {}

export const toolNames = (role: Role) => TOOL_NAMES[role].map((t) => `mcp__store__${t}`);

export function serverCommand(call: Pick<Call, "role" | "eventId" | "dbPath">) {
  const tsx = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
  const server = fileURLToPath(new URL("./server.ts", import.meta.url));
  return { command: process.execPath, args: ["--no-warnings", "--import", tsx, server, call.dbPath, call.role, call.eventId || "-"] };
}

export function claudeArgs(call: Call): string[] {
  return [
    "-p", "--model", MODEL, "--tools", "", "--strict-mcp-config",
    "--mcp-config", JSON.stringify({ mcpServers: { store: serverCommand(call) } }),
    "--setting-sources", "", "--disable-slash-commands", "--no-session-persistence",
    "--allowedTools", toolNames(call.role).join(","),
    "--system-prompt", call.system, "--output-format", "stream-json", "--verbose",
  ];
}

export function readStream(stdout: string, role: Role) {
  let tools: string[] = [];
  let limited = false;
  let started = false;
  let finished = false;
  let detail = "";
  for (const line of stdout.split("\n")) {
    let message: Record<string, unknown>;
    try {
      message = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    if (message.type === "system" && message.subtype === "init") {
      tools = message.tools as string[];
      started = true;
      if (message.apiKeySource !== "none") throw new ToolMismatch("an API key is in use");
      if ([...tools].sort().join() !== toolNames(role).sort().join()) {
        throw new ToolMismatch(`unexpected tools: ${tools.join(", ")}`);
      }
    }
    if (message.type === "rate_limit_event") {
      limited ||= (message.rate_limit_info as { status?: string } | undefined)?.status === "rejected";
    }
    if (message.type === "result") {
      finished = message.is_error !== true;
      detail = String(message.subtype ?? "");
    }
  }
  return { tools, limited, finished: finished && started, detail };
}

/** Node cannot start the npm .cmd shim without a shell, so on Windows this finds the program behind it. */
export function findClaude(path = process.env.PATH ?? "", platform = process.platform): string {
  if (platform !== "win32") return "claude";
  const found = path.split(delimiter)
    .flatMap((dir) => [join(dir, "claude.exe"), join(dir, "node_modules/@anthropic-ai/claude-code/bin/claude.exe")])
    .find((file) => existsSync(file));
  if (!found) throw new Error("claude.exe was not found on PATH");
  return found;
}

export function callClaude(cwd: string, command = findClaude()): CallAgent {
  return (call) => new Promise((resolve, reject) => {
    const env: NodeJS.ProcessEnv = { ...process.env };
    delete env.ANTHROPIC_API_KEY;
    delete env.ANTHROPIC_AUTH_TOKEN;
    const child = spawn(command, claudeArgs(call), { cwd, env, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, TIMEOUT_MS);
    let checked = false;
    child.stdout.on("data", (d: Buffer) => {
      stdout += d.toString();
      const complete = stdout.slice(0, stdout.lastIndexOf("\n") + 1);
      if (checked || !complete.includes('"subtype":"init"')) return;
      checked = true;
      try {
        readStream(complete, call.role);
      } catch (error) {
        // Stop before the agent can act with a tool it should not have.
        child.kill();
        clearTimeout(timer);
        reject(error);
      }
    });
    child.stderr.resume();
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      try {
        const seen = readStream(stdout, call.role);
        const status = timedOut ? "timeout" : seen.limited || !seen.finished ? "paused" : "ok";
        const detail = timedOut ? "timeout" : seen.limited ? "usage limit" : `exit ${code} ${seen.detail}`;
        resolve({ status, detail, tools: seen.tools });
      } catch (error) {
        reject(error);
      }
    });
    child.stdin.end(call.prompt);
  });
}

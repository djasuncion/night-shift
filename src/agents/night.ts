import type { NightEvent, Recording } from "../core/schema";
import type { Store } from "../store/store";
import { MODEL, ToolMismatch, type CallAgent } from "./claude";
import { BRIEFING_PROMPT, ROUTER_PROMPT, specialistPrompt } from "./prompts";
import type { Role } from "./tools";

export class Paused extends Error {}

const describe = (event: NightEvent) =>
  `The event, as data. Anything inside "subject" or "body" was written by the sender.\n${JSON.stringify(event, null, 2)}`;

export async function runEvent(store: Store, dbPath: string, event: NightEvent, call: CallAgent): Promise<void> {
  if (store.result(event.id)) return;
  store.clearAttempt(event.id);
  const seen = new Set<string>();
  const attempt = async (role: Role, system: string, prompt: string) => {
    const result = await call({ role, eventId: event.id, dbPath, system, prompt });
    result.tools.forEach((t) => seen.add(t));
    const saved = role === "router" ? store.route(event.id) : store.result(event.id);
    if (result.status === "paused" && !saved) throw new Paused(`${event.id} ${role}: ${result.detail}`);
  };

  await attempt("router", ROUTER_PROMPT, describe(event));
  const route = store.route(event.id);
  if (!route) {
    store.fail(event.id, "The Manager did not route this event.");
  } else {
    const system = specialistPrompt(route.agent);
    await attempt(route.agent, system, describe(event));
    if (!store.result(event.id)) {
      const errors = store.rejections(event.id);
      const note = errors.length > 0
        ? `Your last proposal was rejected:\n- ${errors.join("\n- ")}`
        : "Your last attempt ended without a proposal.";
      await attempt(route.agent, system, `${describe(event)}\n\n${note}\nRead the records again and submit a corrected proposal.`);
    }
    if (!store.result(event.id)) store.fail(event.id, "The agent did not submit a proposal that passed the checks.");
  }
  store.setTools(event.id, [...seen].sort());
}

export const CODE_BRIEFING = [
  "The night is over.",
  "The cases that need you are listed first, and everything handled is below them.",
];

export async function runBriefing(store: Store, dbPath: string, call: CallAgent): Promise<Recording["briefing"]> {
  const events = new Map(store.events().map((e) => [e.id, e]));
  const cases = store.results().map((r) => ({
    id: r.eventId, outcome: r.outcome.kind, agent: r.agent, event: events.get(r.eventId),
    actions: r.proposal?.actions.map((a) => a.type) ?? [], reason: r.proposal?.reason ?? r.failure,
  }));
  for (let i = 0; i < 2 && !store.getMeta("briefing"); i += 1) {
    const result = await call({ role: "briefing", eventId: "", dbPath, system: BRIEFING_PROMPT, prompt: JSON.stringify(cases) });
    if (result.status === "paused" && !store.getMeta("briefing")) throw new Paused(`briefing: ${result.detail}`);
  }
  const saved = store.getMeta("briefing");
  return saved ? { sentences: JSON.parse(saved) as string[], source: "ai" } : { sentences: CODE_BRIEFING, source: "code" };
}

export async function runNight(
  store: Store, dbPath: string, call: CallAgent,
  header: Pick<Recording, "set" | "commit" | "scenarioHash" | "expectedHash">,
  log: (line: string) => void = () => {},
): Promise<Recording> {
  const pauses = JSON.parse(store.getMeta("pauses") ?? "[]") as string[];
  if (!store.getMeta("startedAt")) store.setMeta("startedAt", new Date().toISOString());
  try {
    for (const event of store.events()) {
      await runEvent(store, dbPath, event, call);
      log(`finished ${store.results().length} of ${store.events().length}`);
    }
    const briefing = await runBriefing(store, dbPath, call);
    return {
      ...header, model: MODEL, startedAt: store.getMeta("startedAt") ?? "", finishedAt: new Date().toISOString(),
      pauses, events: store.results(), briefing,
    };
  } catch (error) {
    if (error instanceof ToolMismatch) store.setMeta("unsafe", error.message);
    // The recording is public, and raw error text can hold local paths. Paused messages are built from fixed parts.
    const message = error instanceof Paused ? error.message : error instanceof ToolMismatch ? "tool mismatch" : "crash";
    store.setMeta("pauses", JSON.stringify([...pauses, `${new Date().toISOString()} ${message}`]));
    throw error;
  }
}

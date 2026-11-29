import { decide, type Limits } from "./limits";
import type { NightEvent, Outcome, RecordedEvent, Scenario } from "./schema";
import { initialState } from "./state";

export function senderId(scenario: Pick<Scenario, "customers">, event: NightEvent): string | null {
  if (event.channel === "stock") return null;
  const from = event.from.trim().toLowerCase();
  const key = event.channel === "email" ? "email" : "chatHandle";
  return scenario.customers.find((c) => c[key].toLowerCase() === from)?.id ?? null;
}

export function replay(scenario: Scenario, recorded: RecordedEvent[], limits: Limits): Outcome[] {
  let state = initialState(scenario);
  const events = new Map(scenario.events.map((e) => [e.id, e]));
  return recorded.map((r) => {
    const event = events.get(r.eventId);
    if (!event || !r.proposal) return { kind: "agent_failed", actions: [] };
    const result = decide(r.proposal, state, limits, { agent: r.agent, senderId: senderId(scenario, event), at: event.at });
    state = result.state;
    return result.outcome;
  });
}

export const onDesk = (o: Outcome) => o.kind === "held" || o.kind === "blocked" || o.kind === "agent_failed";

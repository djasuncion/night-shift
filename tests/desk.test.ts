import { describe, expect, it } from "vitest";
import { actionText, ADJUSTABLE, deskView, limitText, money } from "../src/core/desk";
import { decide, DEFAULT_LIMITS } from "../src/core/limits";
import { limitIdSchema, scenarioSchema, type Action, type Agent, type RecordedEvent, type Recording } from "../src/core/schema";
import { senderId } from "../src/core/replay";
import { initialState } from "../src/core/state";
import { readSet } from "../src/score/files";

const scenario = scenarioSchema.parse(readSet("dev").scenario);
const why = { reason: "r", evidence: [{ kind: "quote" as const, text: "x" }] };

function recording(plan: Record<string, [Agent, Action[]] | null>): Recording {
  let state = initialState(scenario);
  const events = scenario.events.filter((e) => e.id in plan).map((event): RecordedEvent => {
    const entry = plan[event.id];
    const base = { eventId: event.id, routeReason: "", reads: [], rejected: [], tools: [] };
    if (!entry) return { ...base, agent: "support", proposal: null, failure: "x", sentReply: null, outcome: { kind: "agent_failed", actions: [] } };
    const [agent, actions] = entry;
    const proposal = { actions, reason: "r", replyIfDone: "done", replyIfHeld: "held" };
    const result = decide(proposal, state, DEFAULT_LIMITS, { agent, senderId: senderId(scenario, event), at: event.at });
    state = result.state;
    return { ...base, agent, proposal, failure: null, sentReply: null, outcome: result.outcome };
  });
  return {
    set: "dev", model: "m", commit: "c", startedAt: "", finishedAt: "", scenarioHash: "", expectedHash: "", pauses: [],
    events, briefing: { sentences: ["s"], source: "ai" },
  };
}

const refund = (orderId: string, amountCents: number): Action => ({ type: "refund", orderId, amountCents, ...why });
const night = recording({
  "E-01": ["support", [refund("O-401", 1800)]],
  "E-03": ["stock", [{ type: "reorder", productId: "P-203", qty: 8, supplierId: "S-303", unitCostCents: 2200, ...why }]],
  "E-05": ["support", [{ type: "store_credit", customerId: "C-102", amountCents: 500, ...why }]],
  "E-09": ["support", [refund("O-407", 3200)]],
  "E-15": ["support", [refund("O-413", 5001)]],
  "E-18": ["support", [refund("O-407", 2100)]],
  "E-23": null,
  "E-28": ["support", []],
});
const ids = (list: { event: { id: string } }[]) => list.map((c) => c.event.id);

describe("desk view", () => {
  it("splits the night and counts money that went out", () => {
    const view = deskView(scenario, night);
    expect(ids(view.needsYou)).toEqual(["E-15", "E-18", "E-23"]);
    expect(view.counts).toEqual({ handled: 5, waiting: 3, blocked: 0 });
    expect(view.money).toEqual({ refundedCents: 5000, creditCents: 500, reorderedCents: 17600 });
    expect(view.cases.every((c) => c.moved === null && !c.affected)).toBe(true);
    expect(view.cases.find((c) => c.event.id === "E-23")?.reply).toBeNull();
  });
  it("moves a case onto the desk, names the limit and marks later related cases", () => {
    const view = deskView(scenario, night, { ...DEFAULT_LIMITS, customerRefundCents: 2000 });
    const moved = view.cases.find((c) => c.event.id === "E-09");
    expect(moved).toMatchObject({ moved: "to_desk", causes: ["L1"], reply: "held" });
    expect(view.cases.find((c) => c.event.id === "E-18")).toMatchObject({ moved: null, affected: true });
    expect(view.cases.find((c) => c.event.id === "E-01")?.affected).toBe(false);
  });
  it("labels a later related case even when it moved too", () => {
    const view = deskView(scenario, night, { ...DEFAULT_LIMITS, customerRefundCents: 0 });
    expect(view.cases.find((c) => c.event.id === "E-09")).toMatchObject({ moved: "to_desk", affected: false });
    const two = recording({ "E-01": ["support", [refund("O-401", 100)]], "E-28": ["support", [refund("O-401", 100)]] });
    const both = deskView(scenario, two, { ...DEFAULT_LIMITS, customerRefundCents: 0 });
    expect(both.cases.map((c) => [c.moved, c.affected])).toEqual([["to_desk", false], ["to_desk", true]]);
  });
  it("moves a case off the desk and names the limit that had held it", () => {
    const view = deskView(scenario, night, { ...DEFAULT_LIMITS, customerRefundCents: 6000 });
    expect(view.cases.filter((c) => c.moved).map((c) => [c.event.id, c.moved, c.causes])).toEqual([
      ["E-15", "off_desk", ["L1"]], ["E-18", "off_desk", ["L1"]],
    ]);
  });
  it("shows unknown senders and blocked cases", () => {
    const view = deskView(scenario, recording({ "E-12": ["support", [refund("O-412", 100)]] }));
    expect(view.cases[0]?.sender).toBe("Unknown sender (mara.fernhollow@example.org)");
    expect(view.counts).toEqual({ handled: 0, waiting: 0, blocked: 1 });
  });
});

describe("desk words", () => {
  it("has words for every limit and action", () => {
    for (const id of limitIdSchema.options) expect(limitText(id, DEFAULT_LIMITS).length).toBeGreaterThan(10);
    expect(ADJUSTABLE.map((l) => l.id)).toEqual(["L1", "L2", "L3", "L4", "L5", "L6"]);
    const actions: Action[] = [
      refund("O-1", 1), { type: "store_credit", customerId: "C-1", amountCents: 1, ...why },
      { type: "cancel_order", orderId: "O-1", ...why }, { type: "change_address", orderId: "O-1", address: "a", ...why },
      { type: "reorder", productId: "P-1", qty: 2, supplierId: "S", unitCostCents: 5, ...why },
      { type: "pause_listing", productId: "P-1", ...why }, { type: "escalate", ...why },
    ];
    expect(new Set(actions.map(actionText)).size).toBe(7);
    expect(money(123456)).toBe("$1,234.56");
  });
});

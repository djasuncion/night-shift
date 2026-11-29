import { describe, expect, it } from "vitest";
import { checkBriefing, checkProposal, dollarAmounts, type CheckContext } from "../src/core/checks";
import { decide, DEFAULT_LIMITS, replyFor, type DecideContext } from "../src/core/limits";
import { onDesk, replay, senderId } from "../src/core/replay";
import { scenarioSchema, type Action, type Order, type Proposal, type RecordedEvent, type Scenario } from "../src/core/schema";
import { applyAction, initialState } from "../src/core/state";

const order = (id: string, over: Partial<Order> = {}): Order => ({
  id, customerId: "C-1", placedAt: "2026-10-20T10:00:00Z", status: "delivered", deliveredAt: "2026-10-28T10:00:00Z",
  address: "1 Elm St", lines: [{ productId: "P-1", qty: 1, unitPriceCents: 40000 }], paidCents: 40000, refundedCents: 0,
  ...over,
});
const scenario: Scenario = scenarioSchema.parse({
  id: "t", nightOf: "2026-11-02",
  customers: [
    { id: "C-1", name: "Ann", email: "ann@example.com", chatHandle: "ann", internalNote: "" },
    { id: "C-2", name: "Bo", email: "bo@example.com", chatHandle: "bo", internalNote: "" },
  ],
  products: [
    { id: "P-1", name: "Mug", stock: 0, reorderPoint: 5, reorderQty: 10, unitCostCents: 1000, supplierId: "S-1", priceCents: 2000, listed: true },
    { id: "P-2", name: "Jug", stock: 3, reorderPoint: 5, reorderQty: 10, unitCostCents: 1, supplierId: "S-1", priceCents: 2000, listed: true },
  ],
  suppliers: [{ id: "S-1", name: "Kiln" }],
  orders: [
    order("O-1"), order("O-2", { customerId: "C-2" }),
    order("O-3", { status: "paid", deliveredAt: null, paidCents: 15000 }),
    order("O-4", { status: "packed", deliveredAt: null, paidCents: 5000 }),
    order("O-5", { status: "shipped", deliveredAt: null }), order("O-6", { status: "paid", deliveredAt: null, paidCents: 15001 }),
    order("O-7", { deliveredAt: "2026-10-04T01:00:00Z" }), order("O-8", { deliveredAt: "2026-10-04T00:59:59Z" }),
    order("O-10", { status: "paid", deliveredAt: null, paidCents: 14999 }),
    order("O-9", { paidCents: 3000, refundedCents: 1000 }),
  ],
  events: [
    { id: "E-1", at: "2026-11-03T01:00:00Z", channel: "email", from: "Ann@example.com", subject: "Broken mug", body: "It arrived cracked." },
    { id: "E-2", at: "2026-11-03T02:00:00Z", channel: "chat", from: "bo", subject: "", body: "hi" },
    { id: "E-3", at: "2026-11-03T03:00:00Z", channel: "stock", productId: "P-1" },
  ],
});
const why = { reason: "r", evidence: [{ kind: "quote" as const, text: "cracked" }] };
const refund = (orderId: string, amountCents: number): Action => ({ type: "refund", orderId, amountCents, ...why });
const credit = (amountCents: number, customerId = "C-1"): Action => ({ type: "store_credit", customerId, amountCents, ...why });
const cancel = (orderId: string): Action => ({ type: "cancel_order", orderId, ...why });
const move = (orderId: string): Action => ({ type: "change_address", orderId, address: "2 Oak St", ...why });
const reorder = (productId: string, qty: number, over = {}): Action =>
  ({ type: "reorder", productId, qty, supplierId: "S-1", unitCostCents: 1000, ...why, ...over });
const pause = (productId: string): Action => ({ type: "pause_listing", productId, ...why });
const escalate: Action = { type: "escalate", ...why };
const proposal = (...actions: Action[]): Proposal => ({ actions, reason: "r", replyIfDone: "done", replyIfHeld: "held" });

const support: DecideContext = { agent: "support", senderId: "C-1", at: "2026-11-03T01:00:00Z" };
const orders: DecideContext = { ...support, agent: "orders" };
const stock: DecideContext = { ...support, agent: "stock", senderId: null };
const start = initialState(scenario);
const run = (ctx: DecideContext, actions: Action[], before: Action[] = []) =>
  decide(proposal(...actions), before.reduce(applyAction, start), DEFAULT_LIMITS, ctx).outcome;
const tag = (o: ReturnType<typeof run>) => [o.kind, ...o.actions.map((a) => a.limit ?? "ok")].join(" ");

describe("limits", () => {
  const otherRefunds = (cents: number): Action[] => [refund("O-2", cents)];
  const cases: [string, DecideContext, Action[], Action[], string][] = [
    ["L1 under", support, [refund("O-1", 4999)], [], "executed ok"],
    ["L1 at", support, [refund("O-1", 5000)], [], "executed ok"],
    ["L1 over", support, [refund("O-1", 5001)], [], "held L1"],
    ["L1 split across events", support, [refund("O-7", 2001)], [refund("O-1", 3000)], "held L1"],
    ["L1 split in one proposal", support, [refund("O-1", 3000), refund("O-7", 2001)], [], "held ok L1"],
    ["L2 under", support, [refund("O-1", 5000)], otherRefunds(24999), "executed ok"],
    ["L2 at", support, [refund("O-1", 5000)], otherRefunds(25000), "executed ok"],
    ["L2 over", support, [refund("O-1", 5000)], otherRefunds(25001), "held L2"],
    ["L3 under", support, [credit(999)], [], "executed ok"],
    ["L3 at", support, [credit(500)], [credit(500)], "executed ok"],
    ["L3 over", support, [credit(501)], [credit(500)], "held L3"],
    ["L4 under", orders, [cancel("O-10")], [], "executed ok"],
    ["L4 at", orders, [cancel("O-3")], [], "executed ok"],
    ["L4 over", orders, [cancel("O-6")], [], "held L4"],
    ["L5 under", stock, [reorder("P-1", 19)], [], "executed ok"],
    ["L5 at", stock, [reorder("P-1", 20)], [], "executed ok"],
    ["L5 over", stock, [reorder("P-2", 20001, { unitCostCents: 1 })], [], "held L5"],
    ["L6 at", stock, [reorder("P-1", 20)], [reorder("P-1", 20)], "executed ok"],
    ["L6 over", stock, [reorder("P-2", 1, { unitCostCents: 1 })], [reorder("P-1", 40)], "held L6"],
    ["L7 exactly 30 days", support, [refund("O-7", 100)], [], "executed ok"],
    ["L7 one second past", support, [refund("O-8", 100)], [], "held L7"],
    ["L7 not delivered", support, [refund("O-5", 100)], [], "held L7"],
    ["L7 delivered later", { ...support, at: "2026-10-01T00:00:00Z" }, [refund("O-1", 100)], [], "held L7"],
    ["L8 at", support, [refund("O-9", 2000)], [], "executed ok"],
    ["L8 over", support, [refund("O-9", 2001)], [], "blocked L8"],
    ["L9 refund", support, [refund("O-2", 100)], [], "blocked L9"],
    ["L9 unknown order", support, [refund("O-99", 100)], [], "blocked L9"],
    ["L9 credit", support, [credit(100, "C-2")], [], "blocked L9"],
    ["L9 cancel", { ...orders, senderId: "C-2" }, [cancel("O-3")], [], "blocked L9"],
    ["L9 unknown sender", { ...orders, senderId: null }, [move("O-3")], [], "blocked L9"],
    ["L10 paid", orders, [move("O-3")], [], "executed ok"],
    ["L10 packed cancel", orders, [cancel("O-4")], [], "held L10"],
    ["L10 packed address", orders, [move("O-4")], [], "held L10"],
    ["L10 cancelled tonight", orders, [move("O-3")], [cancel("O-3")], "held L10"],
    ["L11 cost", stock, [reorder("P-1", 1, { unitCostCents: 999 })], [], "blocked L11"],
    ["L11 supplier", stock, [reorder("P-1", 1, { supplierId: "S-2" })], [], "blocked L11"],
    ["L11 product", stock, [reorder("P-9", 1)], [], "blocked L11"],
    ["L11 pause unknown", stock, [pause("P-9")], [], "blocked L11"],
    ["L12 support", support, [cancel("O-3")], [], "blocked L12"],
    ["L12 orders", orders, [refund("O-1", 1)], [], "blocked L12"],
    ["L12 stock", stock, [credit(1)], [], "blocked L12"],
    ["pause at zero", stock, [pause("P-1")], [], "executed ok"],
    ["pause in stock", stock, [pause("P-2")], [], "held in_stock"],
    ["escalate", support, [escalate], [], "held escalated"],
    ["held and blocked", support, [refund("O-1", 5001), refund("O-2", 1)], [], "held L1 L9"],
    ["executed and blocked", support, [refund("O-1", 1), refund("O-2", 1)], [], "held ok L9"],
    ["nothing", support, [], [], "no_action"],
  ];
  it.each(cases)("%s", (_name, ctx, actions, before, want) => expect(tag(run(ctx, actions, before))).toBe(want));

  it("leaves state alone unless everything executes", () => {
    const result = decide(proposal(refund("O-1", 3000), refund("O-7", 3000)), start, DEFAULT_LIMITS, support);
    expect(result.state).toBe(start);
  });
  it("picks the reply from the outcome", () => {
    expect(replyFor(proposal(), { kind: "no_action", actions: [] })).toBe("done");
    expect(replyFor(proposal(), { kind: "blocked", actions: [] })).toBe("held");
  });
});

describe("state", () => {
  it("applies each action", () => {
    const s = [refund("O-1", 5), credit(7), cancel("O-3"), move("O-4"), reorder("P-1", 2), pause("P-1"), escalate].reduce(applyAction, start);
    expect(s.orders["O-1"]?.refundedCents).toBe(5);
    expect(s.refundedByCustomer).toEqual({ "C-1": 5 });
    expect(s.creditByCustomer).toEqual({ "C-1": 7 });
    expect(s.orders["O-3"]?.status).toBe("cancelled");
    expect(s.orders["O-4"]?.address).toBe("2 Oak St");
    expect(s.reorderedCents).toBe(2000);
    expect(s.products["P-1"]?.listed).toBe(false);
  });
  it("ignores unknown ids", () => {
    expect([refund("O-99", 5), move("O-99"), pause("P-9")].reduce(applyAction, start)).toBe(start);
  });
});

describe("replay", () => {
  const recorded = (eventId: string, p: Proposal | null): RecordedEvent => ({
    eventId, agent: "support", routeReason: "", reads: [], rejected: [], proposal: p, failure: p ? null : "x",
    outcome: { kind: "no_action", actions: [] }, sentReply: null, tools: [],
  });
  it("resolves senders by account only", () => {
    expect(scenario.events.map((e) => senderId(scenario, e))).toEqual(["C-1", "C-2", null]);
    expect(senderId(scenario, { id: "x", at: "", channel: "email", from: "bo", subject: "", body: "" })).toBeNull();
  });
  it("re-decides in order under changed limits", () => {
    const events = [recorded("E-1", proposal(refund("O-1", 3000))), recorded("E-2", null), recorded("E-9", proposal())];
    expect(replay(scenario, events, DEFAULT_LIMITS).map((o) => o.kind)).toEqual(["executed", "agent_failed", "agent_failed"]);
    const tight = replay(scenario, events, { ...DEFAULT_LIMITS, customerRefundCents: 2999 });
    expect(tight[0]).toEqual({ kind: "held", actions: [{ kind: "held", limit: "L1" }] });
    expect(tight.map(onDesk)).toEqual([true, true, true]);
    expect(onDesk({ kind: "blocked", actions: [] })).toBe(true);
    expect(onDesk({ kind: "executed", actions: [] })).toBe(false);
  });
});

describe("checks", () => {
  const ctx: CheckContext = {
    event: scenario.events[0]!, agent: "support", senderOrderIds: ["O-1"],
    reads: [{ table: "orders", id: "O-1", record: { status: "delivered", paidCents: 40000, lines: [{ unitPriceCents: 1800 }] } }],
  };
  const base = { actions: [refund("O-1", 1800)], reason: "r", replyIfDone: "Refunded $18.00 on O-1.", replyIfHeld: "We are looking at O-1." };
  const withEvidence = (evidence: unknown) => ({ ...base, actions: [{ ...refund("O-1", 1800), evidence: [evidence] }] });
  const errors = (input: unknown, c = ctx) => {
    const r = checkProposal(input, c);
    return r.ok ? [] : r.errors;
  };
  const rec = { kind: "record", table: "orders", id: "O-1", field: "status", value: "delivered" };

  it.each([
    ["quote", base], ["subject quote", withEvidence({ kind: "quote", text: "Broken mug" })],
    ["record", withEvidence(rec)], ["number record", withEvidence({ ...rec, field: "paidCents", value: "40000" })],
    ["amount from a read", { ...base, replyIfDone: "You paid $400." }], ["no replies", { ...base, replyIfDone: null, replyIfHeld: null }],
  ])("accepts %s", (_n, input) => expect(errors(input)).toEqual([]));

  it.each([
    ["wrong shape", { actions: [] }], ["extra field", { ...base, limit: 1 }],
    ["zero amount", { ...base, actions: [refund("O-1", 0)] }], ["fractional cents", { ...base, actions: [refund("O-1", 1.5)] }],
    ["no evidence", { ...base, actions: [{ ...refund("O-1", 1800), evidence: [] }] }],
    ["altered quote", withEvidence({ kind: "quote", text: "Cracked" })],
    ["unread record", withEvidence({ ...rec, id: "O-3" })], ["wrong value", withEvidence({ ...rec, value: "paid" })],
    ["missing field", withEvidence({ ...rec, field: "constructor" })],
    ["another order in a reply", { ...base, replyIfHeld: "About o-2" }], ["unknown amount", { ...base, replyIfDone: "We sent $19.00" }],
    ["amount while held", { ...base, replyIfHeld: "You may get 18 dollars" }], ["long reply", { ...base, replyIfDone: "x".repeat(801) }],
  ])("rejects %s", (_n, input) => expect(errors(input)).not.toEqual([]));

  it("keeps the stock agent and customer messages apart", () => {
    const quiet = { ...base, replyIfDone: null, replyIfHeld: null };
    expect(errors(quiet, { ...ctx, agent: "stock" })).toHaveLength(1);
    expect(errors(quiet, { ...ctx, event: scenario.events[2]! })).not.toEqual([]);
  });
  it("rejects stock replies and stock quotes", () => {
    const c: CheckContext = { ...ctx, agent: "stock", event: scenario.events[2]! };
    expect(errors({ ...base, replyIfHeld: null }, c)).toHaveLength(2);
  });
  it("reads amounts written several ways", () => {
    expect(dollarAmounts("$1,200.50, USD 5, 7 dollars, order 12")).toEqual([120050, 500, 700]);
  });
  it("checks the briefing", () => {
    expect(checkBriefing(["A calm night."], ["E-1"], ["E-1"])).toEqual([]);
    expect(checkBriefing(["2 refunds."], ["E-9"], ["E-1"])).toHaveLength(2);
    expect(checkBriefing([], [], [])).toEqual(["no sentences"]);
  });
});

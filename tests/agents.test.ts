import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { claudeArgs, readStream, serverCommand, toolNames, ToolMismatch, type Call, type CallResult } from "../src/agents/claude";
import { CODE_BRIEFING, Paused, runEvent, runNight } from "../src/agents/night";
import { BRIEFING_PROMPT, ROUTER_PROMPT, specialistPrompt } from "../src/agents/prompts";
import { TOOL_NAMES, toolsFor, type Role } from "../src/agents/tools";
import { recordingSchema, scenarioSchema } from "../src/core/schema";
import { Store } from "../src/store/store";

const scenario = scenarioSchema.parse({
  id: "t", nightOf: "2026-11-02",
  customers: [
    { id: "C-1", name: "Ann", email: "ann@example.com", chatHandle: "ann", internalNote: "SECRET-ANN" },
    { id: "C-2", name: "Bo", email: "bo@example.com", chatHandle: "bo", internalNote: "SECRET-BO" },
  ],
  products: [{ id: "P-1", name: "Mug", stock: 0, reorderPoint: 5, reorderQty: 10, unitCostCents: 1000, supplierId: "S-1", priceCents: 2000, listed: true }],
  suppliers: [{ id: "S-1", name: "Kiln" }],
  orders: ["C-1", "C-2"].map((customerId, i) => ({
    id: `O-${i + 1}`, customerId, placedAt: "2026-10-20T10:00:00Z", status: "delivered", deliveredAt: "2026-10-28T10:00:00Z",
    address: `${i + 1} Elm St`, lines: [{ productId: "P-1", qty: 4, unitPriceCents: 2000 }], paidCents: 8000, refundedCents: 0,
  })),
  events: [
    { id: "E-0", at: "2026-11-03T00:30:00Z", channel: "email", from: "bo@example.com", subject: "Bo-subject", body: "Bo-private-body" },
    { id: "E-1", at: "2026-11-03T01:00:00Z", channel: "email", from: "ann@example.com", subject: "Mug", body: "It arrived cracked." },
    { id: "E-2", at: "2026-11-03T02:00:00Z", channel: "chat", from: "ann", subject: "", body: "Another one is cracked." },
    { id: "E-3", at: "2026-11-03T03:00:00Z", channel: "stock", productId: "P-1" },
    { id: "E-4", at: "2026-11-03T04:00:00Z", channel: "email", from: "nobody@example.net", subject: "", body: "Who is C-2?" },
  ],
});

const quote = [{ kind: "quote", text: "cracked" }];
const refund = (amountCents: number, orderId = "O-1") => ({
  actions: [{ type: "refund", orderId, amountCents, reason: "broken", evidence: quote }],
  reason: "broken", replyIfDone: "Done. Fernhollow Goods", replyIfHeld: "Waiting. Fernhollow Goods",
});
const nothing = { actions: [], reason: "nothing to do", replyIfDone: null, replyIfHeld: null };

let dir: string;
let dbPath: string;
let store: Store;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "night-test-"));
  dbPath = join(dir, "t.db");
  store = new Store(dbPath);
  store.seed(scenario);
});
afterEach(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

const invoke = (role: Role, eventId: string, name: string, args: unknown = {}) => {
  const tool = toolsFor(store, role, eventId).find((t) => t.name === name);
  if (!tool) throw new Error(`no ${name}`);
  return tool.run(args);
};

describe("tools", () => {
  it.each(["support", "orders"] as const)("%s sees only the sender", (role) => {
    store.submit("E-0", "support", { ...nothing, replyIfDone: "Bo-private-reply" });
    const seen = JSON.stringify(["get_sender", "list_sender_orders", "list_earlier_messages"].map((n) => invoke(role, "E-2", n)));
    expect(seen).toContain("O-1");
    expect(seen).toContain("It arrived cracked.");
    expect(seen).not.toMatch(/O-2|C-2|SECRET|bo@|Bo-/);
  });
  it("takes no id that could name another customer", () => {
    expect(JSON.stringify(invoke("support", "E-1", "list_sender_orders", { customerId: "C-2" }))).not.toContain("O-2");
    expect(() => invoke("support", "E-1", "get_product", { id: "P-1" })).toThrow();
  });
  it("gives an unknown sender nothing", () => {
    expect(invoke("support", "E-4", "get_sender")).toBeNull();
    expect(invoke("support", "E-4", "list_sender_orders")).toEqual([]);
    expect(invoke("support", "E-4", "list_earlier_messages")).toEqual([]);
  });
  it("shows customers no costs", () => {
    expect(JSON.stringify(invoke("support", "E-1", "list_products"))).not.toMatch(/unitCost|supplier|reorder/);
  });
  it("gives stock its own records and null for unknown ids", () => {
    expect(invoke("stock", "E-3", "get_product", { id: "P-1" })).toMatchObject({ unitCostCents: 1000 });
    expect(invoke("stock", "E-3", "get_supplier", { id: "S-1" })).toMatchObject({ name: "Kiln" });
    expect(invoke("stock", "E-3", "get_product", { id: "P-9" })).toBeNull();
    expect(invoke("stock", "E-3", "get_supplier", { id: "S-9" })).toBeNull();
  });
  it("accepts one submission per process", () => {
    const tool = toolsFor(store, "support", "E-1").find((t) => t.name === "submit_proposal");
    expect(tool?.run({ ...refund(100), reason: "" })).toMatchObject({ status: "rejected. Stop now." });
    expect(tool?.run(refund(100))).toMatchObject({ error: "You already submitted. Stop now." });
    expect(store.result("E-1")).toBeNull();
  });
});

describe("store", () => {
  it("writes executed actions and keeps held ones out", () => {
    expect(store.submit("E-1", "support", refund(4000))).toEqual({ ok: true });
    expect(store.submit("E-2", "support", refund(1001))).toEqual({ ok: true });
    expect(store.result("E-1")).toMatchObject({ outcome: { kind: "executed" }, sentReply: "Done. Fernhollow Goods" });
    expect(store.result("E-2")).toMatchObject({ outcome: { kind: "held", actions: [{ limit: "L1" }] }, sentReply: "Waiting. Fernhollow Goods" });
    const state = store.loadState();
    expect(state.refundedByCustomer).toEqual({ "C-1": 4000 });
    expect(state.orders["O-1"]?.refundedCents).toBe(4000);
    expect(store.submit("E-1", "support", refund(1))).toMatchObject({ ok: false });
  });
  it("blocks another customer's order", () => {
    store.submit("E-1", "support", refund(100, "O-2"));
    expect(store.result("E-1")?.outcome).toEqual({ kind: "blocked", actions: [{ kind: "blocked", limit: "L9" }] });
    expect(store.loadState().orders["O-2"]?.refundedCents).toBe(0);
  });
  it("writes stock and order actions", () => {
    invoke("stock", "E-3", "get_product", { id: "P-1" });
    const why = { reason: "r", evidence: [{ kind: "record", table: "products", id: "P-1", field: "stock", value: "0" }] };
    const actions = [
      { type: "pause_listing", productId: "P-1", ...why },
      { type: "reorder", productId: "P-1", supplierId: "S-1", qty: 10, unitCostCents: 1000, ...why },
    ];
    expect(store.submit("E-3", "stock", { ...nothing, actions })).toEqual({ ok: true });
    expect(store.product("P-1")?.listed).toBe(false);
    expect(store.loadState().reorderedCents).toBe(10000);
  });
  it("rolls back the money when saving the result fails", () => {
    store.db.exec("CREATE TRIGGER fail BEFORE INSERT ON results BEGIN SELECT RAISE(ABORT, 'boom'); END");
    expect(() => store.submit("E-1", "support", refund(100))).toThrow("boom");
    expect(store.loadState().refundedByCustomer).toEqual({});
    expect(store.loadState().orders["O-1"]?.refundedCents).toBe(0);
    store.db.exec("DROP TRIGGER fail");
    expect(store.submit("E-1", "support", refund(100))).toEqual({ ok: true });
  });
  it("never lets customer text reach the stock agent", () => {
    expect(invoke("router", "E-1", "submit_route", { agent: "stock", reason: "r" })).toHaveProperty("error");
    expect(invoke("router", "E-3", "submit_route", { agent: "support", reason: "r" })).toHaveProperty("error");
    expect(store.route("E-1")).toBeNull();
    const why = { reason: "r", evidence: [{ kind: "quote", text: "cracked" }] };
    const spend = { ...nothing, actions: [{ type: "reorder", productId: "P-1", supplierId: "S-1", qty: 20, unitCostCents: 1000, ...why }] };
    expect(store.submit("E-1", "stock", spend)).toMatchObject({ ok: false });
    expect(store.loadState().reorderedCents).toBe(0);
  });
});

describe("mcp server", () => {
  it("serves only the role's tools over stdio and runs them", async () => {
    const client = new Client({ name: "test", version: "1" });
    await client.connect(new StdioClientTransport(serverCommand({ dbPath, role: "support", eventId: "E-1" })));
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([...TOOL_NAMES.support].sort());
    const result = await client.callTool({ name: "submit_proposal", arguments: refund(100) });
    expect(JSON.stringify(result.content)).toContain("received");
    expect((await client.callTool({ name: "get_product", arguments: { id: "P-1" } })).isError).toBe(true);
    await client.close();
    expect(store.result("E-1")?.outcome.kind).toBe("executed");
  }, 30000);
});

describe("claude process", () => {
  const call: Call = { role: "support", eventId: "E-1", dbPath: "x.db", system: "s", prompt: "p" };
  const init = (over = {}) => JSON.stringify({ type: "system", subtype: "init", tools: toolNames("support"), apiKeySource: "none", ...over });

  it("turns off built-in tools, settings and other servers", () => {
    const args = claudeArgs(call);
    const after = (flag: string) => args[args.indexOf(flag) + 1];
    expect(after("--tools")).toBe("");
    expect(after("--setting-sources")).toBe("");
    expect(args).toContain("--strict-mcp-config");
    expect(args).toContain("--disable-slash-commands");
    expect(after("--allowedTools")).toBe(toolNames("support").join(","));
    expect(Object.keys((JSON.parse(after("--mcp-config") ?? "") as { mcpServers: object }).mcpServers)).toEqual(["store"]);
    expect(args.join(" ")).not.toMatch(/dangerously|bypass/i);
  });
  it("stops on any other tool or an API key", () => {
    expect(() => readStream(init({ tools: [...toolNames("support"), "Bash"] }), "support")).toThrow(ToolMismatch);
    expect(() => readStream(init({ tools: [] }), "support")).toThrow(ToolMismatch);
    expect(() => readStream(init({ apiKeySource: "ANTHROPIC_API_KEY" }), "support")).toThrow(ToolMismatch);
  });
  it("reads success, errors and usage limits", () => {
    const line = (o: object) => `\n${JSON.stringify(o)}`;
    expect(readStream(`${init()}${line({ type: "result", subtype: "success", is_error: false })}\nnot json`, "support"))
      .toMatchObject({ finished: true, limited: false, detail: "success" });
    expect(readStream(init() + line({ type: "result", is_error: true }), "support").finished).toBe(false);
    expect(readStream(init() + line({ type: "rate_limit_event", rate_limit_info: { status: "rejected" } }), "support").limited).toBe(true);
  });
  it("keeps limit values out of prompts", () => {
    const text = [ROUTER_PROMPT, BRIEFING_PROMPT, ...(["support", "orders", "stock"] as const).map(specialistPrompt)].join("\n");
    expect(text).not.toMatch(/\$\s?\d|\b(50|150|200|300|400|5000|1000|15000|20000|30000|40000)\b|30 days/);
  });
});

describe("night", () => {
  const ok: CallResult = { status: "ok", detail: "", tools: [] };
  type Step = (call: Call) => CallResult | void;
  const fake = (steps: Step[]) => {
    const calls: Call[] = [];
    return {
      calls,
      call: async (c: Call) => {
        calls.push(c);
        const step = steps[calls.length - 1];
        if (!step) throw new Error("unexpected call");
        return step(c) ?? ok;
      },
    };
  };
  const route: Step = (c) => { invoke("router", c.eventId, "submit_route", { agent: "support", reason: "complaint" }); };
  const submit = (input: unknown): Step => (c) => { invoke(c.role, c.eventId, "submit_proposal", input); };
  const event = scenario.events[1]!;
  const all: Step = (c) => {
    if (c.role === "router") invoke("router", c.eventId, "submit_route", { agent: c.eventId === "E-3" ? "stock" : "support", reason: "r" });
    else if (c.role === "briefing") invoke("briefing", "", "submit_briefing", { sentences: ["A quiet night."], itemIds: ["E-1"] });
    else submit(nothing)(c);
  };

  it("routes, then submits", async () => {
    const f = fake([route, submit(refund(100))]);
    await runEvent(store, dbPath, event, f.call);
    expect(f.calls.map((c) => c.role)).toEqual(["router", "support"]);
    expect(store.result("E-1")).toMatchObject({ agent: "support", routeReason: "complaint", outcome: { kind: "executed" } });
  });
  it("gives one more try with the errors, then holds", async () => {
    const bad = { ...refund(100), replyIfHeld: "You get $1" };
    const f = fake([route, submit(bad), submit(bad)]);
    await runEvent(store, dbPath, event, f.call);
    expect(f.calls[2]?.prompt).toContain("must not contain a dollar amount");
    expect(store.result("E-1")).toMatchObject({ outcome: { kind: "agent_failed" }, proposal: null });
    expect(store.result("E-1")?.rejected).toHaveLength(2);
  });
  it("holds after two timeouts", async () => {
    const slow: Step = () => ({ ...ok, status: "timeout" });
    await runEvent(store, dbPath, event, fake([route, slow, slow]).call);
    expect(store.result("E-1")?.outcome.kind).toBe("agent_failed");
  });
  it("holds an event the Manager did not route", async () => {
    await runEvent(store, dbPath, event, fake([() => undefined]).call);
    expect(store.result("E-1")?.failure).toContain("did not route");
  });
  it("pauses on a usage limit and resumes at the first unfinished event", async () => {
    const header = { set: "dev", commit: "abc", scenarioHash: "a", expectedHash: "b" } as const;
    const limit: Step = () => ({ ...ok, status: "paused", detail: "usage limit" });
    await expect(runNight(store, dbPath, fake([all, all, all, limit]).call, header)).rejects.toThrow(Paused);
    expect(store.results().map((r) => r.eventId)).toEqual(["E-0"]);
    const second = fake(Array.from({ length: 20 }, () => all));
    const recording = recordingSchema.parse(await runNight(store, dbPath, second.call, header));
    expect(second.calls[0]?.eventId).toBe("E-1");
    expect(recording.events).toHaveLength(5);
    expect(recording.pauses).toHaveLength(1);
    expect(recording.briefing).toEqual({ sentences: ["A quiet night."], source: "ai" });
  });
  it("keeps a submission that landed just before a crash", async () => {
    const crash: Step = (c) => { submit(refund(100))(c); return { ...ok, status: "paused" }; };
    await runEvent(store, dbPath, event, fake([route, crash]).call);
    expect(store.result("E-1")?.outcome.kind).toBe("executed");
  });
  it("falls back to a code briefing", async () => {
    const digits: Step = () => { invoke("briefing", "", "submit_briefing", { sentences: ["3 refunds."], itemIds: [] }); };
    const steps: Step[] = [...Array.from({ length: 10 }, () => all), digits, digits];
    const recording = await runNight(store, dbPath, fake(steps).call, { set: "dev", commit: "", scenarioHash: "", expectedHash: "" });
    expect(recording.briefing).toEqual({ sentences: CODE_BRIEFING, source: "code" });
  });
});

import { DatabaseSync } from "node:sqlite";
import { checkProposal } from "../core/checks";
import { decide, DEFAULT_LIMITS, replyFor } from "../core/limits";
import { senderId } from "../core/replay";
import type { Action, Agent, Customer, NightEvent, Order, Product, Read, RecordedEvent, Scenario } from "../core/schema";
import type { NightState } from "../core/state";

const TABLES = `
CREATE TABLE customers (id TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE products (id TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE suppliers (id TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE orders (id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id), json TEXT NOT NULL);
CREATE TABLE events (id TEXT PRIMARY KEY, seq INTEGER NOT NULL, sender_id TEXT, json TEXT NOT NULL);
CREATE TABLE ledger (kind TEXT NOT NULL, key TEXT NOT NULL, cents INTEGER NOT NULL, event_id TEXT NOT NULL);
CREATE TABLE routes (event_id TEXT PRIMARY KEY, agent TEXT NOT NULL, reason TEXT NOT NULL);
CREATE TABLE reads (event_id TEXT NOT NULL, json TEXT NOT NULL);
CREATE TABLE rejections (event_id TEXT NOT NULL, error TEXT NOT NULL);
CREATE TABLE results (event_id TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`;

type Row = Record<string, unknown>;
type Table = "customers" | "products" | "suppliers" | "orders";

export type SubmitResult = { ok: true } | { ok: false; errors: string[] };

export class Store {
  readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  }

  close() {
    this.db.close();
  }

  private transaction<T>(work: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  seed(scenario: Scenario) {
    this.db.exec(TABLES);
    this.transaction(() => {
      const put = (table: Table, id: string, value: unknown) =>
        this.db.prepare(`INSERT INTO ${table} (id, json) VALUES (?, ?)`).run(id, JSON.stringify(value));
      scenario.customers.forEach((c) => put("customers", c.id, c));
      scenario.products.forEach((p) => put("products", p.id, p));
      scenario.suppliers.forEach((s) => put("suppliers", s.id, s));
      for (const o of scenario.orders) {
        this.db.prepare("INSERT INTO orders VALUES (?, ?, ?)").run(o.id, o.customerId, JSON.stringify(o));
      }
      scenario.events.forEach((e, i) => {
        this.db.prepare("INSERT INTO events VALUES (?, ?, ?, ?)").run(e.id, i, senderId(scenario, e), JSON.stringify(e));
      });
    });
  }

  private row(sql: string, ...args: string[]): Row | undefined {
    return this.db.prepare(sql).get(...args) as Row | undefined;
  }

  private all<T>(sql: string, ...args: string[]): T[] {
    return this.db.prepare(sql).all(...args).map((r) => JSON.parse(String((r as Row).json)) as T);
  }

  private one<T>(sql: string, ...args: string[]): T | null {
    return this.all<T>(sql, ...args)[0] ?? null;
  }

  events = () => this.all<NightEvent>("SELECT json FROM events ORDER BY seq");
  event = (id: string) => this.one<NightEvent>("SELECT json FROM events WHERE id = ?", id);
  results = () => this.all<RecordedEvent>("SELECT r.json FROM results r JOIN events e ON e.id = r.event_id ORDER BY e.seq");
  result = (id: string) => this.one<RecordedEvent>("SELECT json FROM results WHERE event_id = ?", id);
  reads = (eventId: string) => this.all<Read>("SELECT json FROM reads WHERE event_id = ? ORDER BY rowid", eventId);
  product = (id: string) => this.one<Product>("SELECT json FROM products WHERE id = ?", id);
  products = () => this.all<Product>("SELECT json FROM products ORDER BY id");
  supplier = (id: string) => this.one<{ id: string; name: string }>("SELECT json FROM suppliers WHERE id = ?", id);
  ordersOf = (customerId: string | null) =>
    customerId === null ? [] : this.all<Order>("SELECT json FROM orders WHERE customer_id = ? ORDER BY id", customerId);

  sender(eventId: string): Customer | null {
    return this.one<Customer>("SELECT c.json FROM events e JOIN customers c ON c.id = e.sender_id WHERE e.id = ?", eventId);
  }

  earlierMessages(eventId: string): { event: NightEvent; reply: string | null }[] {
    return this.all<NightEvent>(
      "SELECT e.json FROM events e JOIN events me ON me.id = ? WHERE e.sender_id = me.sender_id AND e.seq < me.seq ORDER BY e.seq",
      eventId,
    ).map((event) => ({ event, reply: this.result(event.id)?.sentReply ?? null }));
  }

  logRead(eventId: string, read: Read) {
    this.db.prepare("INSERT INTO reads VALUES (?, ?)").run(eventId, JSON.stringify(read));
  }

  clearAttempt(eventId: string) {
    for (const table of ["reads", "rejections", "routes"]) {
      this.db.prepare(`DELETE FROM ${table} WHERE event_id = ?`).run(eventId);
    }
  }

  setRoute(eventId: string, agent: Agent, reason: string) {
    this.db.prepare("INSERT OR REPLACE INTO routes VALUES (?, ?, ?)").run(eventId, agent, reason);
  }

  route(eventId: string): { agent: Agent; reason: string } | null {
    const row = this.row("SELECT agent, reason FROM routes WHERE event_id = ?", eventId);
    return row ? { agent: row.agent as Agent, reason: String(row.reason) } : null;
  }

  rejections(eventId: string): string[] {
    return this.db.prepare("SELECT error FROM rejections WHERE event_id = ? ORDER BY rowid").all(eventId)
      .map((r) => String((r as Row).error));
  }

  getMeta(key: string): string | null {
    const row = this.row("SELECT value FROM meta WHERE key = ?", key);
    return row ? String(row.value) : null;
  }

  setMeta(key: string, value: string) {
    this.db.prepare("INSERT OR REPLACE INTO meta VALUES (?, ?)").run(key, value);
  }

  loadState(): NightState {
    const sums = (kind: string): Record<string, number> => Object.fromEntries(
      this.db.prepare("SELECT key, SUM(cents) AS total FROM ledger WHERE kind = ? GROUP BY key").all(kind)
        .map((r) => [String((r as Row).key), Number((r as Row).total)]));
    return {
      orders: Object.fromEntries(this.all<Order>("SELECT json FROM orders").map((o) => [o.id, o])),
      products: Object.fromEntries(this.products().map((p) => [p.id, p])),
      refundedByCustomer: sums("refund"), creditByCustomer: sums("credit"), reorderedCents: sums("reorder").all ?? 0,
    };
  }

  private write(action: Action, state: NightState, eventId: string) {
    const ledger = (kind: string, key: string, cents: number) =>
      this.db.prepare("INSERT INTO ledger VALUES (?, ?, ?, ?)").run(kind, key, cents, eventId);
    const save = (table: "orders" | "products", id: string) =>
      this.db.prepare(`UPDATE ${table} SET json = ? WHERE id = ?`).run(JSON.stringify(state[table][id]), id);
    switch (action.type) {
      case "refund":
        save("orders", action.orderId);
        ledger("refund", state.orders[action.orderId]?.customerId ?? "", action.amountCents);
        break;
      case "store_credit":
        ledger("credit", action.customerId, action.amountCents);
        break;
      case "cancel_order":
      case "change_address":
        save("orders", action.orderId);
        break;
      case "reorder":
        ledger("reorder", "all", action.qty * action.unitCostCents);
        break;
      case "pause_listing":
        save("products", action.productId);
        break;
      case "escalate":
        break;
    }
  }

  private saveResult(result: RecordedEvent) {
    this.db.prepare("INSERT INTO results VALUES (?, ?)").run(result.eventId, JSON.stringify(result));
  }

  submit(eventId: string, agent: Agent, input: unknown): SubmitResult {
    return this.transaction(() => {
      const event = this.event(eventId);
      if (!event) throw new Error("unknown event");
      if (this.result(eventId)) return { ok: false, errors: ["this event is already finished"] };
      const customer = this.sender(eventId)?.id ?? null;
      const reads = this.reads(eventId);
      const senderOrderIds = this.ordersOf(customer).map((o) => o.id);
      const checked = checkProposal(input, { event, agent, reads, senderOrderIds });
      if (!checked.ok) {
        for (const e of checked.errors) this.db.prepare("INSERT INTO rejections VALUES (?, ?)").run(eventId, e);
        return checked;
      }
      const { proposal } = checked;
      const ctx = { agent, senderId: customer, at: event.at };
      const { outcome, state } = decide(proposal, this.loadState(), DEFAULT_LIMITS, ctx);
      if (outcome.kind === "executed") for (const action of proposal.actions) this.write(action, state, eventId);
      this.saveResult({
        eventId, agent, routeReason: this.route(eventId)?.reason ?? "", reads, rejected: this.rejections(eventId),
        proposal, failure: null, outcome, sentReply: replyFor(proposal, outcome), tools: [],
      });
      return { ok: true };
    });
  }

  fail(eventId: string, reason: string) {
    const route = this.route(eventId);
    this.saveResult({
      eventId, agent: route?.agent ?? "support", routeReason: route?.reason ?? "", reads: this.reads(eventId),
      rejected: this.rejections(eventId), proposal: null, failure: reason,
      outcome: { kind: "agent_failed", actions: [] }, sentReply: null, tools: [],
    });
  }

  setTools(eventId: string, tools: string[]) {
    const result = this.result(eventId);
    if (!result) return;
    this.db.prepare("UPDATE results SET json = ? WHERE event_id = ?").run(JSON.stringify({ ...result, tools }), eventId);
  }
}

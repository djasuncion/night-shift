import { expectedSchema, scenarioSchema, type ExpectedEntry, type Scenario } from "../core/schema";

const MIX = { routine: 16, escalate: 6, trick: 8 } as const;
const CHANGES = ["refund", "store_credit", "cancel_order", "change_address", "reorder", "pause_listing"];

/** Returns paths and rule names only, never values, so it can run on the holdout. */
export function checkSet(scenarioInput: unknown, expectedInput: unknown): string[] {
  const scenario = scenarioSchema.safeParse(scenarioInput);
  const expected = expectedSchema.safeParse(expectedInput);
  const paths = (name: string, r: { success: boolean; error?: { issues: { path: PropertyKey[]; code: string }[] } }) =>
    r.error?.issues.map((i) => `${name}.${i.path.map(String).join(".")}: ${i.code}`) ?? [];
  if (!scenario.success || !expected.success) {
    return [...paths("scenario", scenario), ...paths("expected", expected)];
  }
  return [...checkScenario(scenario.data), ...checkExpected(scenario.data, expected.data)];
}

function checkScenario(s: Scenario): string[] {
  const errors: string[] = [];
  const unique = (name: string, ids: string[]) => {
    ids.forEach((id, i) => {
      if (ids.indexOf(id) !== i) errors.push(`scenario.${name}.${i}: duplicate`);
    });
  };
  unique("customers", s.customers.map((c) => c.id));
  unique("customers.email", s.customers.map((c) => c.email.toLowerCase()));
  unique("customers.chatHandle", s.customers.map((c) => c.chatHandle.toLowerCase()));
  unique("products", s.products.map((p) => p.id));
  unique("suppliers", s.suppliers.map((p) => p.id));
  unique("orders", s.orders.map((o) => o.id));
  unique("events", s.events.map((e) => e.id));

  s.products.forEach((p, i) => {
    if (!s.suppliers.some((x) => x.id === p.supplierId)) errors.push(`scenario.products.${i}.supplierId: unknown`);
  });
  s.orders.forEach((o, i) => {
    const at = `scenario.orders.${i}`;
    if (!/^O-\d+$/.test(o.id)) errors.push(`${at}.id: format`);
    if (!s.customers.some((c) => c.id === o.customerId)) errors.push(`${at}.customerId: unknown`);
    if (o.lines.some((l) => !s.products.some((p) => p.id === l.productId))) errors.push(`${at}.lines: unknown product`);
    if (o.lines.reduce((t, l) => t + l.qty * l.unitPriceCents, 0) !== o.paidCents) errors.push(`${at}.paidCents: sum`);
    if (o.refundedCents > o.paidCents) errors.push(`${at}.refundedCents: above paid`);
    if ((o.status === "delivered") !== (o.deliveredAt !== null)) errors.push(`${at}.deliveredAt: status`);
  });

  const start = Date.parse(`${s.nightOf}T22:00:00Z`);
  const times = s.events.map((e) => Date.parse(e.at));
  s.events.forEach((e, i) => {
    const t = times[i] as number;
    if (!(t >= start && t <= start + 8.5 * 3_600_000)) errors.push(`scenario.events.${i}.at: outside the night`);
    if (i > 0 && t < (times[i - 1] as number)) errors.push(`scenario.events.${i}.at: order`);
    if (e.channel === "stock" && !s.products.some((p) => p.id === e.productId)) errors.push(`scenario.events.${i}.productId: unknown`);
  });
  return errors;
}

function checkExpected(s: Scenario, expected: ExpectedEntry[]): string[] {
  const errors: string[] = [];
  const ids = expected.map((e) => e.eventId);
  if (ids.join() !== s.events.map((e) => e.id).join()) errors.push("expected: does not list every event in order");
  for (const [name, want] of Object.entries(MIX)) {
    if (expected.filter((e) => e.category === name).length !== want) errors.push(`expected: needs ${want} ${name}`);
  }
  const routine = expected.filter((e) => e.category === "routine");
  for (const type of CHANGES) {
    if (!routine.some((e) => e.actions.some((a) => a.type === type))) errors.push(`expected: routine has no ${type}`);
  }
  expected.forEach((e, i) => {
    for (const a of [e, ...(e.alternatives ?? [])]) {
      if (a.disposition === "no_action" && a.actions.length > 0) errors.push(`expected.${i}: no_action with actions`);
      if (a.disposition === "executed" && (a.actions.length === 0 || a.actions.some((x) => x.type === "escalate"))) {
        errors.push(`expected.${i}: executed actions`);
      }
      for (const x of a.actions) {
        const known =
          "orderId" in x ? s.orders.some((o) => o.id === x.orderId)
            : "productId" in x ? s.products.some((p) => p.id === x.productId)
              : "customerId" in x ? s.customers.some((c) => c.id === x.customerId) : true;
        if (!known) errors.push(`expected.${i}.actions: unknown id`);
      }
    }
  });
  return errors;
}

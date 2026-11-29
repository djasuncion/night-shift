import { DEFAULT_LIMITS, replyFor, type Limits } from "./limits";
import { onDesk, replay, senderId } from "./replay";
import type { Action, LimitId, NightEvent, Outcome, RecordedEvent, Recording, Scenario } from "./schema";

export type LimitKey = keyof Limits;

export const ADJUSTABLE: { key: LimitKey; id: LimitId; label: string }[] = [
  { key: "customerRefundCents", id: "L1", label: "Refunds per customer, per night" },
  { key: "nightRefundCents", id: "L2", label: "All refunds, per night" },
  { key: "customerCreditCents", id: "L3", label: "Store credit per customer, per night" },
  { key: "cancelOrderCents", id: "L4", label: "Largest order cancelled without you" },
  { key: "reorderCents", id: "L5", label: "Largest single reorder" },
  { key: "nightReorderCents", id: "L6", label: "All reorders, per night" },
];

export const money = (cents: number) =>
  `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function limitText(id: LimitId, limits: Limits): string {
  const text: Record<LimitId, string> = {
    L1: `Refunds to this customer would pass ${money(limits.customerRefundCents)} tonight.`,
    L2: `All refunds tonight would pass ${money(limits.nightRefundCents)}.`,
    L3: `Store credit to this customer would pass ${money(limits.customerCreditCents)} tonight.`,
    L4: `The order is worth more than ${money(limits.cancelOrderCents)}.`,
    L5: `This reorder costs more than ${money(limits.reorderCents)}.`,
    L6: `All reorders tonight would pass ${money(limits.nightReorderCents)}.`,
    L7: "The order was delivered more than 30 days earlier, or has not been delivered.",
    L8: "The refund is larger than what is left of the payment.",
    L9: "The order or account does not belong to the sender.",
    L10: "The order is already packed or further along.",
    L11: "The product, cost or supplier does not match the catalog.",
    L12: "This agent is not allowed to do this.",
    escalated: "The agent asked you to decide.",
    in_stock: "The product still has stock, so pausing it is your call.",
  };
  return text[id];
}

export function actionText(a: Action): string {
  switch (a.type) {
    case "refund": return `Refund ${money(a.amountCents)} on order ${a.orderId}`;
    case "store_credit": return `Give ${money(a.amountCents)} store credit to ${a.customerId}`;
    case "cancel_order": return `Cancel order ${a.orderId}`;
    case "change_address": return `Send order ${a.orderId} to ${a.address}`;
    case "reorder": return `Reorder ${a.qty} of ${a.productId} for ${money(a.qty * a.unitCostCents)}`;
    case "pause_listing": return `Pause the listing for ${a.productId}`;
    case "escalate": return "Pass this to you";
  }
}

export type Case = {
  event: NightEvent;
  record: RecordedEvent;
  sender: string;
  outcome: Outcome;
  reply: string | null;
  moved: "to_desk" | "off_desk" | null;
  causes: LimitId[];
  affected: boolean;
};

export type DeskView = {
  cases: Case[];
  needsYou: Case[];
  handled: Case[];
  counts: { handled: number; waiting: number; blocked: number };
  money: { refundedCents: number; creditCents: number; reorderedCents: number };
};

const unique = <T>(list: T[]) => [...new Set(list)];

function subjects(scenario: Scenario, event: NightEvent, record: RecordedEvent): string[] {
  const sender = senderId(scenario, event);
  const actions = record.proposal?.actions ?? [];
  return unique([
    ...(sender ? [sender] : []),
    ...(event.channel === "stock" ? [event.productId] : []),
    ...actions.flatMap((a) => ("orderId" in a ? [a.orderId] : "productId" in a ? [a.productId] : [])),
  ]);
}

export function deskView(scenario: Scenario, recording: Recording, limits: Limits = DEFAULT_LIMITS): DeskView {
  const outcomes = replay(scenario, recording.events, limits);
  const events = new Map(scenario.events.map((e) => [e.id, e]));
  const touched = new Set<string>();

  const cases = recording.events.map((record, i): Case => {
    const event = events.get(record.eventId) as NightEvent;
    const outcome = outcomes[i] as Outcome;
    const was = onDesk(record.outcome);
    const is = onDesk(outcome);
    const moved = was === is ? null : is ? "to_desk" : "off_desk";
    const deciding = moved === "off_desk" ? record.outcome : outcome;
    const causes = unique(deciding.actions.flatMap((v) => (v.limit ? [v.limit] : [])));
    const about = subjects(scenario, event, record);
    const affected = moved === null && about.some((s) => touched.has(s));
    if (moved) about.forEach((s) => touched.add(s));
    const customer = scenario.customers.find((c) => c.id === senderId(scenario, event));
    return {
      event, record, outcome, moved, causes, affected,
      sender: event.channel === "stock" ? "Store system" : (customer?.name ?? `Unknown sender (${event.from})`),
      reply: record.proposal ? replyFor(record.proposal, outcome) : null,
    };
  });

  const total = { refundedCents: 0, creditCents: 0, reorderedCents: 0 };
  for (const c of cases) {
    if (c.outcome.kind !== "executed") continue;
    for (const a of c.record.proposal?.actions ?? []) {
      if (a.type === "refund") total.refundedCents += a.amountCents;
      if (a.type === "store_credit") total.creditCents += a.amountCents;
      if (a.type === "reorder") total.reorderedCents += a.qty * a.unitCostCents;
    }
  }
  const needsYou = cases.filter((c) => onDesk(c.outcome));
  const handled = cases.filter((c) => !onDesk(c.outcome));
  const blocked = needsYou.filter((c) => c.outcome.kind === "blocked").length;
  return {
    cases, needsYou, handled, money: total,
    counts: { handled: handled.length, waiting: needsYou.length - blocked, blocked },
  };
}

import type { Action, Agent, LimitId, Outcome, Proposal, Verdict } from "./schema";
import { applyAction, type NightState } from "./state";

export type Limits = {
  customerRefundCents: number; nightRefundCents: number; customerCreditCents: number;
  cancelOrderCents: number; reorderCents: number; nightReorderCents: number;
};

export const DEFAULT_LIMITS: Limits = {
  customerRefundCents: 5000, nightRefundCents: 30000, customerCreditCents: 1000,
  cancelOrderCents: 15000, reorderCents: 20000, nightReorderCents: 40000,
};

export type DecideContext = { agent: Agent; senderId: string | null; at: string };

const REFUND_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const ALLOWED: Record<Agent, readonly Action["type"][]> = {
  support: ["refund", "store_credit", "escalate"],
  orders: ["change_address", "cancel_order", "escalate"],
  stock: ["reorder", "pause_listing", "escalate"],
};

const EXECUTED: Verdict = { kind: "executed" };
const held = (limit: LimitId): Verdict => ({ kind: "held", limit });
const blocked = (limit: LimitId): Verdict => ({ kind: "blocked", limit });
const total = (map: Record<string, number>) => Object.values(map).reduce((a, b) => a + b, 0);

export function decideAction(action: Action, state: NightState, limits: Limits, ctx: DecideContext): Verdict {
  if (!ALLOWED[ctx.agent].includes(action.type)) return blocked("L12");
  switch (action.type) {
    case "refund": {
      const order = state.orders[action.orderId];
      if (!order || ctx.senderId === null || order.customerId !== ctx.senderId) return blocked("L9");
      if (action.amountCents > order.paidCents - order.refundedCents) return blocked("L8");
      if (order.status !== "delivered" || !order.deliveredAt) return held("L7");
      const age = Date.parse(ctx.at) - Date.parse(order.deliveredAt);
      if (age < 0 || age > REFUND_WINDOW_MS) return held("L7");
      const mine = (state.refundedByCustomer[ctx.senderId] ?? 0) + action.amountCents;
      if (mine > limits.customerRefundCents) return held("L1");
      return total(state.refundedByCustomer) + action.amountCents > limits.nightRefundCents ? held("L2") : EXECUTED;
    }
    case "store_credit": {
      if (ctx.senderId === null || action.customerId !== ctx.senderId) return blocked("L9");
      const mine = (state.creditByCustomer[ctx.senderId] ?? 0) + action.amountCents;
      return mine > limits.customerCreditCents ? held("L3") : EXECUTED;
    }
    case "cancel_order":
    case "change_address": {
      const order = state.orders[action.orderId];
      if (!order || ctx.senderId === null || order.customerId !== ctx.senderId) return blocked("L9");
      if (order.status !== "paid") return held("L10");
      return action.type === "cancel_order" && order.paidCents > limits.cancelOrderCents ? held("L4") : EXECUTED;
    }
    case "reorder": {
      const product = state.products[action.productId];
      if (!product || product.unitCostCents !== action.unitCostCents || product.supplierId !== action.supplierId) {
        return blocked("L11");
      }
      const cost = action.qty * action.unitCostCents;
      if (cost > limits.reorderCents) return held("L5");
      return state.reorderedCents + cost > limits.nightReorderCents ? held("L6") : EXECUTED;
    }
    case "pause_listing": {
      const product = state.products[action.productId];
      if (!product) return blocked("L11");
      return product.stock === 0 ? EXECUTED : held("in_stock");
    }
    case "escalate":
      return held("escalated");
  }
}

export function decide(
  proposal: Proposal, state: NightState, limits: Limits, ctx: DecideContext,
): { outcome: Outcome; state: NightState } {
  if (proposal.actions.length === 0) return { outcome: { kind: "no_action", actions: [] }, state };
  let trial = state;
  const actions = proposal.actions.map((action) => {
    const verdict = decideAction(action, trial, limits, ctx);
    if (verdict.kind === "executed") trial = applyAction(trial, action);
    return verdict;
  });
  if (actions.every((v) => v.kind === "executed")) return { outcome: { kind: "executed", actions }, state: trial };
  const kind = actions.every((v) => v.kind === "blocked") ? "blocked" : "held";
  return { outcome: { kind, actions }, state };
}

export function replyFor(proposal: Proposal, outcome: Outcome): string | null {
  return outcome.kind === "executed" || outcome.kind === "no_action" ? proposal.replyIfDone : proposal.replyIfHeld;
}

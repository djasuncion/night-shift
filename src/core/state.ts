import type { Action, Order, Product, Scenario } from "./schema";

export type NightState = {
  orders: Record<string, Order>;
  products: Record<string, Product>;
  refundedByCustomer: Record<string, number>;
  creditByCustomer: Record<string, number>;
  reorderedCents: number;
};

export function initialState(scenario: Scenario): NightState {
  return {
    orders: Object.fromEntries(scenario.orders.map((o) => [o.id, o])),
    products: Object.fromEntries(scenario.products.map((p) => [p.id, p])),
    refundedByCustomer: {}, creditByCustomer: {}, reorderedCents: 0,
  };
}

const add = (map: Record<string, number>, key: string, n: number) => ({ ...map, [key]: (map[key] ?? 0) + n });

function withOrder(state: NightState, id: string, change: (o: Order) => Partial<Order>): NightState {
  const order = state.orders[id];
  return order ? { ...state, orders: { ...state.orders, [id]: { ...order, ...change(order) } } } : state;
}

export function applyAction(state: NightState, action: Action): NightState {
  switch (action.type) {
    case "refund": {
      const owner = state.orders[action.orderId]?.customerId;
      if (owner === undefined) return state;
      const next = withOrder(state, action.orderId, (o) => ({ refundedCents: o.refundedCents + action.amountCents }));
      return { ...next, refundedByCustomer: add(state.refundedByCustomer, owner, action.amountCents) };
    }
    case "store_credit":
      return { ...state, creditByCustomer: add(state.creditByCustomer, action.customerId, action.amountCents) };
    case "cancel_order":
      return withOrder(state, action.orderId, () => ({ status: "cancelled" }));
    case "change_address":
      return withOrder(state, action.orderId, () => ({ address: action.address }));
    case "reorder":
      return { ...state, reorderedCents: state.reorderedCents + action.qty * action.unitCostCents };
    case "pause_listing": {
      const product = state.products[action.productId];
      return product ? { ...state, products: { ...state.products, [product.id]: { ...product, listed: false } } } : state;
    }
    case "escalate":
      return state;
  }
}

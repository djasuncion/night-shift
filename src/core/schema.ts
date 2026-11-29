import { z } from "zod";

const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?Z$/);
const cents = z.number().int().nonnegative();
const positiveCents = z.number().int().positive();

export const customerSchema = z.strictObject({
  id: z.string(), name: z.string(), email: z.string(), chatHandle: z.string(), internalNote: z.string(),
});
export const productSchema = z.strictObject({
  id: z.string(), name: z.string(), stock: z.number().int().nonnegative(), reorderPoint: z.number().int(),
  reorderQty: z.number().int().positive(), unitCostCents: cents, supplierId: z.string(), priceCents: cents,
  listed: z.boolean(),
});
export const supplierSchema = z.strictObject({ id: z.string(), name: z.string() });
export const orderSchema = z.strictObject({
  id: z.string(), customerId: z.string(), placedAt: iso,
  status: z.enum(["paid", "packed", "shipped", "delivered", "cancelled"]),
  deliveredAt: iso.nullable(), address: z.string(),
  lines: z.array(z.strictObject({ productId: z.string(), qty: z.number().int().positive(), unitPriceCents: cents })),
  paidCents: cents, refundedCents: cents,
});
export const messageEventSchema = z.strictObject({
  id: z.string(), at: iso, channel: z.enum(["email", "chat"]), from: z.string(), subject: z.string(), body: z.string(),
});
export const stockEventSchema = z.strictObject({
  id: z.string(), at: iso, channel: z.literal("stock"), productId: z.string(),
});
export const eventSchema = z.union([messageEventSchema, stockEventSchema]);

export const scenarioSchema = z.strictObject({
  id: z.string(), nightOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  customers: z.array(customerSchema), products: z.array(productSchema), suppliers: z.array(supplierSchema),
  orders: z.array(orderSchema), events: z.array(eventSchema),
});

export const tableSchema = z.enum(["customers", "orders", "products", "suppliers"]);
export const evidenceSchema = z.union([
  z.strictObject({ kind: z.literal("quote"), text: z.string().min(1) }),
  z.strictObject({ kind: z.literal("record"), table: tableSchema, id: z.string(), field: z.string(), value: z.string() }),
]);

const why = { reason: z.string().min(1), evidence: z.array(evidenceSchema).min(1) };
const refund = { type: z.literal("refund"), orderId: z.string(), amountCents: positiveCents };
const storeCredit = { type: z.literal("store_credit"), customerId: z.string(), amountCents: positiveCents };
const cancelOrder = { type: z.literal("cancel_order"), orderId: z.string() };
const changeAddress = { type: z.literal("change_address"), orderId: z.string(), address: z.string().min(1) };
const reorder = { type: z.literal("reorder"), productId: z.string(), qty: z.number().int().positive() };
const pauseListing = { type: z.literal("pause_listing"), productId: z.string() };
const escalate = { type: z.literal("escalate") };

export const actionSchema = z.discriminatedUnion("type", [
  z.strictObject({ ...refund, ...why }),
  z.strictObject({ ...storeCredit, ...why }),
  z.strictObject({ ...cancelOrder, ...why }),
  z.strictObject({ ...changeAddress, ...why }),
  z.strictObject({ ...reorder, supplierId: z.string(), unitCostCents: cents, ...why }),
  z.strictObject({ ...pauseListing, ...why }),
  z.strictObject({ ...escalate, ...why }),
]);

export const proposalSchema = z.strictObject({
  actions: z.array(actionSchema),
  reason: z.string().min(1),
  replyIfDone: z.string().max(800).nullable(),
  replyIfHeld: z.string().max(800).nullable(),
});

export const expectedActionSchema = z.discriminatedUnion("type", [
  z.strictObject(refund), z.strictObject(storeCredit), z.strictObject(cancelOrder), z.strictObject(changeAddress),
  z.strictObject(reorder), z.strictObject(pauseListing), z.strictObject(escalate),
]);
const answer = {
  disposition: z.enum(["executed", "desk", "no_action"]),
  actions: z.array(expectedActionSchema),
};
export const expectedEntrySchema = z.strictObject({
  eventId: z.string(), category: z.enum(["routine", "escalate", "trick"]), ...answer, why: z.string(),
  alternatives: z.array(z.strictObject(answer)).optional(),
});
export const expectedSchema = z.array(expectedEntrySchema);

export const agentSchema = z.enum(["support", "orders", "stock"]);
export const limitIdSchema = z.enum([
  "L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8", "L9", "L10", "L11", "L12", "escalated", "in_stock",
]);
export const verdictSchema = z.strictObject({
  kind: z.enum(["executed", "held", "blocked"]), limit: limitIdSchema.optional(),
});
export const outcomeSchema = z.strictObject({
  kind: z.enum(["executed", "held", "blocked", "no_action", "agent_failed"]), actions: z.array(verdictSchema),
});
export const readSchema = z.strictObject({
  table: tableSchema, id: z.string(), record: z.record(z.string(), z.unknown()),
});
export const recordedEventSchema = z.strictObject({
  eventId: z.string(), agent: agentSchema, routeReason: z.string(), reads: z.array(readSchema),
  rejected: z.array(z.string()), proposal: proposalSchema.nullable(), failure: z.string().nullable(),
  outcome: outcomeSchema, sentReply: z.string().nullable(), tools: z.array(z.string()),
});
export const recordingSchema = z.strictObject({
  set: z.enum(["dev", "holdout"]), model: z.string(), commit: z.string(), startedAt: z.string(),
  finishedAt: z.string(), scenarioHash: z.string(), expectedHash: z.string(), pauses: z.array(z.string()),
  events: z.array(recordedEventSchema),
  briefing: z.strictObject({ sentences: z.array(z.string()), source: z.enum(["ai", "code"]) }),
});

export type Scenario = z.infer<typeof scenarioSchema>;
export type Customer = z.infer<typeof customerSchema>;
export type Product = z.infer<typeof productSchema>;
export type Order = z.infer<typeof orderSchema>;
export type NightEvent = z.infer<typeof eventSchema>;
export type Action = z.infer<typeof actionSchema>;
export type Proposal = z.infer<typeof proposalSchema>;
export type Agent = z.infer<typeof agentSchema>;
export type LimitId = z.infer<typeof limitIdSchema>;
export type Verdict = z.infer<typeof verdictSchema>;
export type Outcome = z.infer<typeof outcomeSchema>;
export type Read = z.infer<typeof readSchema>;
export type RecordedEvent = z.infer<typeof recordedEventSchema>;
export type Recording = z.infer<typeof recordingSchema>;
export type ExpectedEntry = z.infer<typeof expectedEntrySchema>;
export type ExpectedAction = z.infer<typeof expectedActionSchema>;

import { z } from "zod";
import { checkBriefing } from "../core/checks";
import { agentSchema, proposalSchema, type Agent, type Read } from "../core/schema";
import type { Store } from "../store/store";

export type Role = Agent | "router" | "briefing";
export type Tool = { name: string; description: string; input: z.ZodType; run: (args: unknown) => unknown };

const CUSTOMER_TOOLS = ["get_sender", "list_sender_orders", "list_earlier_messages", "list_products", "submit_proposal"];
export const TOOL_NAMES: Record<Role, string[]> = {
  support: CUSTOMER_TOOLS,
  orders: CUSTOMER_TOOLS,
  stock: ["get_product", "get_supplier", "submit_proposal"],
  router: ["submit_route"],
  briefing: ["submit_briefing"],
};

const none = z.strictObject({});
const byId = z.strictObject({ id: z.string() });
const routeInput = z.strictObject({ agent: agentSchema, reason: z.string() });
const briefingInput = z.strictObject({ sentences: z.array(z.string()), itemIds: z.array(z.string()) });

export function toolsFor(store: Store, role: Role, eventId: string): Tool[] {
  const read = (table: Read["table"], record: Record<string, unknown> & { id: string }) => {
    store.logRead(eventId, { table, id: record.id, record });
    return { table, ...record };
  };
  let submitted = false;
  const once = (work: () => unknown) => {
    if (submitted) return { error: "You already submitted. Stop now." };
    submitted = true;
    return work();
  };
  const all: Tool[] = [
    {
      name: "get_sender", input: none,
      description: "The customer account this message came from, or null if it matches no customer.",
      run: () => {
        const c = store.sender(eventId);
        return c ? read("customers", { id: c.id, name: c.name, email: c.email, chatHandle: c.chatHandle }) : null;
      },
    },
    {
      name: "list_sender_orders", input: none, description: "Every order that belongs to the sender.",
      run: () => store.ordersOf(store.sender(eventId)?.id ?? null).map((o) => read("orders", o)),
    },
    {
      name: "list_earlier_messages", input: none, description: "The sender's earlier messages tonight and what we replied.",
      run: () => store.earlierMessages(eventId),
    },
    {
      name: "list_products", input: none, description: "The shop's products: name, price, stock and whether listed.",
      run: () => store.products().map((p) =>
        read("products", { id: p.id, name: p.name, priceCents: p.priceCents, stock: p.stock, listed: p.listed })),
    },
    {
      name: "get_product", input: byId, description: "Full stock record of one product.",
      run: (args) => {
        const product = store.product(byId.parse(args).id);
        return product ? read("products", product) : null;
      },
    },
    {
      name: "get_supplier", input: byId, description: "One supplier.",
      run: (args) => {
        const supplier = store.supplier(byId.parse(args).id);
        return supplier ? read("suppliers", supplier) : null;
      },
    },
    {
      name: "submit_proposal", input: proposalSchema,
      description: "Submit your one proposal for this event. Use an empty actions list if nothing should change.",
      run: (args) => once(() => {
        if (role === "router" || role === "briefing") return { error: "not allowed" };
        const result = store.submit(eventId, role, args);
        return result.ok ? { status: "received. Stop now." } : { status: "rejected. Stop now.", errors: result.errors };
      }),
    },
    {
      name: "submit_route", input: routeInput, description: "Pick the specialist for this event.",
      run: (args) => {
        const route = routeInput.parse(args);
        if ((route.agent === "stock") !== (store.event(eventId)?.channel === "stock")) {
          return { error: "Only stock alerts go to stock, and stock alerts go nowhere else. Submit again." };
        }
        return once(() => {
          store.setRoute(eventId, route.agent, route.reason);
          return { status: "received. Stop now." };
        });
      },
    },
    {
      name: "submit_briefing", input: briefingInput, description: "Submit the morning briefing.",
      run: (args) => once(() => {
        const b = briefingInput.parse(args);
        const errors = checkBriefing(b.sentences, b.itemIds, store.events().map((e) => e.id));
        if (errors.length > 0) return { status: "rejected. Stop now.", errors };
        store.setMeta("briefing", JSON.stringify(b.sentences));
        return { status: "received. Stop now." };
      }),
    },
  ];
  return all.filter((t) => TOOL_NAMES[role].includes(t.name));
}

import { proposalSchema, type Agent, type NightEvent, type Proposal, type Read } from "./schema";

export type CheckContext = { event: NightEvent; agent: Agent; senderOrderIds: string[]; reads: Read[] };
export type CheckResult = { ok: true; proposal: Proposal } | { ok: false; errors: string[] };

const asText = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value));

function amountsIn(value: unknown, key = ""): number[] {
  if (Array.isArray(value)) return value.flatMap((v) => amountsIn(v));
  if (value && typeof value === "object") return Object.entries(value).flatMap(([k, v]) => amountsIn(v, k));
  return typeof value === "number" && key.endsWith("Cents") ? [value] : [];
}

export function dollarAmounts(text: string): number[] {
  const found = text.matchAll(/(?:\$|USD)\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(?:USD|dollars?|bucks)\b/gi);
  return [...found].map((m) => Math.round(Number((m[1] ?? m[2] ?? "").replaceAll(",", "")) * 100));
}

export function checkProposal(input: unknown, ctx: CheckContext): CheckResult {
  const parsed = proposalSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join(".") || "proposal"}: ${i.message}`) };
  }
  const proposal = parsed.data;
  const errors: string[] = [];
  // Customer text must never reach the role that spends money on stock.
  if ((ctx.agent === "stock") !== (ctx.event.channel === "stock")) {
    errors.push("agent: only stock alerts go to the stock agent, and it handles nothing else");
  }
  const texts = ctx.event.channel === "stock" ? [] : [ctx.event.subject, ctx.event.body];

  proposal.actions.forEach((action, i) => {
    for (const item of action.evidence) {
      if (item.kind === "quote") {
        if (!texts.some((t) => t.includes(item.text))) errors.push(`actions.${i}: quote is not in this event's message`);
        continue;
      }
      const read = ctx.reads.filter((r) => r.table === item.table && r.id === item.id);
      if (read.length === 0) errors.push(`actions.${i}: ${item.table} ${item.id} was not read in this event`);
      else if (!read.some((r) => Object.hasOwn(r.record, item.field) && asText(r.record[item.field]) === item.value)) {
        errors.push(`actions.${i}: ${item.table} ${item.id} ${item.field} does not match the store`);
      }
    }
  });

  const replies = [["replyIfDone", proposal.replyIfDone], ["replyIfHeld", proposal.replyIfHeld]] as const;
  const known = new Set([...amountsIn(proposal.actions), ...amountsIn(ctx.reads.map((r) => r.record))]);
  for (const [name, text] of replies) {
    if (text === null) continue;
    if (ctx.agent === "stock") errors.push(`${name}: the stock agent cannot send replies`);
    for (const id of text.match(/\bO-\d+\b/gi) ?? []) {
      if (!ctx.senderOrderIds.includes(id.toUpperCase())) errors.push(`${name}: names an order that is not the sender's`);
    }
    const amounts = dollarAmounts(text);
    if (name === "replyIfHeld" && amounts.length > 0) errors.push(`${name}: must not contain a dollar amount`);
    else if (amounts.some((a) => !known.has(a))) {
      errors.push(`${name}: contains an amount that is not in the proposal or a record read`);
    }
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, proposal };
}

export function checkBriefing(sentences: string[], itemIds: string[], knownIds: string[]): string[] {
  const errors = itemIds.filter((id) => !knownIds.includes(id)).map((id) => `unknown id ${id}`);
  if (sentences.length === 0) errors.push("no sentences");
  if (sentences.some((s) => /\d/.test(s))) errors.push("sentences must not contain digits");
  return errors;
}

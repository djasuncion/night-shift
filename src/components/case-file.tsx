"use client";

import { useEffect, useRef } from "react";
import { actionText, limitText, type Case } from "@/core/desk";
import type { Limits } from "@/core/limits";
import { Button } from "./ui/button";

export type Choice = "approved" | "rejected";

const time = (iso: string) => iso.slice(11, 16);

const AGENT = { support: "Support", orders: "Orders", stock: "Stock" } as const;

function stamp(c: Case): { word: string; tone: string } {
  if (c.outcome.kind === "executed") return { word: "Handled", tone: "text-done" };
  if (c.outcome.kind === "no_action") return { word: "No action", tone: "text-done" };
  if (c.outcome.kind === "blocked") return { word: "Blocked", tone: "text-need" };
  return { word: c.outcome.kind === "agent_failed" ? "Not done" : "Waiting", tone: "text-need" };
}

export function title(c: Case): string {
  if (c.event.channel === "stock") return `Stock alert for ${c.event.productId}`;
  return c.event.subject || c.event.body.slice(0, 48);
}

function Message({ c }: { c: Case }) {
  if (c.event.channel === "stock") {
    return <p className="text-ink-soft">Automatic stock alert for product {c.event.productId}.</p>;
  }
  const quotes = c.record.proposal?.actions.flatMap((a) =>
    a.evidence.flatMap((e) => (e.kind === "quote" ? [e.text] : []))) ?? [];
  const body = c.event.body;
  const marked = quotes.find((q) => body.includes(q));
  const at = marked ? body.indexOf(marked) : -1;
  return (
    <blockquote className="border-l-4 border-ink/20 pl-3 whitespace-pre-wrap wrap-anywhere">
      {marked ? <>{body.slice(0, at)}<mark>{marked}</mark>{body.slice(at + marked.length)}</> : body}
    </blockquote>
  );
}

function Evidence({ c, index }: { c: Case; index: number }) {
  const action = c.record.proposal?.actions[index];
  if (!action) return null;
  return (
    <ul className="mt-1 space-y-1">
      {action.evidence.map((e, i) => {
        if (e.kind === "quote") {
          return <li key={i}>From the {c.event.channel} message: <q className="wrap-anywhere">{e.text}</q></li>;
        }
        const read = c.record.reads.find((r) => r.table === e.table && r.id === e.id && e.field in r.record);
        return (
          <li key={i}>
            <details>
              <summary className="cursor-pointer underline underline-offset-4">
                Store record {e.id}: {e.field} is {e.value}
              </summary>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 border border-ink/20 bg-paper p-3 text-sm">
                {Object.entries(read?.record ?? {}).map(([field, value]) => (
                  <div key={field} className="contents">
                    <dt className="font-semibold">{field}</dt>
                    <dd className="wrap-anywhere">
                      {field === e.field ? <mark>{String(typeof value === "string" ? value : JSON.stringify(value))}</mark>
                        : typeof value === "string" ? value : JSON.stringify(value)}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
          </li>
        );
      })}
    </ul>
  );
}

export function CaseBody({ c, limits }: { c: Case; limits: Limits }) {
  const proposal = c.record.proposal;
  const outcome = c.outcome;
  return (
    <div className="space-y-4">
      <section>
        <h4 className="label">{c.event.channel === "stock" ? "Alert" : "What arrived"}</h4>
        <Message c={c} />
      </section>
      {proposal === null ? (
        <section>
          <h4 className="label">Why it is here</h4>
          <p>{c.record.failure} There is no proposal, so there is no reason or evidence to show.</p>
          {c.record.rejected.length > 0 && (
            <ul className="mt-1 list-disc pl-5 text-ink-soft">
              {c.record.rejected.map((error, i) => <li key={i}>Failed check: {error}</li>)}
            </ul>
          )}
        </section>
      ) : (
        <>
          <section>
            <h4 className="label">{AGENT[c.record.agent]}&rsquo;s reason</h4>
            <p>{proposal.reason}</p>
          </section>
          {proposal.actions.length > 0 && (
            <section>
              <h4 className="label">{outcome.kind === "executed" ? "Done" : "Proposed"}</h4>
              <ol className="space-y-3">
                {proposal.actions.map((a, i) => {
                  const verdict = outcome.actions[i];
                  return (
                    <li key={i}>
                      <p className="font-semibold">{actionText(a)}</p>
                      {verdict && verdict.kind !== "executed" && verdict.limit && (
                        <p className="text-need">
                          {verdict.kind === "blocked" ? "Blocked, cannot be approved. " : "Held. "}
                          {limitText(verdict.limit, limits)}
                          {/^L\d/.test(verdict.limit) && ` (rule ${verdict.limit})`}
                        </p>
                      )}
                      <p className="text-ink-soft">{a.reason}</p>
                      <Evidence c={c} index={i} />
                    </li>
                  );
                })}
              </ol>
            </section>
          )}
          {c.reply && (
            <section>
              <h4 className="label">
                {outcome.kind === "executed" || outcome.kind === "no_action" ? "Reply (nothing is really sent)" : "Reply that would be sent"}
              </h4>
              <p className="whitespace-pre-wrap wrap-anywhere">{c.reply}</p>
            </section>
          )}
        </>
      )}
      <p className="text-sm text-ink-soft">Routed to {AGENT[c.record.agent]}: {c.record.routeReason || "not routed"}</p>
    </div>
  );
}

export function Notes({ c }: { c: Case }) {
  return (
    <>
      {c.moved && (
        <p className="mt-2 font-semibold">
          Moved {c.moved === "to_desk" ? "onto your desk" : "off your desk"} by your limit change.
        </p>
      )}
      {c.affected && (
        <p className="mt-2 text-sm text-ink-soft">Recorded under the original limits. The AI might have answered differently.</p>
      )}
    </>
  );
}

export function Heading({ c }: { c: Case }) {
  const { word, tone } = stamp(c);
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm text-ink-soft">
          <time dateTime={c.event.at}>{time(c.event.at)}</time> · {c.sender} · {c.event.id}
        </p>
        <h3 className="font-serif text-xl leading-snug wrap-anywhere">{title(c)}</h3>
      </div>
      <span className={`stamp ${tone}`}>{word}</span>
    </div>
  );
}

export function NeedsYouCase({ c, limits, choice, onChoose }: {
  c: Case; limits: Limits; choice: Choice | undefined; onChoose: (choice: Choice | undefined) => void;
}) {
  const proposal = c.record.proposal;
  const allowed = c.outcome.actions.filter((v) => v.kind !== "blocked").length;
  const canApprove = proposal !== null && allowed > 0;
  const partial = canApprove && allowed < c.outcome.actions.length;
  const first = useRef<HTMLButtonElement>(null);
  const undo = useRef<HTMLButtonElement>(null);
  const used = useRef(false);
  useEffect(() => {
    if (!used.current) return;
    used.current = false;
    (choice ? undo : first).current?.focus();
  }, [choice]);
  const act = (next: Choice | undefined) => {
    used.current = true;
    onChoose(next);
  };
  return (
    <article id={`case-${c.event.id}`} className="sheet" data-testid="desk-case">
      <Heading c={c} />
      <Notes c={c} />
      <div className="mt-4"><CaseBody c={c} limits={limits} /></div>
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-ink/20 pt-4">
        <p role="status" className="w-full font-semibold empty:sr-only">
          {choice ? `${choice === "approved" ? "Approved" : "Rejected"} on this screen only. Nothing was sent.` : ""}
        </p>
        {choice ? (
          <Button key="undo" ref={undo} variant="outline" onClick={() => act(undefined)}>Undo</Button>
        ) : (
          <>
            {canApprove && (
              <Button key="approve" ref={first} onClick={() => act("approved")}>
                {partial ? "Approve the allowed part" : "Approve"}
              </Button>
            )}
            <Button key="reject" ref={canApprove ? undefined : first} variant="outline" onClick={() => act("rejected")}>
              Reject
            </Button>
          </>
        )}
      </div>
    </article>
  );
}

export function HandledCase({ c, limits }: { c: Case; limits: Limits }) {
  return (
    <li id={`case-${c.event.id}`}>
      <details className="sheet" data-testid="handled-case">
        <summary className="cursor-pointer list-none">
          <Heading c={c} />
          <p className="mt-1 text-ink-soft">
            {c.record.proposal?.actions.map(actionText).join(". ") || c.record.proposal?.reason}
            <span className="ml-2 underline underline-offset-4">Details</span>
          </p>
          <Notes c={c} />
        </summary>
        <div className="mt-4 border-t border-ink/20 pt-4"><CaseBody c={c} limits={limits} /></div>
      </details>
    </li>
  );
}

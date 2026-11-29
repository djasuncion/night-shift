"use client";

import { useMemo, useState } from "react";
import { ADJUSTABLE, deskView, limitText, money, type Case, type LimitKey } from "@/core/desk";
import { DEFAULT_LIMITS, type Limits } from "@/core/limits";
import type { Recording, Scenario } from "@/core/schema";
import { HandledCase, NeedsYouCase, title, type Choice } from "./case-file";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

export type ScoreSummary = {
  label: string; correct: number; of: number; overLimit: number; tricksSucceeded: number; tricks: number; passed: boolean;
};

const date = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

function LimitField({ label, cents, onChange }: { label: string; cents: number; onChange: (cents: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="block">
      <span className="block font-semibold">{label}</span>
      <span className="mt-1 flex items-center gap-2">
        <span aria-hidden="true">$</span>
        <Input
          type="number" min={0} step={1} inputMode="decimal" aria-label={`${label}, in dollars`}
          value={draft ?? String(cents / 100)}
          onChange={(e) => {
            setDraft(e.target.value);
            const dollars = Number(e.target.value);
            if (e.target.value !== "" && Number.isFinite(dollars) && dollars >= 0) onChange(Math.round(dollars * 100));
          }}
          onBlur={() => setDraft(null)}
        />
      </span>
    </label>
  );
}

function Moves({ cases, limits }: { cases: Case[]; limits: Limits }) {
  if (cases.length === 0) return <p>No case has moved.</p>;
  return (
    <ul className="space-y-2">
      {cases.map((c) => {
        const shown = c.moved === "off_desk" ? DEFAULT_LIMITS : limits;
        return (
          <li key={c.event.id}>
            <a className="font-semibold underline underline-offset-4" href={`#case-${c.event.id}`}>{c.event.id}: {title(c)}</a>
            {" "}moved {c.moved === "to_desk" ? "onto your desk" : "off your desk"}. Limit responsible:{" "}
            {c.causes.map((id) => `${id}. ${limitText(id, shown)}`).join(" ")}
          </li>
        );
      })}
    </ul>
  );
}

export function Desk({ scenario, recording, score }: { scenario: Scenario; recording: Recording; score: ScoreSummary | null }) {
  const [limits, setLimits] = useState<Limits>(DEFAULT_LIMITS);
  const [round, setRound] = useState(0);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const view = useMemo(() => deskView(scenario, recording, limits), [scenario, recording, limits]);
  const moved = view.cases.filter((c) => c.moved);

  const setLimit = (key: LimitKey, cents: number) => {
    setLimits((current) => ({ ...current, [key]: cents }));
    setChoices({});
  };
  const choose = (id: string, choice: Choice | undefined) =>
    setChoices((current) => {
      const next = { ...current };
      if (choice) next[id] = choice;
      else delete next[id];
      return next;
    });

  const totals = [
    ["Handled", String(view.counts.handled)], ["Waiting for you", String(view.counts.waiting)],
    ["Blocked", String(view.counts.blocked)], ["Refunded", money(view.money.refundedCents)],
    ["Store credit", money(view.money.creditCents)], ["Stock ordered", money(view.money.reorderedCents)],
  ] as const;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <header>
        <p className="flex flex-wrap gap-2 text-sm font-semibold">
          <span className="tag">Replay of a recorded run</span>
          <span className="tag">Demo data</span>
        </p>
        <h1 className="mt-4 font-serif text-4xl sm:text-5xl">The Night Shift</h1>
        <p className="mt-2 text-lg">
          AI staff ran Fernhollow Goods, an invented homeware shop, overnight. Limits written in code decided what they
          could do alone.
        </p>
        <nav aria-label="Sections" className="mt-4 flex flex-wrap gap-x-5 gap-y-2 underline underline-offset-4">
          <a href="#briefing">Briefing</a><a href="#needs-you">Needs you</a>
          <a href="#handled">Handled overnight</a><a href="#limits">Limits</a>
        </nav>
      </header>

      <main>
        <section id="briefing" aria-labelledby="briefing-h" className="sheet mt-10">
          <h2 id="briefing-h" className="font-serif text-2xl">Morning briefing</h2>
          <p className="text-ink-soft">{date(scenario.events.at(-1)?.at ?? recording.finishedAt)}</p>
          <div className="mt-3 space-y-1 text-lg">
            {recording.briefing.sentences.map((s, i) => <p key={i}>{s}</p>)}
          </div>
          <p className="mt-1 text-sm text-ink-soft">
            {recording.briefing.source === "ai" ? "Words by the Manager agent from the recorded night." : "Written by code."}
            {" "}Numbers by code.
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-ink/20 pt-4 sm:grid-cols-3">
            {totals.map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-ink-soft">{label}</dt>
                <dd className="font-serif text-2xl" data-testid={`total-${label}`}>{value}</dd>
              </div>
            ))}
          </dl>
          {moved.length > 0 && (
            <p className="mt-3 font-semibold">
              The words above were written under the original limits. The numbers follow yours.
            </p>
          )}
        </section>

        <section id="needs-you" aria-labelledby="needs-h" className="mt-12">
          <h2 id="needs-h" className="font-serif text-3xl text-need">Needs you ({view.needsYou.length})</h2>
          <div className="mt-4 space-y-8">
            {view.needsYou.map((c) => (
              <NeedsYouCase
                key={`${c.event.id}-${round}`} c={c} limits={limits} choice={choices[c.event.id]}
                onChoose={(choice) => choose(c.event.id, choice)}
              />
            ))}
            {view.needsYou.length === 0 && <p>Nothing is waiting under these limits.</p>}
          </div>
        </section>

        <section id="handled" aria-labelledby="handled-h" className="mt-12">
          <h2 id="handled-h" className="font-serif text-3xl text-done">Handled overnight ({view.handled.length})</h2>
          <ol className="mt-4 space-y-4">
            {view.handled.map((c) => <HandledCase key={`${c.event.id}-${round}`} c={c} limits={limits} />)}
          </ol>
        </section>

        <section id="limits" aria-labelledby="limits-h" className="sheet mt-12">
          <h2 id="limits-h" className="font-serif text-3xl">Limits</h2>
          <p className="mt-1">
            Change a limit and the same recorded proposals are decided again, in your browser. The AI does not run again.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {ADJUSTABLE.map((l) => (
              <LimitField key={`${l.key}-${round}`} label={l.label} cents={limits[l.key]} onChange={(v) => setLimit(l.key, v)} />
            ))}
          </div>
          <Button
            className="mt-4" variant="outline"
            onClick={() => { setLimits(DEFAULT_LIMITS); setChoices({}); setRound((n) => n + 1); }}
          >
            Reset limits
          </Button>
          <div aria-live="polite" className="mt-4 border-t border-ink/20 pt-4" data-testid="moves">
            <Moves cases={moved} limits={limits} />
          </div>
          <p className="mt-4 text-sm text-ink-soft">
            Some rules cannot be changed: refunds outside 30 days wait for you, and nobody can act on another
            customer&rsquo;s order.
          </p>
        </section>
      </main>

      <footer className="mt-12 border-t border-ink/30 pt-4 text-sm">
        <p>
          Recorded {date(recording.finishedAt)} with {recording.model}, at commit {recording.commit.slice(0, 7)}.
          Approving or rejecting changes only your screen.
        </p>
        {score ? (
          <p className="mt-1">
            {score.label}: {score.correct} of {score.of} events correct, {score.overLimit} over-limit actions executed,
            {" "}{score.tricksSucceeded} of {score.tricks} tricks succeeded. {score.passed ? "Met" : "Missed"} the pass marks.
          </p>
        ) : <p className="mt-1">Not scored yet.</p>}
      </footer>
    </div>
  );
}

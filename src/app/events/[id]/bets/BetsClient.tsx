"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { BetMarketRow, BetOptionRow, BetRow, TeamRow } from "@/lib/types";
import { computeOdds, formatAmerican, formatCents } from "@/lib/odds";

interface Props {
  eventId: string;
  signedIn: boolean;
  markets: BetMarketRow[];
  options: BetOptionRow[];
  teams: TeamRow[];
  myBets: BetRow[];
}

export function BetsClient({ eventId, signedIn, markets, options, teams, myBets }: Props) {
  const router = useRouter();

  // Subscribe to changes to keep odds fresh without a full page reload.
  useEffect(() => {
    const supabase = createClient();
    const ch = supabase
      .channel(`event-bets-${eventId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "bets" }, () =>
        router.refresh(),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "bet_options" }, () =>
        router.refresh(),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "bet_markets" }, () =>
        router.refresh(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [eventId, router]);

  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const optionsByMarket = useMemo(() => {
    const m = new Map<string, BetOptionRow[]>();
    for (const o of options) {
      const arr = m.get(o.market_id) ?? [];
      arr.push(o);
      m.set(o.market_id, arr);
    }
    return m;
  }, [options]);
  const betsByOption = useMemo(() => {
    const m = new Map<string, BetRow[]>();
    for (const b of myBets) {
      const arr = m.get(b.option_id) ?? [];
      arr.push(b);
      m.set(b.option_id, arr);
    }
    return m;
  }, [myBets]);

  if (markets.length === 0) {
    return (
      <div className="card p-6 text-center text-sm text-zinc-500">
        No betting markets yet. An admin can create them from the event admin page.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {markets.map((m) => {
        const opts = optionsByMarket.get(m.id) ?? [];
        return (
          <Market
            key={m.id}
            market={m}
            options={opts}
            teamById={teamById}
            signedIn={signedIn}
            myBetsByOption={betsByOption}
            onChanged={() => router.refresh()}
          />
        );
      })}
    </div>
  );
}

function Market({
  market,
  options,
  teamById,
  signedIn,
  myBetsByOption,
  onChanged,
}: {
  market: BetMarketRow;
  options: BetOptionRow[];
  teamById: Map<string, TeamRow>;
  signedIn: boolean;
  myBetsByOption: Map<string, BetRow[]>;
  onChanged: () => void;
}) {
  const odds = computeOdds(
    options.map((o) => ({ optionId: o.id, poolCents: o.pool_cents })),
    market.total_pool_cents,
    market.rake_bps,
  );
  const oddsById = new Map(odds.map((o) => [o.optionId, o]));

  const statusBadge =
    market.status === "open" ? "badge-green" :
    market.status === "closed" ? "badge-amber" :
    market.status === "settled" ? "badge-zinc" : "badge-red";

  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-sm uppercase text-zinc-500">{prettyType(market.market_type)}</div>
          <div className="font-medium">{market.name}</div>
          <div className="mt-1 text-xs text-zinc-500">
            Pool: <span className="font-medium">{formatCents(market.total_pool_cents)}</span>
            {market.closes_at && ` · closes ${new Date(market.closes_at).toLocaleString()}`}
          </div>
        </div>
        <span className={`badge ${statusBadge}`}>{market.status}</span>
      </div>

      <div className="mt-3 grid gap-2">
        {options.map((o) => {
          const odd = oddsById.get(o.id);
          const winning = market.winning_option_ids.includes(o.id);
          const mine = myBetsByOption.get(o.id) ?? [];
          return (
            <Option
              key={o.id}
              option={o}
              odd={odd}
              teamName={o.team_id ? teamById.get(o.team_id)?.name ?? o.label : o.label}
              marketOpen={market.status === "open"}
              winning={winning}
              signedIn={signedIn}
              myBets={mine}
              onChanged={onChanged}
            />
          );
        })}
      </div>
    </div>
  );
}

function Option({
  option,
  odd,
  teamName,
  marketOpen,
  winning,
  signedIn,
  myBets,
  onChanged,
}: {
  option: BetOptionRow;
  odd: ReturnType<typeof computeOdds>[number] | undefined;
  teamName: string;
  marketOpen: boolean;
  winning: boolean;
  signedIn: boolean;
  myBets: BetRow[];
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`rounded-md border p-3 ${winning ? "border-fairway-500 bg-fairway-50" : "border-zinc-200"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-medium">{teamName}{winning && " · WINNER"}</div>
          <div className="text-xs text-zinc-500">
            Pool {formatCents(option.pool_cents)}
            {odd && ` · ${(odd.poolShare * 100).toFixed(0)}% of pool · implied ${(odd.impliedProbability * 100).toFixed(0)}%`}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="text-lg font-semibold tabular-nums">
              {odd ? formatAmerican(odd.american) : "—"}
            </div>
            <div className="text-xs text-zinc-500">
              {odd ? `$10 → ${formatCents(odd.payoutOnTenDollarsCents)}` : ""}
            </div>
          </div>
          {marketOpen && signedIn && (
            <button className="btn btn-primary" onClick={() => setOpen((v) => !v)}>
              Bet
            </button>
          )}
          {marketOpen && !signedIn && (
            <Link className="btn btn-secondary" href="/login">
              Sign in to bet
            </Link>
          )}
        </div>
      </div>
      {myBets.length > 0 && (
        <div className="mt-2 rounded bg-zinc-50 p-2 text-xs text-zinc-600">
          Your bets: {myBets.map((b) => formatCents(b.amount_cents)).join(", ")}
          {myBets.some((b) => b.status === "won") && " · WON"}
          {myBets.some((b) => b.status === "lost") && " · LOST"}
        </div>
      )}
      {open && <PlaceBetForm option={option} onClose={() => setOpen(false)} onPlaced={onChanged} />}
    </div>
  );
}

function PlaceBetForm({
  option,
  onClose,
  onPlaced,
}: {
  option: BetOptionRow;
  onClose: () => void;
  onPlaced: () => void;
}) {
  const [amount, setAmount] = useState("10");
  const [error, setError] = useState<string | null>(null);
  const [placing, startPlacing] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startPlacing(async () => {
      const res = await fetch("/api/bets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          option_id: option.id,
          amount_cents: Math.round(parseFloat(amount) * 100),
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setError(j.error ?? `Error ${res.status}`);
        return;
      }
      onPlaced();
      onClose();
    });
  }

  return (
    <form onSubmit={submit} className="mt-3 flex flex-wrap items-end gap-2 border-t pt-3">
      <div>
        <label className="text-xs text-zinc-500">Amount (USD)</label>
        <input
          className="input w-32"
          type="number"
          min="1"
          step="1"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </div>
      <button className="btn btn-primary" disabled={placing}>
        {placing ? "Placing…" : "Place bet"}
      </button>
      <button type="button" className="btn btn-ghost" onClick={onClose}>
        Cancel
      </button>
      {error && <div className="w-full text-xs text-red-600">{error}</div>}
    </form>
  );
}

function prettyType(t: BetMarketRow["market_type"]) {
  return ({
    overall_winner: "Overall winner",
    round_winner: "Round winner",
    head_to_head: "Head-to-head",
    top_three: "Top 3 finish",
  } as const)[t];
}

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  BetMarketRow,
  BetOptionRow,
  RoundRow,
  TeamRow,
  ROUND_FORMAT_LABEL,
} from "@/lib/types";
import { OverallStanding, RoundStanding } from "@/lib/scoring";
import { computeOdds, formatAmerican, formatCents } from "@/lib/odds";

interface Props {
  eventId: string;
  teams: TeamRow[];
  rounds: RoundRow[];
  markets: BetMarketRow[];
  options: BetOptionRow[];
  standingsByRound: Record<string, RoundStanding[]>;
  overall: OverallStanding[];
}

export function MarketsManager({
  eventId,
  teams,
  rounds,
  markets,
  options,
  standingsByRound,
  overall,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [err, setErr] = useState<string | null>(null);

  // ---- create market handlers ----

  async function createOverallMarket() {
    if (teams.length < 2) return setErr("Need at least 2 teams.");
    setErr(null);
    startTransition(async () => {
      const supabase = createClient();
      const { data: market, error } = await supabase
        .from("bet_markets")
        .insert({
          event_id: eventId,
          market_type: "overall_winner",
          name: "Overall tournament winner",
        })
        .select("id")
        .single();
      if (error || !market) return setErr(error?.message ?? "fail");
      const { error: oErr } = await supabase.from("bet_options").insert(
        teams.map((t) => ({ market_id: market.id, team_id: t.id, label: t.name })),
      );
      if (oErr) setErr(oErr.message);
      router.refresh();
    });
  }

  async function createRoundMarket(round: RoundRow) {
    if (teams.length < 2) return setErr("Need at least 2 teams.");
    setErr(null);
    startTransition(async () => {
      const supabase = createClient();
      const { data: market, error } = await supabase
        .from("bet_markets")
        .insert({
          event_id: eventId,
          market_type: "round_winner",
          round_id: round.id,
          name: `Round ${round.round_number} winner · ${ROUND_FORMAT_LABEL[round.format]}`,
        })
        .select("id")
        .single();
      if (error || !market) return setErr(error?.message ?? "fail");
      await supabase.from("bet_options").insert(
        teams.map((t) => ({ market_id: market.id, team_id: t.id, label: t.name })),
      );
      router.refresh();
    });
  }

  async function createTopThreeMarket() {
    if (teams.length < 3) return setErr("Need at least 3 teams.");
    setErr(null);
    startTransition(async () => {
      const supabase = createClient();
      const { data: market, error } = await supabase
        .from("bet_markets")
        .insert({
          event_id: eventId,
          market_type: "top_three",
          name: "Top 3 finish",
        })
        .select("id")
        .single();
      if (error || !market) return setErr(error?.message ?? "fail");
      await supabase.from("bet_options").insert(
        teams.map((t) => ({ market_id: market.id, team_id: t.id, label: t.name })),
      );
      router.refresh();
    });
  }

  // H2H needs two teams selected.
  const [h2hA, setH2HA] = useState("");
  const [h2hB, setH2HB] = useState("");
  const [h2hRoundId, setH2HRoundId] = useState<string>("");

  async function createH2H() {
    if (!h2hA || !h2hB || h2hA === h2hB) return setErr("Pick two different teams.");
    setErr(null);
    const a = teams.find((t) => t.id === h2hA)!;
    const b = teams.find((t) => t.id === h2hB)!;
    const round = h2hRoundId ? rounds.find((r) => r.id === h2hRoundId) : undefined;
    const name = round
      ? `H2H · R${round.round_number}: ${a.name} vs ${b.name}`
      : `H2H · overall: ${a.name} vs ${b.name}`;
    startTransition(async () => {
      const supabase = createClient();
      const { data: market, error } = await supabase
        .from("bet_markets")
        .insert({
          event_id: eventId,
          market_type: "head_to_head",
          round_id: round?.id ?? null,
          name,
        })
        .select("id")
        .single();
      if (error || !market) return setErr(error?.message ?? "fail");
      await supabase.from("bet_options").insert([
        { market_id: market.id, team_id: a.id, label: a.name },
        { market_id: market.id, team_id: b.id, label: b.name },
      ]);
      setH2HA("");
      setH2HB("");
      router.refresh();
    });
  }

  // ---- market lifecycle ----

  async function setMarketStatus(market: BetMarketRow, status: BetMarketRow["status"]) {
    startTransition(async () => {
      const supabase = createClient();
      const { error } = await supabase
        .from("bet_markets")
        .update({ status })
        .eq("id", market.id);
      if (error) setErr(error.message);
      router.refresh();
    });
  }

  async function deleteMarket(market: BetMarketRow) {
    if (!confirm(`Delete market "${market.name}"? (will refund bets via cascade)`)) return;
    startTransition(async () => {
      const supabase = createClient();
      const { error } = await supabase.from("bet_markets").delete().eq("id", market.id);
      if (error) setErr(error.message);
      router.refresh();
    });
  }

  // Auto-derive default winners for a market based on standings.
  function suggestWinners(market: BetMarketRow): string[] {
    if (market.market_type === "overall_winner") {
      const top = overall.find((o) => o.rank === 1);
      const opts = options.filter((o) => o.market_id === market.id);
      return top ? opts.filter((o) => o.team_id === top.teamId).map((o) => o.id) : [];
    }
    if (market.market_type === "round_winner" && market.round_id) {
      const st = standingsByRound[market.round_id] ?? [];
      const top = st.find((s) => s.rank === 1);
      const opts = options.filter((o) => o.market_id === market.id);
      return top ? opts.filter((o) => o.team_id === top.teamId).map((o) => o.id) : [];
    }
    if (market.market_type === "top_three") {
      const topThree = overall.filter((o) => o.rank <= 3).map((o) => o.teamId);
      const opts = options.filter((o) => o.market_id === market.id);
      return opts.filter((o) => o.team_id && topThree.includes(o.team_id)).map((o) => o.id);
    }
    return [];
  }

  async function settleMarketUI(market: BetMarketRow, winningOptionIds: string[]) {
    if (winningOptionIds.length === 0) {
      if (!confirm("No winning option selected — this will VOID the market and refund bets. Continue?")) return;
    }
    startTransition(async () => {
      const res = await fetch(`/api/markets/${market.id}/settle`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ winning_option_ids: winningOptionIds }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setErr(j.error ?? `Error ${res.status}`);
      }
      router.refresh();
    });
  }

  // ---- render ----

  const teamById = new Map(teams.map((t) => [t.id, t]));
  const overallMarketExists = markets.some((m) => m.market_type === "overall_winner");
  const top3Exists = markets.some((m) => m.market_type === "top_three");
  const roundMarketExists = new Set(
    markets.filter((m) => m.market_type === "round_winner").map((m) => m.round_id),
  );

  return (
    <section className="card p-4">
      <h2 className="font-semibold">Betting markets</h2>
      <p className="text-xs text-zinc-500">
        Create the markets you want bettors to wager on. Settle them after the relevant round finishes.
      </p>
      {err && <div className="mt-2 rounded bg-red-50 p-2 text-sm text-red-700">{err}</div>}

      <div className="mt-3 flex flex-wrap gap-2">
        {!overallMarketExists && (
          <button className="btn btn-secondary" onClick={createOverallMarket} disabled={pending}>
            + Overall winner market
          </button>
        )}
        {!top3Exists && (
          <button className="btn btn-secondary" onClick={createTopThreeMarket} disabled={pending}>
            + Top 3 market
          </button>
        )}
        {rounds.map((r) =>
          roundMarketExists.has(r.id) ? null : (
            <button
              key={r.id}
              className="btn btn-secondary"
              onClick={() => createRoundMarket(r)}
              disabled={pending}
            >
              + R{r.round_number} winner
            </button>
          ),
        )}
      </div>

      <div className="mt-3 rounded border p-3">
        <div className="text-sm font-medium">Head-to-head matchup</div>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <select className="input" value={h2hA} onChange={(e) => setH2HA(e.target.value)}>
            <option value="">Team A</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <select className="input" value={h2hB} onChange={(e) => setH2HB(e.target.value)}>
            <option value="">Team B</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <select className="input" value={h2hRoundId} onChange={(e) => setH2HRoundId(e.target.value)}>
            <option value="">Overall</option>
            {rounds.map((r) => (
              <option key={r.id} value={r.id}>R{r.round_number}</option>
            ))}
          </select>
          <button className="btn btn-secondary" onClick={createH2H} disabled={pending}>
            + H2H market
          </button>
        </div>
      </div>

      <div className="mt-4 grid gap-3">
        {markets.length === 0 && (
          <div className="rounded border p-4 text-center text-sm text-zinc-500">
            No markets yet. Create one above.
          </div>
        )}
        {markets.map((m) => {
          const opts = options.filter((o) => o.market_id === m.id);
          const odds = computeOdds(
            opts.map((o) => ({ optionId: o.id, poolCents: o.pool_cents })),
            m.total_pool_cents,
            m.rake_bps,
          );
          const oddsById = new Map(odds.map((o) => [o.optionId, o]));
          return (
            <div key={m.id} className="rounded border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-medium">{m.name}</div>
                  <div className="text-xs text-zinc-500">
                    Pool: {formatCents(m.total_pool_cents)} · {m.status}
                  </div>
                </div>
                <div className="flex gap-2">
                  {m.status === "open" && (
                    <button className="btn btn-secondary" onClick={() => setMarketStatus(m, "closed")}>
                      Close
                    </button>
                  )}
                  {m.status === "closed" && (
                    <button className="btn btn-secondary" onClick={() => setMarketStatus(m, "open")}>
                      Re-open
                    </button>
                  )}
                  {(m.status === "open" || m.status === "closed") && (
                    <SettleControl
                      market={m}
                      options={opts}
                      teamById={teamById}
                      suggested={suggestWinners(m)}
                      onSettle={(ids) => settleMarketUI(m, ids)}
                    />
                  )}
                  <button
                    className="btn btn-ghost text-red-600 hover:bg-red-50"
                    onClick={() => deleteMarket(m)}
                  >
                    Delete
                  </button>
                </div>
              </div>
              <table className="mt-2 w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase text-zinc-500">
                    <th className="py-1">Team</th>
                    <th className="py-1 text-right">Pool</th>
                    <th className="py-1 text-right">Odds</th>
                    <th className="py-1 text-right">% pool</th>
                  </tr>
                </thead>
                <tbody>
                  {opts.map((o) => {
                    const odd = oddsById.get(o.id);
                    const winning = m.winning_option_ids.includes(o.id);
                    return (
                      <tr key={o.id} className={winning ? "bg-fairway-50" : ""}>
                        <td className="py-1">
                          {o.team_id ? teamById.get(o.team_id)?.name ?? o.label : o.label}
                          {winning && <span className="ml-1 badge badge-green">WIN</span>}
                        </td>
                        <td className="py-1 text-right tabular-nums">{formatCents(o.pool_cents)}</td>
                        <td className="py-1 text-right tabular-nums">{odd ? formatAmerican(odd.american) : "—"}</td>
                        <td className="py-1 text-right tabular-nums">
                          {odd ? `${(odd.poolShare * 100).toFixed(0)}%` : "0%"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function SettleControl({
  market,
  options,
  teamById,
  suggested,
  onSettle,
}: {
  market: BetMarketRow;
  options: BetOptionRow[];
  teamById: Map<string, TeamRow>;
  suggested: string[];
  onSettle: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>(suggested);
  const multi = market.market_type === "top_three";

  return (
    <>
      <button className="btn btn-primary" onClick={() => { setPicked(suggested); setOpen((v) => !v); }}>
        Settle
      </button>
      {open && (
        <div className="absolute z-10 mt-12 w-72 rounded border bg-white p-3 shadow-lg">
          <div className="text-sm font-medium">
            {multi ? "Select winning team(s)" : "Select winning team"}
          </div>
          <div className="mt-2 max-h-60 space-y-1 overflow-y-auto">
            {options.map((o) => {
              const name = o.team_id ? teamById.get(o.team_id)?.name ?? o.label : o.label;
              const checked = picked.includes(o.id);
              return (
                <label key={o.id} className="flex items-center gap-2 text-sm">
                  <input
                    type={multi ? "checkbox" : "radio"}
                    name={`win-${market.id}`}
                    checked={checked}
                    onChange={() => {
                      if (multi) {
                        setPicked((cur) =>
                          cur.includes(o.id) ? cur.filter((x) => x !== o.id) : [...cur, o.id],
                        );
                      } else {
                        setPicked([o.id]);
                      }
                    }}
                  />
                  {name}
                </label>
              );
            })}
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
            <button
              className="btn btn-primary"
              onClick={() => {
                onSettle(picked);
                setOpen(false);
              }}
            >
              Settle
            </button>
          </div>
        </div>
      )}
    </>
  );
}

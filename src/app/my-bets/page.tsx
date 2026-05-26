import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatCents } from "@/lib/odds";

export const revalidate = 0;

export default async function MyBetsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/my-bets");

  interface Row {
    id: string;
    amount_cents: number;
    payout_cents: number | null;
    status: string;
    placed_at: string;
    settled_at: string | null;
    bet_options: { label: string; team_id: string | null } | null;
    bet_markets: { name: string; event_id: string; market_type: string } | null;
  }
  const { data: bets } = await supabase
    .from("bets")
    .select(
      "id, amount_cents, payout_cents, status, placed_at, settled_at, " +
        "bet_options(label, team_id), bet_markets(name, event_id, market_type)",
    )
    .eq("user_id", user.id)
    .order("placed_at", { ascending: false });

  const rows = (bets ?? []) as unknown as Row[];

  const totalStake = rows.reduce((s, b) => s + b.amount_cents, 0);
  const totalReturn = rows.reduce((s, b) => s + (b.payout_cents ?? 0), 0);
  const net = totalReturn - totalStake;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">My bets</h1>
      <div className="card grid gap-3 p-4 sm:grid-cols-3">
        <Stat label="Total wagered" value={formatCents(totalStake)} />
        <Stat label="Returned" value={formatCents(totalReturn)} />
        <Stat label="Net" value={formatCents(net)} accent={net >= 0 ? "good" : "bad"} />
      </div>
      <div className="card divide-y">
        {rows.length === 0 && (
          <div className="p-6 text-center text-sm text-zinc-500">No bets yet.</div>
        )}
        {rows.map((b) => {
          const market = Array.isArray(b.bet_markets) ? b.bet_markets[0] : b.bet_markets;
          const option = Array.isArray(b.bet_options) ? b.bet_options[0] : b.bet_options;
          return (
            <Link
              key={b.id}
              href={market ? `/events/${market.event_id}/bets` : "#"}
              className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm hover:bg-zinc-50"
            >
              <div>
                <div className="font-medium">{market?.name ?? "—"}</div>
                <div className="text-xs text-zinc-500">
                  {option?.label} · placed {new Date(b.placed_at).toLocaleString()}
                </div>
              </div>
              <div className="text-right">
                <div className="font-medium">{formatCents(b.amount_cents)}</div>
                <BetStatus
                  status={b.status}
                  payout={b.payout_cents}
                  stake={b.amount_cents}
                />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: "good" | "bad";
}) {
  return (
    <div>
      <div className="text-xs uppercase text-zinc-500">{label}</div>
      <div
        className={`text-lg font-semibold ${
          accent === "good" ? "text-fairway-700" : accent === "bad" ? "text-red-600" : ""
        }`}
      >
        {value}
      </div>
    </div>
  );
}

function BetStatus({
  status,
  payout,
  stake,
}: {
  status: string;
  payout: number | null;
  stake: number;
}) {
  if (status === "pending")
    return <span className="badge badge-amber">pending</span>;
  if (status === "won")
    return (
      <span className="badge badge-green">
        won {formatCents((payout ?? 0) - stake)} profit
      </span>
    );
  if (status === "lost") return <span className="badge badge-red">lost</span>;
  return <span className="badge badge-zinc">void</span>;
}

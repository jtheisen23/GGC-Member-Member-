import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { BetMarketRow, BetOptionRow, BetRow, TeamRow } from "@/lib/types";
import { BetsClient } from "./BetsClient";

export const revalidate = 0;

export default async function BetsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const [
    { data: event },
    { data: markets },
    { data: teams },
    {
      data: { user },
    },
  ] = await Promise.all([
    supabase.from("events").select("*").eq("id", id).single(),
    supabase.from("bet_markets").select("*").eq("event_id", id).order("created_at"),
    supabase.from("teams").select("*").eq("event_id", id),
    supabase.auth.getUser(),
  ]);
  if (!event) notFound();

  const marketIds = (markets ?? []).map((m) => m.id);
  const { data: options } = marketIds.length
    ? await supabase.from("bet_options").select("*").in("market_id", marketIds)
    : { data: [] };

  // Pull the current user's bets in this event so we can show their tickets.
  let myBets: BetRow[] = [];
  if (user && marketIds.length) {
    const { data } = await supabase
      .from("bets")
      .select("*")
      .eq("user_id", user.id)
      .in("market_id", marketIds);
    myBets = (data ?? []) as BetRow[];
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href={`/events/${id}`} className="text-sm text-fairway-700 hover:underline">
            ← {event.name}
          </Link>
          <h1 className="text-xl font-semibold">Betting markets</h1>
          <p className="text-xs text-zinc-500">
            Pari-mutuel pools — odds shift as money moves between teams. Bets settle offline.
          </p>
        </div>
      </header>

      <BetsClient
        eventId={id}
        signedIn={!!user}
        markets={(markets ?? []) as BetMarketRow[]}
        options={(options ?? []) as BetOptionRow[]}
        teams={(teams ?? []) as TeamRow[]}
        myBets={myBets}
      />
    </div>
  );
}

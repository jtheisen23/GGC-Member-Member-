import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export default async function HomePage() {
  const supabase = await createClient();
  const { data: events } = await supabase
    .from("events")
    .select("id, name, date, status")
    .order("date", { ascending: false, nullsFirst: false })
    .limit(5);

  const liveEvent = events?.find((e) => e.status === "live" || e.status === "open");

  return (
    <div className="space-y-8">
      <section className="rounded-xl bg-gradient-to-br from-fairway-600 to-fairway-700 p-8 text-white shadow">
        <h1 className="text-3xl font-bold">GGC Member-Member</h1>
        <p className="mt-2 max-w-2xl text-fairway-50">
          Live scoring and pari-mutuel betting for the four-round member-member
          tournament. Scramble, Modified Alternate Shot, Best Ball, and Total
          Score of Partners — track every round, every bet, every point.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          {liveEvent ? (
            <>
              <Link className="btn bg-white text-fairway-700 hover:bg-fairway-50" href={`/events/${liveEvent.id}`}>
                View live leaderboard
              </Link>
              <Link className="btn bg-fairway-800 text-white hover:bg-fairway-900" href={`/events/${liveEvent.id}/bets`}>
                Place a bet
              </Link>
            </>
          ) : (
            <Link className="btn bg-white text-fairway-700 hover:bg-fairway-50" href="/events">
              See all events
            </Link>
          )}
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Recent events</h2>
          <Link className="text-sm text-fairway-700 hover:underline" href="/events">
            All events
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(events ?? []).map((e) => (
            <Link key={e.id} href={`/events/${e.id}`} className="card p-4 transition hover:shadow-md">
              <div className="flex items-center justify-between">
                <div className="font-medium">{e.name}</div>
                <StatusBadge status={e.status} />
              </div>
              <div className="mt-1 text-xs text-zinc-500">
                {e.date ?? "Date TBD"}
              </div>
            </Link>
          ))}
          {(!events || events.length === 0) && (
            <div className="card col-span-full p-6 text-center text-sm text-zinc-500">
              No events yet. {`{`}Admin: create one from the Admin tab.{`}`}
            </div>
          )}
        </div>
      </section>

      <section className="card p-6">
        <h2 className="text-lg font-semibold">How it works</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Block title="4 rounds, 4 formats">
            Round 1 Scramble · Round 2 Modified Alt Shot · Round 3 Best Ball · Round 4 Total Score. Each 9 holes.
          </Block>
          <Block title="Live scoring">
            Teams self-report; admins can override. Scoreboard updates the moment a score is entered.
          </Block>
          <Block title="Points per round">
            4 / 3 / 2 / 1 points for places 1–4 each round, ties share the points. Most total points wins.
          </Block>
          <Block title="Pari-mutuel betting">
            Pools shift as money flows in. Bet on overall winner, individual round winners, head-to-heads, or top-3.
          </Block>
        </div>
      </section>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    setup: "badge-zinc",
    open: "badge-amber",
    live: "badge-green",
    final: "badge-zinc",
    cancelled: "badge-red",
  };
  return <span className={`badge ${map[status] ?? "badge-zinc"}`}>{status}</span>;
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="font-medium">{title}</div>
      <div className="mt-1 text-sm text-zinc-600">{children}</div>
    </div>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { loadEvent } from "@/lib/eventData";
import { ROUND_FORMAT_LABEL, ROUND_FORMAT_HCP } from "@/lib/types";
import { LiveRefresher } from "./LiveRefresher";

export const revalidate = 0;

export default async function EventPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const bundle = await loadEvent(id);
  if (!bundle) notFound();
  const { event, teams, rounds, standingsByRound, overall } = bundle;
  const teamById = new Map(teams.map((t) => [t.id, t]));

  return (
    <div className="space-y-6">
      <LiveRefresher eventId={event.id} />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{event.name}</h1>
          <p className="text-sm text-zinc-500">
            {event.date ?? "Date TBD"} · {event.status}
          </p>
        </div>
        <div className="flex gap-2">
          <Link className="btn btn-secondary" href={`/events/${event.id}/bets`}>
            Betting markets
          </Link>
          <Link className="btn btn-primary" href={`/events/${event.id}/scoring`}>
            Enter scores
          </Link>
        </div>
      </header>

      <section className="card p-4">
        <h2 className="text-lg font-semibold">Overall standings</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-zinc-500">
                <th className="py-2 pr-3">#</th>
                <th className="py-2 pr-3">Team</th>
                {rounds.map((r) => (
                  <th key={r.id} className="py-2 pr-3 text-right">R{r.round_number}</th>
                ))}
                <th className="py-2 pr-3 text-right">Total pts</th>
                <th className="py-2 pr-3 text-right">Cum. net</th>
              </tr>
            </thead>
            <tbody>
              {overall.length === 0 && (
                <tr>
                  <td colSpan={4 + rounds.length} className="py-6 text-center text-zinc-500">
                    No teams yet.
                  </td>
                </tr>
              )}
              {overall.map((row) => {
                const t = teamById.get(row.teamId);
                return (
                  <tr key={row.teamId} className="border-b last:border-0">
                    <td className="py-2 pr-3 font-medium">{row.rank}</td>
                    <td className="py-2 pr-3">{t?.name ?? "?"}</td>
                    {rounds.map((r) => (
                      <td key={r.id} className="py-2 pr-3 text-right tabular-nums">
                        {row.pointsByRound[r.round_number] ?? "—"}
                      </td>
                    ))}
                    <td className="py-2 pr-3 text-right font-semibold tabular-nums">
                      {row.totalPoints.toFixed(row.totalPoints % 1 ? 1 : 0)}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums text-zinc-500">
                      {row.totalNet || "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        {rounds.map((round) => {
          const standings = standingsByRound[round.id] ?? [];
          return (
            <div key={round.id} className="card p-4">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-sm uppercase text-zinc-500">Round {round.round_number}</div>
                  <div className="font-medium">{ROUND_FORMAT_LABEL[round.format]}</div>
                  <div className="text-xs text-zinc-500">
                    {round.tees[0].toUpperCase() + round.tees.slice(1)} tees · hcp {ROUND_FORMAT_HCP[round.format]}
                  </div>
                </div>
                <span className={`badge ${
                  round.status === "live" ? "badge-green" :
                  round.status === "final" ? "badge-zinc" : "badge-amber"
                }`}>
                  {round.status}
                </span>
              </div>
              <table className="mt-3 w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-zinc-500">
                    <th className="py-1 pr-2">#</th>
                    <th className="py-1 pr-2">Team</th>
                    <th className="py-1 pr-2 text-right">Thru</th>
                    <th className="py-1 pr-2 text-right">Net</th>
                    <th className="py-1 pr-2 text-right">Pts</th>
                  </tr>
                </thead>
                <tbody>
                  {standings.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-zinc-500">No scores yet.</td>
                    </tr>
                  )}
                  {standings.map((s) => {
                    const t = teamById.get(s.teamId);
                    return (
                      <tr key={s.teamId} className="border-b last:border-0">
                        <td className="py-1 pr-2">{s.holesComplete > 0 ? s.rank : "—"}</td>
                        <td className="py-1 pr-2">{t?.name ?? "?"}</td>
                        <td className="py-1 pr-2 text-right tabular-nums">{s.holesComplete}/9</td>
                        <td className="py-1 pr-2 text-right tabular-nums">{s.holesComplete > 0 ? s.net : "—"}</td>
                        <td className="py-1 pr-2 text-right tabular-nums">
                          {round.status === "final" ? s.points.toFixed(s.points % 1 ? 1 : 0) : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })}
      </section>
    </div>
  );
}

import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadEvent } from "@/lib/eventData";
import { ScoringClient } from "./ScoringClient";

export const revalidate = 0;

export default async function ScoringPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ round?: string }>;
}) {
  const { id } = await params;
  const { round: roundParam } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/events/${id}/scoring`);

  const bundle = await loadEvent(id);
  if (!bundle) notFound();

  const roundNumber = Number(roundParam ?? 1) || 1;
  const round = bundle.rounds.find((r) => r.round_number === roundNumber) ?? bundle.rounds[0];
  if (!round) {
    return <div className="card p-6 text-center text-zinc-500">No rounds configured yet.</div>;
  }

  return (
    <ScoringClient
      eventId={bundle.event.id}
      eventName={bundle.event.name}
      rounds={bundle.rounds}
      activeRoundId={round.id}
      teams={bundle.teams.map((t) => {
        const p1 = bundle.players.find((p) => p.id === t.player1_id);
        const p2 = bundle.players.find((p) => p.id === t.player2_id);
        return { id: t.id, name: t.name, p1Name: p1?.name ?? "?", p2Name: p2?.name ?? "?" };
      })}
      scores={bundle.scores.filter((s) => s.round_id === round.id)}
      userId={user.id}
    />
  );
}

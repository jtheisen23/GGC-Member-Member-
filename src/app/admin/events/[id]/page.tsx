import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadEvent } from "@/lib/eventData";
import { ROUND_FORMAT_LABEL } from "@/lib/types";
import { TeamManager } from "./TeamManager";
import { RoundsManager } from "./RoundsManager";
import { MarketsManager } from "./MarketsManager";

export const revalidate = 0;

export default async function AdminEventPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/admin/events/${id}`);
  const { data: profile } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .single();
  if (!profile?.is_admin) {
    return <div className="card p-6 text-center">Admins only.</div>;
  }

  const bundle = await loadEvent(id);
  if (!bundle) notFound();

  const { data: markets } = await supabase
    .from("bet_markets")
    .select("*")
    .eq("event_id", id)
    .order("created_at");
  const marketIds = (markets ?? []).map((m) => m.id);
  const { data: options } = marketIds.length
    ? await supabase.from("bet_options").select("*").in("market_id", marketIds)
    : { data: [] };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/admin" className="text-sm text-fairway-700 hover:underline">
            ← Admin
          </Link>
          <h1 className="text-xl font-semibold">{bundle.event.name}</h1>
          <p className="text-xs text-zinc-500">
            {bundle.event.date ?? "Date TBD"} · status {bundle.event.status}
          </p>
        </div>
        <div className="flex gap-2">
          <Link className="btn btn-secondary" href={`/events/${id}`}>Public view</Link>
          <Link className="btn btn-primary" href={`/events/${id}/scoring`}>Enter scores</Link>
        </div>
      </header>

      <EventStatusBar eventId={id} status={bundle.event.status} />

      <TeamManager
        eventId={id}
        players={bundle.players}
        teams={bundle.teams}
      />

      <RoundsManager eventId={id} rounds={bundle.rounds} />

      <MarketsManager
        eventId={id}
        teams={bundle.teams}
        rounds={bundle.rounds}
        markets={(markets ?? []) as never}
        options={(options ?? []) as never}
        standingsByRound={bundle.standingsByRound}
        overall={bundle.overall}
      />

      <section className="card p-4">
        <h2 className="font-semibold">Rounds at a glance</h2>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {bundle.rounds.map((r) => (
            <li key={r.id} className="rounded-md border p-2 text-sm">
              <div className="font-medium">R{r.round_number} · {ROUND_FORMAT_LABEL[r.format]}</div>
              <div className="text-xs text-zinc-500">{r.tees} tees · {r.status}</div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function EventStatusBar({ eventId, status }: { eventId: string; status: string }) {
  async function setStatus(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const next = String(formData.get("status") ?? "");
    if (!["setup", "open", "live", "final", "cancelled"].includes(next)) return;
    await supabase.from("events").update({ status: next }).eq("id", eventId);
  }
  const opts = ["setup", "open", "live", "final", "cancelled"];
  return (
    <form action={setStatus} className="card flex flex-wrap items-center gap-2 p-3">
      <div className="text-sm font-medium">Event status:</div>
      <select name="status" defaultValue={status} className="input w-auto">
        {opts.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
      <button className="btn btn-secondary">Update</button>
    </form>
  );
}

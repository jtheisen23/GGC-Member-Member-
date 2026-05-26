import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export const revalidate = 0;

export default async function EventsPage() {
  const supabase = await createClient();
  const { data: events } = await supabase
    .from("events")
    .select("id, name, date, status")
    .order("date", { ascending: false, nullsFirst: false });

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold">Events</h1>
      </div>
      <div className="grid gap-3">
        {(events ?? []).map((e) => (
          <Link
            key={e.id}
            href={`/events/${e.id}`}
            className="card flex items-center justify-between p-4 transition hover:shadow-md"
          >
            <div>
              <div className="font-medium">{e.name}</div>
              <div className="text-xs text-zinc-500">{e.date ?? "Date TBD"}</div>
            </div>
            <span className="badge badge-zinc">{e.status}</span>
          </Link>
        ))}
        {(!events || events.length === 0) && (
          <div className="card p-6 text-center text-sm text-zinc-500">No events yet.</div>
        )}
      </div>
    </div>
  );
}

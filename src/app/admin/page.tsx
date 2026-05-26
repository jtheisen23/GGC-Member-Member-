import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const revalidate = 0;

export default async function AdminHome() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/admin");
  const { data: profile } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .single();
  if (!profile?.is_admin) {
    return (
      <div className="card p-6 text-center text-sm text-zinc-500">
        You don&apos;t have admin access. Ask the tournament organizer to add{" "}
        <code>{user.email}</code> to <code>ADMIN_EMAILS</code>.
      </div>
    );
  }

  const { data: events } = await supabase
    .from("events")
    .select("id, name, date, status")
    .order("created_at", { ascending: false });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Admin</h1>
        <Link className="btn btn-primary" href="/admin/events/new">New event</Link>
      </div>
      <div className="grid gap-3">
        {(events ?? []).map((e) => (
          <Link
            key={e.id}
            href={`/admin/events/${e.id}`}
            className="card flex items-center justify-between p-4 hover:shadow-md"
          >
            <div>
              <div className="font-medium">{e.name}</div>
              <div className="text-xs text-zinc-500">{e.date ?? "Date TBD"}</div>
            </div>
            <span className="badge badge-zinc">{e.status}</span>
          </Link>
        ))}
        {(!events || events.length === 0) && (
          <div className="card p-6 text-center text-sm text-zinc-500">
            No events yet. Create one to get started.
          </div>
        )}
      </div>
    </div>
  );
}

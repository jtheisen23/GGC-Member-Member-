import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_ROUND_CONFIG } from "@/lib/types";

export default async function NewEventPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/admin/events/new");

  async function create(formData: FormData) {
    "use server";
    const supabase = await createClient();
    const name = String(formData.get("name") ?? "").trim();
    const date = String(formData.get("date") ?? "").trim() || null;
    if (!name) return;
    const { data: event, error } = await supabase
      .from("events")
      .insert({ name, date, status: "setup" })
      .select("id")
      .single();
    if (error || !event) {
      throw new Error(error?.message ?? "Failed to create event");
    }
    // Auto-create the 4 default rounds.
    await supabase.from("rounds").insert(
      DEFAULT_ROUND_CONFIG.map((r) => ({ event_id: event.id, ...r })),
    );
    redirect(`/admin/events/${event.id}`);
  }

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="mb-3 text-xl font-semibold">New event</h1>
      <form action={create} className="card space-y-3 p-4">
        <div>
          <label className="text-sm font-medium" htmlFor="name">Name</label>
          <input id="name" name="name" className="input mt-1" placeholder="GGC Member-Member 2026" required />
        </div>
        <div>
          <label className="text-sm font-medium" htmlFor="date">Date</label>
          <input id="date" name="date" type="date" className="input mt-1" />
        </div>
        <div className="text-xs text-zinc-500">
          We&apos;ll auto-create the 4 standard rounds: Scramble (White), Modified Alt Shot (Blue),
          Best Ball (White), Total Score (Blue). You can tweak hole pars / SI from the event page.
        </div>
        <button className="btn btn-primary">Create event</button>
      </form>
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ROUND_FORMAT_LABEL, RoundRow } from "@/lib/types";

export function RoundsManager({
  eventId,
  rounds,
}: {
  eventId: string;
  rounds: RoundRow[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  async function updateRound(id: string, patch: Partial<RoundRow>) {
    startTransition(async () => {
      const supabase = createClient();
      const { error } = await supabase.from("rounds").update(patch).eq("id", id);
      if (error) alert(error.message);
      else router.refresh();
    });
  }

  return (
    <section className="card p-4">
      <h2 className="font-semibold">Round configuration</h2>
      <p className="text-xs text-zinc-500">
        Set hole pars and stroke indexes for each round. Defaults are par 4s with SI 1–9 in order.
      </p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {rounds.map((r) => (
          <RoundCard key={r.id} round={r} onChange={updateRound} pending={pending} />
        ))}
      </div>
    </section>
  );
}

function RoundCard({
  round,
  onChange,
  pending,
}: {
  round: RoundRow;
  onChange: (id: string, patch: Partial<RoundRow>) => void;
  pending: boolean;
}) {
  const [par, setPar] = useState<string>(round.holes.par.join(","));
  const [si, setSi] = useState<string>(round.holes.si.join(","));

  function saveHoles() {
    const parArr = par.split(",").map((x) => parseInt(x.trim(), 10));
    const siArr = si.split(",").map((x) => parseInt(x.trim(), 10));
    if (parArr.length !== 9 || parArr.some((n) => !Number.isFinite(n))) {
      alert("Par must be 9 comma-separated numbers.");
      return;
    }
    if (siArr.length !== 9 || siArr.some((n) => !Number.isFinite(n))) {
      alert("SI must be 9 comma-separated numbers.");
      return;
    }
    onChange(round.id, { holes: { par: parArr, si: siArr } });
  }

  return (
    <div className="rounded border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-medium">R{round.round_number} · {ROUND_FORMAT_LABEL[round.format]}</div>
          <div className="text-xs text-zinc-500">{round.tees} tees</div>
        </div>
        <select
          className="input w-auto"
          value={round.status}
          onChange={(e) => onChange(round.id, { status: e.target.value as RoundRow["status"] })}
          disabled={pending}
        >
          <option value="pending">pending</option>
          <option value="live">live</option>
          <option value="final">final</option>
        </select>
      </div>
      <div className="mt-2 grid gap-2">
        <label className="text-xs text-zinc-500">
          Tees
          <select
            className="input mt-1"
            value={round.tees}
            onChange={(e) => onChange(round.id, { tees: e.target.value as RoundRow["tees"] })}
            disabled={pending}
          >
            {["white", "blue", "red", "gold", "black"].map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="text-xs text-zinc-500">
          Hole pars (9 holes, comma separated)
          <input className="input mt-1" value={par} onChange={(e) => setPar(e.target.value)} onBlur={saveHoles} />
        </label>
        <label className="text-xs text-zinc-500">
          Stroke indexes (1=hardest, 9=easiest)
          <input className="input mt-1" value={si} onChange={(e) => setSi(e.target.value)} onBlur={saveHoles} />
        </label>
      </div>
    </div>
  );
}

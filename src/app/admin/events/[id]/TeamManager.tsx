"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PlayerRow, TeamRow } from "@/lib/types";

interface Props {
  eventId: string;
  players: PlayerRow[];
  teams: TeamRow[];
}

export function TeamManager({ eventId, players, teams }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [newPlayerName, setNewPlayerName] = useState("");
  const [newPlayerHcp, setNewPlayerHcp] = useState("0");

  const [newTeamName, setNewTeamName] = useState("");
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");

  async function addPlayer() {
    if (!newPlayerName.trim()) return;
    setError(null);
    startTransition(async () => {
      const supabase = createClient();
      const { error } = await supabase.from("players").insert({
        event_id: eventId,
        name: newPlayerName.trim(),
        course_handicap_9: parseFloat(newPlayerHcp) || 0,
      });
      if (error) setError(error.message);
      else {
        setNewPlayerName("");
        setNewPlayerHcp("0");
        router.refresh();
      }
    });
  }

  async function updatePlayerHcp(id: string, hcp: number) {
    setError(null);
    startTransition(async () => {
      const supabase = createClient();
      const { error } = await supabase
        .from("players")
        .update({ course_handicap_9: hcp })
        .eq("id", id);
      if (error) setError(error.message);
      else router.refresh();
    });
  }

  async function deletePlayer(id: string) {
    if (!confirm("Delete this player? (will fail if they're on a team)")) return;
    startTransition(async () => {
      const supabase = createClient();
      const { error } = await supabase.from("players").delete().eq("id", id);
      if (error) setError(error.message);
      else router.refresh();
    });
  }

  async function addTeam() {
    if (!newTeamName.trim() || !p1 || !p2 || p1 === p2) {
      setError("Pick two distinct players and give the team a name.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const supabase = createClient();
      const { error } = await supabase.from("teams").insert({
        event_id: eventId,
        name: newTeamName.trim(),
        player1_id: p1,
        player2_id: p2,
      });
      if (error) setError(error.message);
      else {
        setNewTeamName("");
        setP1("");
        setP2("");
        router.refresh();
      }
    });
  }

  async function deleteTeam(id: string) {
    if (!confirm("Delete this team?")) return;
    startTransition(async () => {
      const supabase = createClient();
      const { error } = await supabase.from("teams").delete().eq("id", id);
      if (error) setError(error.message);
      else router.refresh();
    });
  }

  const playerById = new Map(players.map((p) => [p.id, p]));

  return (
    <section className="card p-4">
      <h2 className="font-semibold">Players &amp; Teams</h2>

      {error && (
        <div className="mt-2 rounded bg-red-50 p-2 text-sm text-red-700">{error}</div>
      )}

      <div className="mt-3 grid gap-6 md:grid-cols-2">
        <div>
          <h3 className="text-sm font-medium uppercase text-zinc-500">Players</h3>
          <div className="mt-2 grid gap-1">
            {players.map((p) => (
              <div key={p.id} className="flex items-center gap-2 rounded border px-2 py-1 text-sm">
                <div className="flex-1">{p.name}</div>
                <label className="text-xs text-zinc-500">9-hole hcp</label>
                <input
                  type="number"
                  step="0.1"
                  defaultValue={p.course_handicap_9}
                  className="input w-20"
                  onBlur={(e) => {
                    const v = parseFloat(e.target.value);
                    if (Number.isFinite(v) && v !== p.course_handicap_9) updatePlayerHcp(p.id, v);
                  }}
                />
                <button
                  className="btn btn-ghost text-red-600 hover:bg-red-50"
                  onClick={() => deletePlayer(p.id)}
                  title="Delete"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <div>
              <label className="text-xs text-zinc-500">Name</label>
              <input
                className="input"
                value={newPlayerName}
                onChange={(e) => setNewPlayerName(e.target.value)}
              />
            </div>
            <div>
              <label className="text-xs text-zinc-500">9-hole hcp</label>
              <input
                className="input w-20"
                type="number"
                step="0.1"
                value={newPlayerHcp}
                onChange={(e) => setNewPlayerHcp(e.target.value)}
              />
            </div>
            <button className="btn btn-primary" onClick={addPlayer} disabled={pending}>
              Add player
            </button>
          </div>
        </div>

        <div>
          <h3 className="text-sm font-medium uppercase text-zinc-500">Teams ({teams.length})</h3>
          <div className="mt-2 grid gap-1">
            {teams.map((t) => {
              const a = playerById.get(t.player1_id);
              const b = playerById.get(t.player2_id);
              return (
                <div key={t.id} className="flex items-center gap-2 rounded border px-2 py-1 text-sm">
                  <div className="flex-1">
                    <div className="font-medium">{t.name}</div>
                    <div className="text-xs text-zinc-500">
                      {a?.name ?? "?"} ({a?.course_handicap_9 ?? "?"}) ·{" "}
                      {b?.name ?? "?"} ({b?.course_handicap_9 ?? "?"})
                    </div>
                  </div>
                  <button
                    className="btn btn-ghost text-red-600 hover:bg-red-50"
                    onClick={() => deleteTeam(t.id)}
                    title="Delete"
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <div className="col-span-2">
              <label className="text-xs text-zinc-500">Team name</label>
              <input
                className="input"
                value={newTeamName}
                onChange={(e) => setNewTeamName(e.target.value)}
                placeholder="Smith / Jones"
              />
            </div>
            <div>
              <label className="text-xs text-zinc-500">Player 1</label>
              <select className="input" value={p1} onChange={(e) => setP1(e.target.value)}>
                <option value="">—</option>
                {players.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-zinc-500">Player 2</label>
              <select className="input" value={p2} onChange={(e) => setP2(e.target.value)}>
                <option value="">—</option>
                {players.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div className="col-span-2">
              <button className="btn btn-primary" onClick={addTeam} disabled={pending}>
                Add team
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

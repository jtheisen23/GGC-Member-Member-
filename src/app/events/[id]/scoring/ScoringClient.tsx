"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { RoundRow, ScoreRow, ROUND_FORMAT_LABEL } from "@/lib/types";

type Team = { id: string; name: string; p1Name: string; p2Name: string };

interface Props {
  eventId: string;
  eventName: string;
  rounds: RoundRow[];
  activeRoundId: string;
  teams: Team[];
  scores: ScoreRow[];
  userId: string;
}

export function ScoringClient({
  eventId,
  eventName,
  rounds,
  activeRoundId,
  teams,
  scores,
  userId,
}: Props) {
  const router = useRouter();
  const round = rounds.find((r) => r.id === activeRoundId)!;
  const usesPerPlayer = round.format === "best_ball" || round.format === "total_score";

  const [selectedTeamId, setSelectedTeamId] = useState<string>(teams[0]?.id ?? "");
  const team = teams.find((t) => t.id === selectedTeamId);

  // Build a quick map of existing scores for this team+round.
  const existing = useMemo(() => {
    const m = new Map<number, ScoreRow>();
    for (const s of scores) {
      if (s.team_id === selectedTeamId) m.set(s.hole, s);
    }
    return m;
  }, [scores, selectedTeamId]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href={`/events/${eventId}`} className="text-sm text-fairway-700 hover:underline">
            ← {eventName}
          </Link>
          <h1 className="text-xl font-semibold">Enter scores</h1>
        </div>
      </div>

      <div className="card p-3">
        <div className="flex flex-wrap items-center gap-2">
          {rounds.map((r) => (
            <Link
              key={r.id}
              href={`/events/${eventId}/scoring?round=${r.round_number}`}
              className={`btn ${r.id === activeRoundId ? "btn-primary" : "btn-secondary"}`}
            >
              R{r.round_number} · {ROUND_FORMAT_LABEL[r.format]}
            </Link>
          ))}
        </div>
      </div>

      <div className="card p-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
          <div>
            <label className="text-sm font-medium">Team</label>
            <select
              className="input mt-1"
              value={selectedTeamId}
              onChange={(e) => setSelectedTeamId(e.target.value)}
            >
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.p1Name} / {t.p2Name})
                </option>
              ))}
            </select>
          </div>
          <div className="text-sm text-zinc-500 sm:self-end sm:pb-2">
            {usesPerPlayer ? "Enter each player's gross per hole." : "Enter the team's gross per hole."}
          </div>
        </div>
      </div>

      {team && (
        <div className="card overflow-x-auto p-3">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-zinc-500">
                <th className="py-2 pr-2">Hole</th>
                <th className="py-2 pr-2">Par</th>
                <th className="py-2 pr-2">SI</th>
                {usesPerPlayer ? (
                  <>
                    <th className="py-2 pr-2">{team.p1Name}</th>
                    <th className="py-2 pr-2">{team.p2Name}</th>
                  </>
                ) : (
                  <th className="py-2 pr-2">Team strokes</th>
                )}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 9 }).map((_, i) => {
                const hole = i + 1;
                const row = existing.get(hole);
                return (
                  <HoleRow
                    key={hole}
                    roundId={round.id}
                    teamId={team.id}
                    hole={hole}
                    par={round.holes.par[i]}
                    si={round.holes.si[i]}
                    usesPerPlayer={usesPerPlayer}
                    initial={row}
                    userId={userId}
                    onSaved={() => router.refresh()}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function HoleRow({
  roundId,
  teamId,
  hole,
  par,
  si,
  usesPerPlayer,
  initial,
  userId,
  onSaved,
}: {
  roundId: string;
  teamId: string;
  hole: number;
  par: number;
  si: number;
  usesPerPlayer: boolean;
  initial?: ScoreRow;
  userId: string;
  onSaved: () => void;
}) {
  const [team, setTeam] = useState<string>(initial?.strokes?.toString() ?? "");
  const [p1, setP1] = useState<string>(initial?.player1_strokes?.toString() ?? "");
  const [p2, setP2] = useState<string>(initial?.player2_strokes?.toString() ?? "");
  const [saving, startSave] = useTransition();
  const [error, setError] = useState<string | null>(null);

  async function save(next: { team?: string; p1?: string; p2?: string }) {
    setError(null);
    const supabase = createClient();
    const payload: {
      round_id: string;
      team_id: string;
      hole: number;
      strokes: number | null;
      player1_strokes: number | null;
      player2_strokes: number | null;
      updated_by: string;
    } = {
      round_id: roundId,
      team_id: teamId,
      hole,
      strokes: parseOrNull(next.team ?? team),
      player1_strokes: parseOrNull(next.p1 ?? p1),
      player2_strokes: parseOrNull(next.p2 ?? p2),
      updated_by: userId,
    };
    const { error } = await supabase
      .from("scores")
      .upsert(payload, { onConflict: "round_id,team_id,hole" });
    if (error) setError(error.message);
    else onSaved();
  }

  return (
    <tr className="border-b last:border-0">
      <td className="py-2 pr-2 font-medium">{hole}</td>
      <td className="py-2 pr-2 text-zinc-500">{par}</td>
      <td className="py-2 pr-2 text-zinc-500">{si}</td>
      {usesPerPlayer ? (
        <>
          <td className="py-2 pr-2">
            <input
              className="input w-20"
              type="number"
              min={1}
              max={15}
              value={p1}
              onChange={(e) => {
                setP1(e.target.value);
              }}
              onBlur={() => startSave(() => save({ p1 }))}
              disabled={saving}
            />
          </td>
          <td className="py-2 pr-2">
            <input
              className="input w-20"
              type="number"
              min={1}
              max={15}
              value={p2}
              onChange={(e) => {
                setP2(e.target.value);
              }}
              onBlur={() => startSave(() => save({ p2 }))}
              disabled={saving}
            />
            {error && <div className="text-xs text-red-600">{error}</div>}
          </td>
        </>
      ) : (
        <td className="py-2 pr-2">
          <input
            className="input w-24"
            type="number"
            min={1}
            max={15}
            value={team}
            onChange={(e) => setTeam(e.target.value)}
            onBlur={() => startSave(() => save({ team }))}
            disabled={saving}
          />
          {error && <div className="text-xs text-red-600">{error}</div>}
        </td>
      )}
    </tr>
  );
}

function parseOrNull(v: string): number | null {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
}

// Server-side helper to load an event's full state in one go, then compute
// per-round standings + overall standings using the scoring engine.

import { createClient } from "@/lib/supabase/server";
import {
  RoundStanding,
  OverallStanding,
  rankOverall,
  rankRound,
  scoreRound,
  TeamForScoring,
} from "@/lib/scoring";
import {
  EventRow,
  PlayerRow,
  RoundRow,
  ScoreRow,
  TeamRow,
} from "@/lib/types";

export interface EventBundle {
  event: EventRow;
  players: PlayerRow[];
  teams: TeamRow[];
  rounds: RoundRow[];
  scores: ScoreRow[];
  standingsByRound: Record<string, RoundStanding[]>;
  overall: OverallStanding[];
}

export async function loadEvent(eventId: string): Promise<EventBundle | null> {
  const supabase = await createClient();

  const { data: event, error: eventErr } = await supabase
    .from("events")
    .select("*")
    .eq("id", eventId)
    .single();
  if (eventErr || !event) return null;

  const [{ data: players }, { data: teams }, { data: rounds }, { data: scores }] =
    await Promise.all([
      supabase.from("players").select("*").eq("event_id", eventId),
      supabase.from("teams").select("*").eq("event_id", eventId),
      supabase
        .from("rounds")
        .select("*")
        .eq("event_id", eventId)
        .order("round_number", { ascending: true }),
      supabase
        .from("scores")
        .select("*, rounds!inner(event_id)")
        .eq("rounds.event_id", eventId),
    ]);

  const ps = (players ?? []) as PlayerRow[];
  const ts = (teams ?? []) as TeamRow[];
  const rs = (rounds ?? []) as RoundRow[];
  const ss = (scores ?? []) as ScoreRow[];

  // Build the team objects the scoring engine wants.
  const playerById = new Map(ps.map((p) => [p.id, p]));
  const teamsForScoring: TeamForScoring[] = ts.map((t) => {
    const p1 = playerById.get(t.player1_id);
    const p2 = playerById.get(t.player2_id);
    return {
      id: t.id,
      name: t.name,
      player1: { id: p1?.id ?? "", name: p1?.name ?? "?", hcp9: p1?.course_handicap_9 ?? 0 },
      player2: { id: p2?.id ?? "", name: p2?.name ?? "?", hcp9: p2?.course_handicap_9 ?? 0 },
    };
  });

  // Score each round per team.
  const standingsByRound: Record<string, RoundStanding[]> = {};
  for (const round of rs) {
    const roundScores = ss.filter((s) => s.round_id === round.id);
    const perTeam = teamsForScoring.map((team) => {
      const teamScores = roundScores
        .filter((s) => s.team_id === team.id)
        .map((s) => ({
          hole: s.hole,
          strokes: s.strokes,
          player1_strokes: s.player1_strokes,
          player2_strokes: s.player2_strokes,
        }));
      return scoreRound(round.format, round.holes, team, teamScores);
    });
    standingsByRound[round.id] = rankRound(perTeam, round.status === "final");
  }

  const overall = rankOverall(
    rs.map((r) => ({
      roundNumber: r.round_number,
      standings: standingsByRound[r.id] ?? [],
    })),
    ts.map((t) => t.id),
  );

  return {
    event: event as EventRow,
    players: ps,
    teams: ts,
    rounds: rs,
    scores: ss,
    standingsByRound,
    overall,
  };
}

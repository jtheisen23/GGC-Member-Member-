// Scoring engine for the 4 round formats used in the GGC Member-Member.
//
// Rules (from the tournament sheet):
//   Round 1: Scramble. Handicap = (35% * low + 15% * high) * 50%. White Tees.
//   Round 2: Modified Alt Shot. Handicap = 50% of total team 9-hole hcp. Blue Tees.
//   Round 3: Partner's Best Ball. Handicap = 90% of each player's 9-hole hcp. White Tees.
//   Round 4: Total Score of Partners. Handicap = full 9-hole hcp each. Blue Tees.
//
// Everything is 9-hole. Stroke index runs 1..9 (1 = hardest hole).
// We round handicap allowances to the nearest whole stroke at the team level
// (best ball / total score are per-player and also rounded to nearest stroke).

export type RoundFormat =
  | "scramble"
  | "modified_alt_shot"
  | "best_ball"
  | "total_score";

export interface HoleData {
  par: number[]; // length 9
  si: number[]; // stroke index 1..9, length 9
}

export interface PlayerHcp {
  id: string;
  name: string;
  hcp9: number; // 9-hole course handicap
}

export interface TeamForScoring {
  id: string;
  name: string;
  player1: PlayerHcp;
  player2: PlayerHcp;
}

export interface HoleScoreInput {
  hole: number; // 1..9
  // For scramble / modified_alt_shot, only team strokes are needed.
  strokes?: number | null;
  // For best_ball / total_score we need each player's gross.
  player1_strokes?: number | null;
  player2_strokes?: number | null;
}

export interface RoundResult {
  teamId: string;
  // Net score for the round (lower is better).
  net: number;
  // Gross score for the round.
  gross: number;
  // Handicap strokes applied to this round.
  strokesReceived: number;
  // Per-hole net (NaN if not yet entered).
  perHoleNet: number[];
  // Per-hole gross.
  perHoleGross: number[];
  // How many holes are completed (have valid scores).
  holesComplete: number;
}

// ---- handicap allowance per format -----------------------------------------

function roundStrokes(x: number): number {
  // Standard golf convention: 0.5 rounds up.
  return Math.floor(x + 0.5);
}

export function teamStrokesForRound(
  format: RoundFormat,
  team: TeamForScoring,
): { team: number; player1: number; player2: number } {
  const a = team.player1.hcp9;
  const b = team.player2.hcp9;
  const low = Math.min(a, b);
  const high = Math.max(a, b);

  switch (format) {
    case "scramble": {
      // (35% low + 15% high) * 50%
      const raw = (0.35 * low + 0.15 * high) * 0.5;
      return { team: roundStrokes(raw), player1: 0, player2: 0 };
    }
    case "modified_alt_shot": {
      // 50% of total team 9-hole handicap
      const raw = 0.5 * (a + b);
      return { team: roundStrokes(raw), player1: 0, player2: 0 };
    }
    case "best_ball": {
      // 90% of each player's handicap
      return {
        team: 0,
        player1: roundStrokes(0.9 * a),
        player2: roundStrokes(0.9 * b),
      };
    }
    case "total_score": {
      // Full handicap each
      return { team: 0, player1: roundStrokes(a), player2: roundStrokes(b) };
    }
  }
}

// Distribute N strokes across 9 holes according to stroke index.
// e.g. 3 strokes -> 1 stroke on holes with SI 1, 2, 3.
// 12 strokes -> 2 strokes on holes SI 1-3, 1 stroke on holes SI 4-9.
function strokesByHole(strokes: number, si: number[]): number[] {
  const out = new Array(9).fill(0);
  if (strokes <= 0) return out;
  const full = Math.floor(strokes / 9);
  const extra = strokes - full * 9;
  for (let i = 0; i < 9; i++) {
    out[i] = full + (si[i] <= extra ? 1 : 0);
  }
  return out;
}

// ---- per-round scoring -----------------------------------------------------

export function scoreRound(
  format: RoundFormat,
  holes: HoleData,
  team: TeamForScoring,
  scores: HoleScoreInput[],
): RoundResult {
  const byHole = new Map<number, HoleScoreInput>();
  for (const s of scores) byHole.set(s.hole, s);

  const allowance = teamStrokesForRound(format, team);
  const teamStrokes = strokesByHole(allowance.team, holes.si);
  const p1Strokes = strokesByHole(allowance.player1, holes.si);
  const p2Strokes = strokesByHole(allowance.player2, holes.si);

  const perHoleGross: number[] = [];
  const perHoleNet: number[] = [];
  let holesComplete = 0;

  for (let i = 0; i < 9; i++) {
    const hole = i + 1;
    const s = byHole.get(hole);

    if (format === "scramble" || format === "modified_alt_shot") {
      const gross = s?.strokes ?? NaN;
      if (Number.isFinite(gross)) {
        const net = gross - teamStrokes[i];
        perHoleGross.push(gross);
        perHoleNet.push(net);
        holesComplete++;
      } else {
        perHoleGross.push(NaN);
        perHoleNet.push(NaN);
      }
    } else if (format === "best_ball") {
      // Each player plays own ball; team takes the better net per hole.
      const p1 = s?.player1_strokes ?? NaN;
      const p2 = s?.player2_strokes ?? NaN;
      const haveP1 = Number.isFinite(p1);
      const haveP2 = Number.isFinite(p2);
      if (haveP1 || haveP2) {
        const p1Net = haveP1 ? p1 - p1Strokes[i] : Number.POSITIVE_INFINITY;
        const p2Net = haveP2 ? p2 - p2Strokes[i] : Number.POSITIVE_INFINITY;
        const bestNet = Math.min(p1Net, p2Net);
        const bestGross = bestNet === p1Net ? p1 : p2;
        perHoleGross.push(bestGross);
        perHoleNet.push(bestNet);
        if (haveP1 && haveP2) holesComplete++;
      } else {
        perHoleGross.push(NaN);
        perHoleNet.push(NaN);
      }
    } else {
      // total_score: each player plays own ball; sum net strokes of both.
      const p1 = s?.player1_strokes ?? NaN;
      const p2 = s?.player2_strokes ?? NaN;
      if (Number.isFinite(p1) && Number.isFinite(p2)) {
        const p1Net = p1 - p1Strokes[i];
        const p2Net = p2 - p2Strokes[i];
        perHoleGross.push(p1 + p2);
        perHoleNet.push(p1Net + p2Net);
        holesComplete++;
      } else {
        perHoleGross.push(NaN);
        perHoleNet.push(NaN);
      }
    }
  }

  const sum = (arr: number[]) => arr.reduce((a, b) => (Number.isFinite(b) ? a + b : a), 0);

  return {
    teamId: team.id,
    gross: sum(perHoleGross),
    net: sum(perHoleNet),
    strokesReceived: allowance.team + allowance.player1 + allowance.player2,
    perHoleGross,
    perHoleNet,
    holesComplete,
  };
}

// ---- round-level standings & points ---------------------------------------

export interface RoundStanding {
  teamId: string;
  net: number;
  gross: number;
  holesComplete: number;
  // 1-based rank, ties share rank (1,1,3,…).
  rank: number;
  // Points awarded by the round. Winner = 4, second = 3, third = 2, rest = 1.
  // Ties share the average. Only awarded once round is final.
  points: number;
  isFinal: boolean;
}

/**
 * Rank teams within a round by net score (lower = better).
 *
 * Point system (per round): 4 / 3 / 2 / 1 for places 1..4, all others get 1.
 * Ties split the points evenly across the tied positions.
 * Only "final" rounds award points; in-progress rounds report `points = 0`
 * and `isFinal = false` so the UI can show projected vs. earned points.
 */
export function rankRound(
  results: RoundResult[],
  isFinal: boolean,
): RoundStanding[] {
  // Only teams with at least one hole scored are ranked. Empty teams sit at
  // the bottom with rank = total + 1 so they don't displace ranked teams.
  const scored = [...results].sort((a, b) => {
    if (a.holesComplete === 0 && b.holesComplete === 0) return 0;
    if (a.holesComplete === 0) return 1;
    if (b.holesComplete === 0) return -1;
    return a.net - b.net;
  });

  const standings: RoundStanding[] = [];
  let prevNet = Number.NaN;
  let prevRank = 0;
  scored.forEach((r, idx) => {
    let rank: number;
    if (r.holesComplete === 0) {
      rank = scored.length;
    } else if (r.net === prevNet) {
      rank = prevRank;
    } else {
      rank = idx + 1;
      prevNet = r.net;
      prevRank = rank;
    }
    standings.push({
      teamId: r.teamId,
      net: r.net,
      gross: r.gross,
      holesComplete: r.holesComplete,
      rank,
      points: 0,
      isFinal,
    });
  });

  if (isFinal) {
    // Award points: 4/3/2/1, tied positions split.
    // pointsForPlace(1)=4, (2)=3, (3)=2, (>=4)=1
    const pointsForPlace = (place: number) =>
      place === 1 ? 4 : place === 2 ? 3 : place === 3 ? 2 : 1;

    // Group by rank.
    const byRank = new Map<number, RoundStanding[]>();
    for (const s of standings) {
      if (s.holesComplete === 0) continue;
      const arr = byRank.get(s.rank) ?? [];
      arr.push(s);
      byRank.set(s.rank, arr);
    }
    for (const [rank, group] of byRank) {
      // Sum the points for the positions this group occupies (rank..rank+n-1)
      let total = 0;
      for (let p = rank; p < rank + group.length; p++) total += pointsForPlace(p);
      const share = total / group.length;
      for (const s of group) s.points = share;
    }
  }

  return standings;
}

// ---- overall (event) standings --------------------------------------------

export interface OverallStanding {
  teamId: string;
  totalPoints: number;
  totalNet: number; // tiebreaker: cumulative net (lower is better)
  rank: number;
  pointsByRound: Record<number, number>;
}

export function rankOverall(
  perRound: Array<{ roundNumber: number; standings: RoundStanding[] }>,
  allTeamIds: string[],
): OverallStanding[] {
  const pointsByTeam = new Map<string, OverallStanding>();
  for (const id of allTeamIds) {
    pointsByTeam.set(id, {
      teamId: id,
      totalPoints: 0,
      totalNet: 0,
      rank: 0,
      pointsByRound: {},
    });
  }
  for (const { roundNumber, standings } of perRound) {
    for (const s of standings) {
      const t = pointsByTeam.get(s.teamId);
      if (!t) continue;
      t.totalPoints += s.points;
      t.totalNet += s.net;
      t.pointsByRound[roundNumber] = s.points;
    }
  }
  const sorted = [...pointsByTeam.values()].sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    return a.totalNet - b.totalNet; // lower net wins tiebreak
  });
  let prevPts = NaN;
  let prevNet = NaN;
  let prevRank = 0;
  sorted.forEach((t, i) => {
    if (t.totalPoints === prevPts && t.totalNet === prevNet) {
      t.rank = prevRank;
    } else {
      t.rank = i + 1;
      prevPts = t.totalPoints;
      prevNet = t.totalNet;
      prevRank = t.rank;
    }
  });
  return sorted;
}

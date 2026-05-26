// Hand-written DB row types. Mirror supabase/migrations/0001_init.sql.
// When we add a new column, update here.

export type EventStatus = "setup" | "open" | "live" | "final" | "cancelled";
export type RoundStatus = "pending" | "live" | "final";
export type MarketStatus = "open" | "closed" | "settled" | "void";
export type MarketType = "overall_winner" | "round_winner" | "head_to_head" | "top_three";
export type BetStatus = "pending" | "won" | "lost" | "void";

export interface Profile {
  id: string;
  email: string;
  display_name: string | null;
  is_admin: boolean;
  created_at: string;
}

export interface EventRow {
  id: string;
  name: string;
  date: string | null;
  status: EventStatus;
  created_by: string | null;
  created_at: string;
}

export interface PlayerRow {
  id: string;
  event_id: string;
  name: string;
  course_handicap_9: number;
}

export interface TeamRow {
  id: string;
  event_id: string;
  name: string;
  player1_id: string;
  player2_id: string;
}

export interface RoundRow {
  id: string;
  event_id: string;
  round_number: number;
  format: "scramble" | "modified_alt_shot" | "best_ball" | "total_score";
  tees: "white" | "blue" | "red" | "gold" | "black";
  holes: { par: number[]; si: number[] };
  status: RoundStatus;
  locked_at: string | null;
}

export interface ScoreRow {
  id: string;
  round_id: string;
  team_id: string;
  hole: number;
  strokes: number | null;
  player1_strokes: number | null;
  player2_strokes: number | null;
  updated_at: string;
}

export interface BetMarketRow {
  id: string;
  event_id: string;
  market_type: MarketType;
  round_id: string | null;
  name: string;
  status: MarketStatus;
  winning_option_ids: string[];
  total_pool_cents: number;
  rake_bps: number;
  opens_at: string | null;
  closes_at: string | null;
  settled_at: string | null;
}

export interface BetOptionRow {
  id: string;
  market_id: string;
  team_id: string | null;
  label: string;
  pool_cents: number;
}

export interface BetRow {
  id: string;
  user_id: string;
  market_id: string;
  option_id: string;
  amount_cents: number;
  pool_at_bet_cents: number;
  option_pool_at_bet_cents: number;
  status: BetStatus;
  payout_cents: number | null;
  placed_at: string;
  settled_at: string | null;
}

// ---- format display helpers ----------------------------------------------

export const ROUND_FORMAT_LABEL: Record<RoundRow["format"], string> = {
  scramble: "Scramble",
  modified_alt_shot: "Modified Alt Shot",
  best_ball: "Partner's Best Ball",
  total_score: "Total Score of Partners",
};

export const ROUND_FORMAT_HCP: Record<RoundRow["format"], string> = {
  scramble: "(35% low + 15% high) × 50%",
  modified_alt_shot: "50% of team total",
  best_ball: "90% each player",
  total_score: "Full handicap each",
};

export const DEFAULT_ROUND_CONFIG: Array<
  Pick<RoundRow, "round_number" | "format" | "tees">
> = [
  { round_number: 1, format: "scramble", tees: "white" },
  { round_number: 2, format: "modified_alt_shot", tees: "blue" },
  { round_number: 3, format: "best_ball", tees: "white" },
  { round_number: 4, format: "total_score", tees: "blue" },
];

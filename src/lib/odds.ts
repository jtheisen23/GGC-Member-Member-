// Pari-mutuel odds engine.
//
// Each market has a total pool. Each option (team) has its own sub-pool.
// If option X wins, the option-pool gets the entire market pool back,
// minus the rake. Each winning bet's payout = (their stake / option's pool)
// * the distributable pool.
//
// Decimal odds for an option = distributablePool / optionPool
//                            = (totalPool * (1 - rake)) / optionPool
//
// Edge cases:
//   - If no one has bet on an option, its odds are "infinite" — but we show
//     a hypothetical "if you put $1 here" payout: (totalPool + 1) / 1.
//   - If only one option has bets and it wins, payouts == stakes (no profit).
//   - If the winning option got 0 bets, the market voids (all stakes returned).

export interface OddsOption {
  optionId: string;
  poolCents: number;
}

export interface OddsSnapshot {
  optionId: string;
  // Decimal odds: a $1 bet returns $X (including stake) if this option wins.
  decimal: number;
  // American odds, e.g. +150 or -200.
  american: number;
  // Implied probability from the pari-mutuel pool.
  impliedProbability: number;
  // Hypothetical payout on a $10 bet (in cents) given current pools.
  // Useful for quick UI display.
  payoutOnTenDollarsCents: number;
  // What share of the market pool is on this option (0..1).
  poolShare: number;
}

export function computeOdds(
  options: OddsOption[],
  totalPoolCents: number,
  rakeBps: number = 0,
): OddsSnapshot[] {
  const rake = Math.max(0, Math.min(rakeBps, 10000)) / 10000;
  const distributable = totalPoolCents * (1 - rake);

  return options.map((o) => {
    // For the option's own bettors, the distributable pool gets split among
    // their option-pool dollars. A $1 bet on this option recovers (own $ +
    // share of the others' pool).
    let decimal: number;
    let payoutOnTen: number;
    if (o.poolCents === 0) {
      // Hypothetical: if you were the only bettor of $10, you'd "win" the
      // distributable + your $10 back. Show that as the indicative payout.
      const hypoOptionPool = 1000; // $10 in cents
      const hypoTotal = totalPoolCents + hypoOptionPool;
      const hypoDistributable = hypoTotal * (1 - rake);
      decimal = hypoDistributable / hypoOptionPool;
      payoutOnTen = Math.floor((hypoDistributable * hypoOptionPool) / hypoOptionPool);
    } else {
      decimal = distributable / o.poolCents;
      payoutOnTen = Math.floor((1000 * distributable) / o.poolCents);
    }

    // American odds: +X = profit on 100 stake; -X = stake to win 100.
    let american: number;
    if (decimal >= 2) {
      american = Math.round((decimal - 1) * 100);
    } else if (decimal > 1) {
      american = -Math.round(100 / (decimal - 1));
    } else {
      american = 0;
    }

    const implied = 1 / decimal;
    const share = totalPoolCents > 0 ? o.poolCents / totalPoolCents : 0;

    return {
      optionId: o.optionId,
      decimal,
      american,
      impliedProbability: implied,
      payoutOnTenDollarsCents: payoutOnTen,
      poolShare: share,
    };
  });
}

/**
 * Settle a market with one or more winning options.
 *
 * Inputs: per-bet stakes, the winning option ids, total pool, rake bps.
 * Output: each bet's payout (in cents). Losing bets get 0.
 *
 * If `winningOptionIds` has multiple entries (e.g. top-3 finish), the
 * distributable pool is split *equally between the winning options*, then
 * each option's slice is distributed pro-rata to its bettors. This matches
 * how multi-winner pari-mutuel pools typically work.
 *
 * If no one bet on any winning option, the market is voided: every bet
 * (winning side empty or not) gets stake refunded. Caller can detect this
 * by checking the returned `voided` flag.
 */
export interface BetForSettlement {
  betId: string;
  optionId: string;
  amountCents: number;
}

export interface SettlementResult {
  voided: boolean;
  payouts: Array<{ betId: string; payoutCents: number; status: "won" | "lost" | "void" }>;
}

export function settleMarket(
  bets: BetForSettlement[],
  winningOptionIds: string[],
  rakeBps: number = 0,
): SettlementResult {
  const totalPool = bets.reduce((s, b) => s + b.amountCents, 0);
  const rake = Math.max(0, Math.min(rakeBps, 10000)) / 10000;
  const distributable = Math.floor(totalPool * (1 - rake));

  const winSet = new Set(winningOptionIds);
  const winningBets = bets.filter((b) => winSet.has(b.optionId));

  if (winningBets.length === 0) {
    // Refund everyone.
    return {
      voided: true,
      payouts: bets.map((b) => ({
        betId: b.betId,
        payoutCents: b.amountCents,
        status: "void" as const,
      })),
    };
  }

  // Per-option slice of the distributable pool.
  const optionShare = Math.floor(distributable / winningOptionIds.length);
  // Per-option total stake (for pro-rata).
  const stakeByOption = new Map<string, number>();
  for (const b of winningBets) {
    stakeByOption.set(b.optionId, (stakeByOption.get(b.optionId) ?? 0) + b.amountCents);
  }

  const payouts = bets.map((b) => {
    if (!winSet.has(b.optionId)) {
      return { betId: b.betId, payoutCents: 0, status: "lost" as const };
    }
    const optionStake = stakeByOption.get(b.optionId) ?? 0;
    // Pro-rata: your share = (your stake / option stake) * optionShare.
    const payout =
      optionStake === 0 ? 0 : Math.floor((b.amountCents * optionShare) / optionStake);
    return { betId: b.betId, payoutCents: payout, status: "won" as const };
  });

  return { voided: false, payouts };
}

// ---- formatting helpers ---------------------------------------------------

export function formatCents(cents: number): string {
  const dollars = cents / 100;
  return dollars.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

export function formatAmerican(american: number): string {
  if (!Number.isFinite(american) || american === 0) return "—";
  return american > 0 ? `+${american}` : `${american}`;
}

export function formatDecimal(decimal: number): string {
  if (!Number.isFinite(decimal)) return "—";
  return decimal.toFixed(2);
}

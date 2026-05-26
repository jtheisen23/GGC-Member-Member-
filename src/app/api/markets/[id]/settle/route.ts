import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { settleMarket } from "@/lib/odds";

const Body = z.object({
  winning_option_ids: z.array(z.string().uuid()),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: marketId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { data: profile } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .single();
  if (!profile?.is_admin) {
    return NextResponse.json({ error: "Admins only" }, { status: 403 });
  }

  let parsed;
  try {
    parsed = Body.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Bad input" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: market, error: mErr } = await admin
    .from("bet_markets")
    .select("*")
    .eq("id", marketId)
    .single();
  if (mErr || !market) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (market.status === "settled") {
    return NextResponse.json({ error: "Already settled" }, { status: 409 });
  }

  const { data: bets, error: bErr } = await admin
    .from("bets")
    .select("id, option_id, amount_cents")
    .eq("market_id", marketId);
  if (bErr) return NextResponse.json({ error: bErr.message }, { status: 500 });

  const { payouts, voided } = settleMarket(
    (bets ?? []).map((b) => ({
      betId: b.id,
      optionId: b.option_id,
      amountCents: b.amount_cents,
    })),
    parsed.winning_option_ids,
    market.rake_bps,
  );

  // Update each bet row with payout + status.
  const now = new Date().toISOString();
  // Batch updates per status for fewer round trips.
  for (const p of payouts) {
    await admin
      .from("bets")
      .update({
        status: p.status,
        payout_cents: p.payoutCents,
        settled_at: now,
      })
      .eq("id", p.betId);
  }

  await admin
    .from("bet_markets")
    .update({
      status: voided ? "void" : "settled",
      winning_option_ids: parsed.winning_option_ids,
      settled_at: now,
    })
    .eq("id", marketId);

  return NextResponse.json({ ok: true, voided, settled_count: payouts.length });
}

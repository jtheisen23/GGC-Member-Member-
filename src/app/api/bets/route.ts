import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const Body = z.object({
  option_id: z.string().uuid(),
  amount_cents: z.number().int().min(100).max(100_000_00),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  let parsed;
  try {
    parsed = Body.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Bad input" }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("place_bet", {
    p_option_id: parsed.option_id,
    p_amount_cents: parsed.amount_cents,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true, bet_id: data });
}

# GGC Member-Member

Live scoring and pari-mutuel betting for the four-round member-member
tournament at the golf club.

- **Stack:** Next.js 15 (App Router) · TypeScript · Tailwind · Supabase (Postgres + Auth + Realtime)
- **Hosting (all free):** Vercel + Supabase free tier
- **Auth:** Magic-link email (no passwords)
- **Bets settle offline** — the app tracks who owes whom; pay each other on Venmo / cash

## What this app does

- Run a 4-round tournament (Scramble · Modified Alt Shot · Best Ball · Total Score)
- Apply the correct handicap formula automatically per round
- Calculate per-hole net, round standings, points (4/3/2/1), and overall standings
- Let any signed-in user wager on:
  - Overall tournament winner
  - Each individual round winner
  - Head-to-head matchups (overall or per-round)
  - Top-3 finish
- Show live pari-mutuel odds that shift as money moves into each team
- Settle markets with one click using the live standings

## Setup (one-time, ~10 min)

### 1. Create a Supabase project

1. Go to https://supabase.com → New project (free tier is fine).
2. From **Project Settings → API**, copy:
   - `Project URL`
   - `anon` (public) key
   - `service_role` (secret) key
3. From **SQL Editor**, paste & run all of `supabase/migrations/0001_init.sql`.

### 2. Configure auth redirect

In Supabase **Authentication → URL Configuration**, add your site URL
(e.g. `http://localhost:3000`, plus your Vercel URL when deployed)
to the **Redirect URLs** list. Specifically add `<site>/auth/callback`.

### 3. Local env

```bash
cp .env.example .env.local
# fill in the 3 supabase values and your admin email(s)
npm install
npm run dev
```

Open http://localhost:3000, click **Sign in**, enter the email listed in
`ADMIN_EMAILS`, and follow the magic link. After your first sign-in
you'll see the **Admin** tab.

### 4. Run an event

1. **Admin → New event** → name + date. The 4 rounds auto-create.
2. **Players & Teams** — add each player with their 9-hole course
   handicap, then build the 2-man teams.
3. **Round configuration** — set hole pars and stroke indexes for each
   round (defaults to par 4s with SI 1-9, but change to your actual
   course).
4. **Betting markets** — create the markets you want bettors to wager on
   (one-click for Overall, Top-3, each Round winner; pick teams for H2H).
5. Send everyone the event URL. They sign in, hit **Bet**, and wager.
6. During play, anyone can enter scores on the **Enter scores** screen
   (admins can override). The leaderboard updates live for all viewers.
7. After each round, in the admin event page, mark the round **final**
   so points are awarded.
8. **Settle** each market after its target outcome is known. Settling
   computes payouts via the pari-mutuel pool and marks bets won/lost.
   The **My bets** page shows each user what they owe / are owed.

## Deploying to Vercel

1. Push this repo to GitHub.
2. https://vercel.com → New project → import the repo.
3. Add the same 4 env vars from `.env.example` in Vercel project settings.
4. Add your Vercel URL (e.g. `https://ggc-member-member.vercel.app/auth/callback`)
   to Supabase **Authentication → URL Configuration → Redirect URLs**.
5. Deploy.

## Scoring rules (encoded in `src/lib/scoring.ts`)

| Round | Format | Handicap allowance | Tees |
|---|---|---|---|
| 1 | Scramble | (35% low + 15% high) × 50% | White |
| 2 | Modified Alt Shot | 50% of team total | Blue |
| 3 | Partner's Best Ball | 90% each player | White |
| 4 | Total Score of Partners | Full 9-hole each | Blue |

Strokes are distributed by stroke index (1 = hardest). Points per
round: 4 / 3 / 2 / 1 for places 1–4, all others get 1; ties share the
total points for their positions.

## Betting math (`src/lib/odds.ts`)

Pari-mutuel: total pool ÷ winning option's pool = decimal odds (×stake = payout).
Optional `rake_bps` per market (default 0). Settlement is pro-rata:
your share of the winning pool = your stake / (sum of stakes on the
winning option). Top-3 markets split the distributable pool equally
across the 3 winning options.

## Notes / caveats

- This is for fun, not real-money sports betting. Real-money sports
  betting has serious legal/licensing requirements in most US states.
- The "bets settle offline" model means the app is a ledger, not a
  payment processor — settle on Venmo / cash.
- All RLS policies allow public read; only admins can edit events /
  teams / rounds / markets. Users can only insert their own bets.

# Levelia Focus

Gamified Daily Organizer, Study Hub, Weekly RPG Arena, and Live Leaderboard built with **Next.js 16**, **Tailwind CSS v4**, **Lucide Icons**, and **Supabase**.

## Features
- **RPG Progression Engine:** Flat `10 EXP = 1 Level` up to Lv. 100 (`Boost +1` prestige), 2x Weekly Season EXP, global `100 General EXP / day` cap, and customizable Focus (`10–120m`) & Break (`5–60m`) Pomodoro timer with minute banking.
- **Interactive Study Hub:** Custom folders, strict JSON import (`mcq` & `study` packs), AI Adjust Prompt generator, Today's Target tracking, and automatic `0–5★` EXP syncing.
- **Season Crates & Exclusive Trios:** Normal & Golden Milestone crates (Lv. 25, 50, 75, 100) plus 4 crate-exclusive cosmetic trios (*Owner*, *Admin*, *Promoter*, and evolving *Top 3 Season Tier I–IV*).
- **Cloud Sync & Live Rankings:** Username + Password Supabase Auth, `reset_nonce` server-authoritative sync, Owner-only Management Panel, and installable PWA support (Android & iOS).

## Setup
1. Copy `.env.local.example` to `.env.local` and configure:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
2. Run `supabase/schema.sql` in the Supabase SQL Editor.
3. Disable **Confirm email** in **Authentication → Providers → Email** for instant Username + Password sign-up.
4. Install and run locally:
   ```bash
   npm install
   npm run dev
   ```

## Deployment (Cloudflare Pages)
Levelia Focus builds as a static export (`output: "export"`) for **Cloudflare Pages** (`https://levelia-focus.pages.dev`).
- **Project name:** `levelia-focus`
- **Build command:** `npm run build` (or `npm run build:cf`)
- **Build output directory:** `out`
- **Environment variables:** Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NODE_VERSION=24` in the Cloudflare Pages project settings. The flashcard scheduler requires Node.js 24 or later at build time.
- **Direct deploy via Wrangler:** `npm run deploy:cf`

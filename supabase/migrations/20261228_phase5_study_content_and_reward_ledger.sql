-- ============================================================================
-- Phase 5 Proposed Migration (REVIEWABLE ARTIFACT — DO NOT AUTO-EXECUTE)
-- File: 20261228_phase5_study_content_and_reward_ledger.sql
--
-- Purpose:
--   Optional additive server-side tables to support:
--     1) Cross-device sync of large Study/MCQ JSON bodies outside user_saves
--        (so user_saves.study_hub_state can stay metadata-only when libraries
--        grow to 100–500+ materials).
--     2) Server-authoritative Study Focus Points idempotency ledger
--        (preventing client-side tampering or duplicate reward claims across
--        devices, resets, re-imports, and browser tabs).
--
-- Compatibility Note:
--   The Phase 5 web client works immediately TODAY using local IndexedDB
--   (`levelia_study_content_v1`) + backward-compatible `user_saves` JSONB
--   (`study_hub_state` and `game_state.studyRewardRegistry`). Nothing in
--   the client breaks if this migration is not yet applied.
-- ============================================================================

create table if not exists public.study_material_bodies (
  user_id uuid not null references auth.users (id) on delete cascade,
  file_id text not null,
  material_type text not null check (material_type in ('study', 'mcq')),
  content_hash text not null,
  payload jsonb not null,
  byte_size integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, file_id)
);

create index if not exists idx_study_material_bodies_hash
  on public.study_material_bodies (user_id, content_hash);

alter table public.study_material_bodies enable row level security;

create policy "Users can read own study material bodies"
  on public.study_material_bodies for select
  using (auth.uid() = user_id);

create policy "Users can upsert own study material bodies"
  on public.study_material_bodies for insert
  with check (auth.uid() = user_id);

create policy "Users can update own study material bodies"
  on public.study_material_bodies for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own study material bodies"
  on public.study_material_bodies for delete
  using (auth.uid() = user_id);

-- ── Optional Server-Authoritative Study Reward Idempotency Ledger ────────────
create table if not exists public.study_reward_ledger (
  user_id uuid not null references auth.users (id) on delete cascade,
  reward_kind text not null check (reward_kind in ('planning', 'completion', 'effort_unit')),
  identity_hash text not null,
  study_date_key text not null,
  points_awarded integer not null default 0 check (points_awarded >= 0),
  created_at timestamptz not null default now(),
  primary key (user_id, reward_kind, identity_hash)
);

create index if not exists idx_study_reward_ledger_daily
  on public.study_reward_ledger (user_id, study_date_key, reward_kind);

alter table public.study_reward_ledger enable row level security;

create policy "Users can read own study reward ledger"
  on public.study_reward_ledger for select
  using (auth.uid() = user_id);
-- Note: Writes to study_reward_ledger should be performed strictly via a
-- security-definer RPC in a future server-authoritative phase.

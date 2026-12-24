# Levelia Focus extension guide

## State and storage ownership

- Start a feature in the owning store. Keep view state local and add typed, backward-compatible save fields with explicit defaults. Preserve zero, legacy fields and stable IDs. Test a previous save, offline edit, reload, conflicting update and failed write before adding a new storage key.
- AuthProvider controls user transitions. GameProvider owns RPG actions. StudyHubProvider owns library metadata. Use the adapters in `src/lib/storage.ts` for guest and user buckets. Keep owner checks across awaits and preserve unsynced saves on logout. CloudSyncBridge coordinates replay and `sync-merge.ts` defines conflict handling. Extend both merge and recovery tests for new persisted fields.
- Study bodies live in IndexedDB through `study-content-db.ts` and sync through `study-content-sync.ts`. Validate imports and reads, verify writes before publishing metadata and preserve a retry path. Keep sample content isolated.
- PomodoroTimer owns the live session and subscriptions. `timer-persistence.ts` owns deadlines and pause math. Use elapsed wall time, the existing 30-second Deep Focus return rule and one completion per session ID. Remove timers, events, late native handles and owned channels on teardown.

## Changing behavior

| Change | Contract | Local regression suites |
| --- | --- | --- |
| Features and saves | Route writes through store actions, include owner isolation, migration and merge semantics, handle storage failure without resetting unrelated state | lifecycle, guest-import, sync, p0-auth, email-verification |
| Rewards | Calculate XP and streaks in `rpg-engine.ts`, points and ledgers in `focus-points.ts`. Apply once, keep reversal and high-water rules, costs, fractional stars, rounding and caps. Use local calendar days and UTC season periods. Check duplicates, midnight, clock drift, zero and invalid numbers | clock, timer-persistence, progression-fp, study-group, sync |
| Study blocks | Extend types, prompts, `study-validation.ts`, adapters and renderer together. Validate nested values and legacy shapes. Render literal text, preserve PDF references and check reader and MCQ retry, scoring and offline round trips | study-import, lifecycle, runtime |
| Language and tours | Add matching typed EN/AR keys and interpolation in `i18n.ts` or the owning tour dictionary. Keep stable `data-tutorial-id` anchors on interactive targets. Update LiveTour, Journey, tour chapters and sample steps together. Check RTL, back, pause, replay and no sample rewards | journey, study-import, runtime plus browser walkthrough |
| Backend | Add a unique real UTC timestamped migration after its prerequisites. Preserve applied history, RLS, explicit grants and idempotent receipts. Test fresh and upgrade paths and retry after rollback. Resolve the ordering issue in BACKEND-CONTRACTS.md before release | backend, journey-db, account |
| Distribution | Verify the gated static export and Pages rules separately from Functions. Match Capacitor webDir, check generated destinations before sync and validate release and debug variants separately | app-version, runtime plus device checks |

Suite names map to `verify-<name>.cjs`. Use `node --test` for clock, lifecycle, runtime and study-import and `node` for the other scripts. Use installed tools only. Validate TypeScript and run the normal build on clean inputs. Synthetic checks do not establish device, provider or deployed behavior.

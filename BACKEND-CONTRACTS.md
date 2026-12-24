# Backend contracts and release review

## Ordering and prerequisites

The unique version 20261224173212 came from PowerShell UTC. It sorts before the required 20270101000100 account erasure migration. Earlier history also contains repeated eight-digit prefixes and non-calendar identifiers. **Block automatic replay and deployment until release engineering reconciles ordering.** Keep applied versions intact. If still unshipped, assign a new, genuinely later UTC version when available, update the fixture lookup and recheck uniqueness and order. Never backdate or mark an unapplied change as applied.

Require the reviewed schema baseline through account erasure, including the three permissive save policies, profile guard trigger, profile display name, store order columns through Prestige, rewards and study tables, group policies, journey receipts and Auth and Storage integration. This change assumes a trusted migration owner with table-owner access for the shared projection and privileged routines. Preserve Supabase service grants. Verify the configured owner UID already has its assigned role. New registrations always start as users. A trusted administrator must provision the first owner by verified UID on a fresh installation.

Before release, review schema-only definitions, role memberships, grants, column privileges and policy names. Capture them for rollback. Confirm an aggregate duplicate check grouped by user across the two First Trial gift keys yields zero duplicate groups. Existing duplicates stop the unique index build and roll back the transaction. Refer them for product review without deleting gifts. Schedule the index build for a write maintenance window.

Apply SQL before the account function, then release the client. Keep the existing account entrypoint and gateway setting for anonymous login and reset. Protected actions verify the bearer through Auth and reauthenticate the returned user. Require the existing server-only service configuration, SDK, receipt bucket, redirect allowlist and reviewed erasure inventory. The client needs access to the authenticated leaderboard RPC and its read-only profile view. Check any external consumers of unrestricted profile rows before rollout.

## Expected behavior and assumptions

- Authenticated users read, insert and update their own saves. Existing owner management RPCs remain separate. Anonymous access to app and store settings stays public. Study group lobbies, running membership and host control retain their own policies.
- Public means signed-in players. The shared view and three boards expose display names, usernames, IDs, progression and period fields, cosmetics, role and badges, and update time. Nullable names and cosmetics stay nullable. Caller can be null. Detailed profiles include the reset counter only for self and the assigned owner. Owner order email stays present as null. No generated database type file was found. The contracts follow the storage and game types and UI callers.
- Journey receipts retain the unique user and event key. Retry returns the original outcome. The save lock, receipt and payout share a transaction. Study pays 50 FP and verified recovery pays five one-star crates. Imported payouts stay recorded. First Trial offers one of two alternative gifts per user. Other inbox gifts and repeatable rewards keep their existing rules.
- The account handler accepts at most 8192 body bytes, 1024 password characters, 254 identifier characters and 64 confirmation characters. An optional legacy account ID is ignored. Plans over 1000 receipts or with invalid paths require review before freezing saves. SQL limits each path to 1024 bytes. Storage batches contain at most 100 paths.
- Product questions remain about first-owner provisioning, external profile readers, and whether unusually large receipt histories need a paginated erasure process. Confirm these defaults before release.

## Local verification

Run `node verify-backend.cjs` with the installed PGlite package. It uses an isolated in-memory database, synthetic roles and selected historical definitions, removes outer transaction wrappers and always rolls back. Expect owner save/load, restricted grants, shared DTOs, owner tools, group join/start, rollback on failed reward persistence, retry, and bounded erasure to pass. This single connection cannot simulate independent concurrent sessions. Run `node verify-account.cjs` for the actual handler with mocked services, including invalid JSON, oversized input, malformed provider results, neutral reset and partial deletion. Check client lifecycle, journey, guest import, verification, study groups and TypeScript separately. No hosted database, real provider or Deno deployment is exercised.

## Reviewed rollback

1. For an unshipped commit, revert the session commit on its branch and rerun the previous checks. No database action is needed.
2. After application, a Git revert cannot reverse SQL. Pause affected writes and deletion requests. Review any partial erasures independently. Restore the previous compatible Edge and client releases together with a reviewed compensating migration using a new real version.
3. Restore prior routine definitions and grants from the captured baseline for the profile guard, owner badges and orders, leaderboard, journey, gift, erasure and group helpers. Preserve private ACLs and safe projections. If compatibility requires changing the restrictive policies, use ALTER POLICY with reviewed predicates in the same transaction as the replacement controls. Revoke client access to retired projections and helpers once consumers have moved. Keep the uniqueness index, receipts, saves and gifts intact. Exact removal of additive objects requires separate approval.
4. Recheck grants, DTOs, owner operations and claim retries in the disposable fixture before release. Never replay payouts or reapply historical migrations as a rollback. Code rollback cannot restore previously erased files or accounts.

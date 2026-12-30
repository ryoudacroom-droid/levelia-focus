# Levelia Focus 1.4.0 · Oasis Combat

This branch is a candidate. Keep production on the last verified deployment until
the database rollout is approved and verified. Pushing to main can also replace
the public Android APK. Review the delivery paths separately before merging.

## Server rollout

1. Check the deployed schema against the repository, including the backend
   contracts, cooldown columns, group membership, store settings and review
   fields. Historical files share date prefixes. Do not replay the entire
   migration directory blindly.
2. Take a restorable database backup and rehearse recovery in a separate
   environment. Reconcile historical claims with independently verified orders,
   gifts and server records. Local balances and saves cannot establish payment.
   The client pauses avatar purchases with Focus Points pending a verified debit.
3. In isolated staging, apply the leaderboard appearance, verified avatars and
   avatar access migrations in order (20270103, 20270104, 20270105). Restrict
   traffic until all three succeed. Check prior and current clients with real
   staging Auth, separate accounts, RLS, gifts, purchases, reversals, role and
   policy changes, old room portraits, offline recovery and account deletion.
   A reversed order revokes its own evidence. Other refunds require an explicit
   server-side revocation of the matching grant. Keep review and audit records.
4. Present the results and risks for separate production database approval.
   Recheck the backup, apply only reviewed migrations, verify RPC availability
   and reconcile grants before releasing the client. Never roll back live user
   data automatically.

## Web and Android

Use Node 24. Run TypeScript, ESLint with zero warnings, the verify scripts,
`npm run build` and Capacitor sync. Check the signed release APK and bundle,
the prior APK certificate, the update path, storage and physical device behavior.
Keep the Android announcement on 1.3.6 until the signed 1.4.0 asset is public
and verified. Then update the announcement and its release test together.

Deploy the approved export to the existing Pages project. Verify the version in
Settings, all six models, offline reload and the worker transition after closing
old tabs. If a critical regression appears, restore the prior Pages deployment
and verify the previous HTML, assets and account flows. An installed worker
requires a valid replacement at /sw.js even when the earlier export lacks one.
Replace only the Levelia shell cache and preserve IndexedDB and local storage.

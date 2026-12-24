# Local runtime checks for Levelia Focus 1.3.2 (Android versionCode 8)

## Configuration

Next 16.5.3 exports to `out` with extensionless navigation. The Pages build runs the export and version gate. Capacitor bundles the same directory. Next server headers do not run in this mode. The static Pages rules come from `public/_headers`. No tracked Pages Functions, worker entry, route overrides or redirects were found. A Function must set its own response headers. Capacitor’s local server and any remote edge configuration require independent verification.

The release overlay disables cleartext traffic (`android:usesCleartextTraffic="false"`) and `android/app/build.gradle` sets `debuggable false` on `buildTypes.release` (avoiding AGP's fatal `HardcodedDebugMode` manifest error). Installed Capacitor reads FLAG_DEBUGGABLE for WebView debugging in the absence of an explicit override. Keep that override absent. The HTTPS local scheme, disallowed mixed content, external link handling, browser recovery URL, offline fallback and debug variant are unchanged.

Run `node --test --test-reporter=tap verify-runtime.cjs verify-lifecycle.cjs verify-study-import.cjs` with installed dependencies. The runtime suite uses synthetic events, a mock renderer with real Three.js objects, simulated subscriptions and React fallback markup. Retry remounts the affected subtree. Stores remain mounted, but transient unsaved component state can be lost. Context loss selects a portrait until remount.

## Observed locally

An isolated Next Turbopack export with Supabase disabled and local substitute fonts passed the version gate. Its exported headers matched the source byte for byte. Neither Wrangler nor serve was installed. A temporary loopback HTTP harness matched the exported wildcard and specific rules and used Next’s bundled send MIME table. Both new headers were present on the following local 200 responses.

| Requested resource | Observed type and route details |
| --- | --- |
| `/`, `/?resetPassword=1`, `/delete-account` | text/html |
| `/manifest.json`, `/app-version.json` | application/json, version retained no-store, max-age=0 and wildcard CORS |
| One model | model/gltf-binary, public, max-age=31536000, immutable |
| 19 scripts, 2 stylesheets, 1 substitute font | application/javascript, text/css, font/woff2 |

No standalone worker or WebAssembly files were found. Check JavaScript MIME for any future workers and application/wasm for Wasm. Headless Chrome in a fresh offline profile completed guest onboarding input, tour dismissal and Dashboard → Study Hub → Dashboard → Seasons → Dashboard. The harness supplied only a local report-only CSP preview of `base-uri 'self'; object-src 'none'` without a reporting endpoint. This checks navigation only. There was no change to enforced CSP, framing, HSTS or isolation.

No deployed headers, provider callback, live realtime connection, device, merged release manifest or physical GPU were verified. Before release check both Android variants, HTTPS localhost, offline assets, external links, WebView inspection, back/resume, actual context loss and EN/AR reader recovery on device.

## Selective rollback

- Remove only the `X-Content-Type-Options` line to revert nosniff. Confirm script and style types first.
- Remove only the `Referrer-Policy` line to revert the referrer change. Remove the empty wildcard block if both lines are gone. Keep both existing path rules.
- Remove only `android:usesCleartextTraffic` from the release overlay to restore inherited transport defaults. Keep the Capacitor scheme and mixed-content settings intact.
- Remove only `android:debuggable` to restore the build type default. Never force debugging on. Remove the overlay if empty. Recheck merged variant settings.
- Stop the temporary preview to discard report-only CSP. It has no shipped setting.
- For a complete rollback revert the session commit. For a narrower rollback restore only the affected bridge, subscription or canvas changes, or restore both boundary callers before removing the component. Review corresponding tests and repeat the local checks. No save conversion or database rollback is needed.

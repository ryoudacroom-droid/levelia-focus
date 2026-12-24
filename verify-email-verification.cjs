/* eslint-disable @typescript-eslint/no-require-imports */
"use strict";

const assert = require("node:assert/strict");
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const rootDir = __dirname;
const outDir = path.join(rootDir, ".verify-email-build");
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

try {
  const tsconfigPath = path.join(outDir, "tsconfig.json");
  fs.writeFileSync(
    tsconfigPath,
    JSON.stringify(
      {
        compilerOptions: {
          target: "es2022",
          module: "commonjs",
          moduleResolution: "node",
          outDir: ".",
          rootDir: "../src",
          baseUrl: "..",
          paths: { "@/*": ["src/*"] },
          esModuleInterop: true,
          resolveJsonModule: true,
          skipLibCheck: true,
          strict: true,
          noEmit: false,
        },
        include: ["../src/lib/email-verification.ts", "../src/lib/i18n.ts"],
      },
      null,
      2,
    ),
  );
  execSync("npx.cmd tsc -p .verify-email-build/tsconfig.json", {
    cwd: rootDir,
    stdio: "inherit",
  });

  const {
    VERIFICATION_SYNC_COOLDOWN_MS,
    createVerificationSyncController,
    getPendingVerificationEmail,
    hasPendingEmailChange,
    isPendingEmailChangeFlow,
    isRealEmailVerified,
    isSyntheticEmail,
    needsVerificationSync,
    processAuthCallbackUrl,
    reconcileEmailVerification,
    stripAuthParamsFromUrl,
    submitEmailOtpVerification,
  } = require(path.join(outDir, "lib", "email-verification.js"));
  const { journeyCopy } = require(path.join(outDir, "lib", "i18n.js"));

  let passed = 0;
  const test = async (name, fn) => {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  (async () => {
    await test("email helpers classify synthetic, pending, and verified users accurately", () => {
      assert.equal(isSyntheticEmail("hero@leveliafocus.app"), true);
      assert.equal(isSyntheticEmail("hero@gmail.com"), false);
      assert.equal(
        isRealEmailVerified({
          id: "u1",
          email: "hero@leveliafocus.app",
          email_confirmed_at: "2026-01-01T00:00:00Z",
        }),
        false,
      );
      assert.equal(
        isRealEmailVerified({
          id: "u1",
          email: "hero@gmail.com",
          email_confirmed_at: null,
        }),
        false,
      );
      assert.equal(
        isRealEmailVerified({
          id: "u1",
          email: "hero@gmail.com",
          email_confirmed_at: "2026-12-24T10:00:00Z",
        }),
        true,
      );
      assert.equal(
        hasPendingEmailChange({
          id: "u1",
          email: "hero@leveliafocus.app",
          new_email: "real@example.com",
        }),
        true,
      );
      assert.equal(
        getPendingVerificationEmail({
          id: "u1",
          email: "hero@leveliafocus.app",
          new_email: " Real@Example.com ",
        }),
        "real@example.com",
      );
      assert.equal(
        getPendingVerificationEmail({
          id: "u2",
          email: "signup@example.com",
          email_confirmed_at: null,
        }),
        "signup@example.com",
      );
      assert.equal(
        isPendingEmailChangeFlow({
          id: "u1",
          email: "hero@leveliafocus.app",
          email_confirmed_at: "2026-01-01T00:00:00Z",
        }),
        true,
      );
      assert.equal(
        isPendingEmailChangeFlow({
          id: "u2",
          email: "new@example.com",
          email_confirmed_at: null,
        }),
        false,
      );
      assert.equal(
        needsVerificationSync(
          {
            id: "u1",
            email: "hero@gmail.com",
            email_confirmed_at: "2026-12-24T10:00:00Z",
          },
          true,
        ),
        false,
      );
      assert.equal(
        needsVerificationSync(
          {
            id: "u1",
            email: "hero@gmail.com",
            email_confirmed_at: "2026-12-24T10:00:00Z",
          },
          false,
          true,
        ),
        false,
      );
      assert.equal(
        needsVerificationSync(
          {
            id: "u1",
            email: "hero@gmail.com",
            email_confirmed_at: "2026-12-24T10:00:00Z",
            new_email: "next@gmail.com",
          },
          true,
        ),
        true,
      );
    });

    await test("reconcileEmailVerification refreshes session, fetches user, detects transition, and claims 5 Star Chests idempotently", async () => {
      const calls = [];
      let currentUser = {
        id: "uid-1",
        email: "hero@leveliafocus.app",
        new_email: "hero@gmail.com",
        email_confirmed_at: "2026-12-01T00:00:00Z",
      };
      let serverUser = {
        id: "uid-1",
        email: "hero@gmail.com",
        new_email: null,
        email_confirmed_at: "2026-12-24T12:00:00Z",
      };
      let rewardClaimed = false;
      let rewardUpdatedCount = 0;
      const client = {
        auth: {
          refreshSession: async () => {
            calls.push("refreshSession");
            return { data: { user: currentUser, session: {} }, error: null };
          },
          getUser: async () => {
            calls.push("getUser");
            return { data: { user: serverUser }, error: null };
          },
        },
        rpc: async (fn, args) => {
          calls.push(`rpc:${fn}:${args.event_key}`);
          assert.equal(fn, "claim_journey");
          assert.equal(args.event_key, "email.v1");
          rewardClaimed = true;
          return {
            data: { crates: Array.from({ length: 5 }, (_, i) => ({ id: i })) },
            error: null,
          };
        },
      };

      const deps = {
        client,
        getCurrentUser: () => currentUser,
        onUserUpdated: (u) => {
          currentUser = u;
        },
        isRewardClaimedLocally: () => rewardClaimed,
        isRewardIneligibleLocally: () => false,
        markRewardIneligibleLocally: () => {
          throw new Error("should not mark ineligible");
        },
        onRewardClaimedOrUpdated: () => {
          rewardUpdatedCount += 1;
        },
        isOnline: () => true,
      };

      const first = await reconcileEmailVerification(deps);
      assert.deepEqual(calls, [
        "refreshSession",
        "getUser",
        "rpc:claim_journey:email.v1",
      ]);
      assert.equal(first.ok, true);
      assert.equal(first.verified, true);
      assert.equal(first.justVerified, true);
      assert.equal(first.emailChangedCompleted, true);
      assert.equal(first.rewardClaimed, true);
      assert.equal(first.rewardNewlyGranted, true);
      assert.equal(rewardUpdatedCount, 1);

      // Repeated call does NOT double-claim or emit redundant reward notification
      const second = await reconcileEmailVerification(deps);
      assert.equal(second.ok, true);
      assert.equal(second.justVerified, false);
      assert.equal(second.rewardNewlyGranted, false);
      assert.equal(second.rewardClaimed, true);
      assert.equal(
        calls.filter((c) => c === "rpc:claim_journey:email.v1").length,
        1,
      );
      assert.equal(rewardUpdatedCount, 1);
    });

    await test("reconcileEmailVerification handles deferred user_saves (P0002), ineligible accounts, unconfirmed, and offline", async () => {
      let ineligible = new Set();
      let user = {
        id: "uid-2",
        email: "new@gmail.com",
        email_confirmed_at: "2026-12-24T12:00:00Z",
      };

      const deferredRes = await reconcileEmailVerification({
        client: {
          auth: {
            refreshSession: async () => ({ data: { user, session: {} }, error: null }),
            getUser: async () => ({ data: { user }, error: null }),
          },
          rpc: async () => ({
            data: null,
            error: { code: "P0002", message: "query returned no rows" },
          }),
        },
        getCurrentUser: () => user,
        onUserUpdated: () => {},
        isRewardClaimedLocally: () => false,
        isRewardIneligibleLocally: (id) => ineligible.has(id),
        markRewardIneligibleLocally: (id) => ineligible.add(id),
        onRewardClaimedOrUpdated: () => {},
        isOnline: () => true,
      });
      assert.equal(deferredRes.rewardDeferred, true);
      assert.equal(deferredRes.rewardIneligible, false);
      assert.equal(ineligible.has("uid-2"), false);

      const ineligibleRes = await reconcileEmailVerification({
        client: {
          auth: {
            refreshSession: async () => ({ data: { user, session: {} }, error: null }),
            getUser: async () => ({ data: { user }, error: null }),
          },
          rpc: async () => ({
            data: null,
            error: { message: "verification or review required" },
          }),
        },
        getCurrentUser: () => user,
        onUserUpdated: () => {},
        isRewardClaimedLocally: () => false,
        isRewardIneligibleLocally: (id) => ineligible.has(id),
        markRewardIneligibleLocally: (id) => ineligible.add(id),
        onRewardClaimedOrUpdated: () => {},
        isOnline: () => true,
      });
      assert.equal(ineligibleRes.rewardIneligible, true);
      assert.equal(ineligible.has("uid-2"), true);

      const unconfirmedUser = {
        id: "uid-3",
        email: "hero@leveliafocus.app",
        new_email: "pending@gmail.com",
        email_confirmed_at: "2026-12-01T00:00:00Z",
      };
      const unconfirmedRes = await reconcileEmailVerification({
        client: {
          auth: {
            refreshSession: async () => ({
              data: { user: unconfirmedUser, session: {} },
              error: null,
            }),
            getUser: async () => ({ data: { user: unconfirmedUser }, error: null }),
          },
          rpc: async () => {
            throw new Error("must not call claim when unconfirmed");
          },
        },
        getCurrentUser: () => unconfirmedUser,
        onUserUpdated: () => {},
        isRewardClaimedLocally: () => false,
        isRewardIneligibleLocally: () => false,
        markRewardIneligibleLocally: () => {},
        onRewardClaimedOrUpdated: () => {},
        isOnline: () => true,
      });
      assert.equal(unconfirmedRes.ok, true);
      assert.equal(unconfirmedRes.verified, false);
      assert.equal(unconfirmedRes.pendingNewEmail, "pending@gmail.com");

      const offlineRes = await reconcileEmailVerification({
        client: {
          auth: {
            refreshSession: async () => {
              throw new Error("should not call network offline");
            },
            getUser: async () => {
              throw new Error("should not call network offline");
            },
          },
          rpc: async () => ({ data: null, error: null }),
        },
        getCurrentUser: () => user,
        onUserUpdated: () => {},
        isRewardClaimedLocally: () => false,
        isRewardIneligibleLocally: () => false,
        markRewardIneligibleLocally: () => {},
        onRewardClaimedOrUpdated: () => {},
        isOnline: () => false,
      });
      assert.equal(offlineRes.ok, false);
      assert.equal(offlineRes.offline, true);
    });

    await test("createVerificationSyncController enforces single-flight lock, 3s cooldown, and force override", async () => {
      let now = 10_000;
      let runs = 0;
      let releaseFirst;
      const controller = createVerificationSyncController(
        async () => {
          runs += 1;
          if (runs === 1) {
            await new Promise((r) => {
              releaseFirst = r;
            });
          }
          return {
            ok: true,
            user: null,
            verified: false,
            justVerified: false,
            emailChangedCompleted: false,
            pendingNewEmail: null,
            rewardClaimed: false,
            rewardNewlyGranted: false,
            rewardDeferred: false,
            rewardIneligible: false,
          };
        },
        VERIFICATION_SYNC_COOLDOWN_MS,
        () => now,
      );

      const p1 = controller();
      const p2 = controller();
      assert.equal(p1, p2);
      releaseFirst();
      await p1;
      assert.equal(runs, 1);

      const throttled = await controller();
      assert.equal(throttled.skipped, true);
      assert.equal(runs, 1);

      const forced = await controller({ force: true });
      assert.equal(Boolean(forced.skipped), false);
      assert.equal(runs, 2);

      now += VERIFICATION_SYNC_COOLDOWN_MS;
      const afterCooldown = await controller();
      assert.equal(Boolean(afterCooldown.skipped), false);
      assert.equal(runs, 3);
    });

    await test("submitEmailOtpVerification covers email_change, signup+email fallback, invalid format, expired, and offline", async () => {
      const seen = [];
      const emailChangeRes = await submitEmailOtpVerification(
        {
          auth: {
            refreshSession: async () => ({ data: { user: null, session: null }, error: null }),
            getUser: async () => ({ data: { user: null }, error: null }),
            verifyOtp: async (params) => {
              seen.push(params);
              return { data: { user: { id: "u1" }, session: {} }, error: null };
            },
          },
          rpc: async () => ({ data: null, error: null }),
        },
        { email: " Real@Gmail.com ", token: "12 34-56", flow: "email_change" },
      );
      assert.equal(emailChangeRes.ok, true);
      assert.deepEqual(seen, [
        { email: "real@gmail.com", token: "123456", type: "email_change" },
      ]);

      const signupTypes = [];
      const signupFallbackRes = await submitEmailOtpVerification(
        {
          auth: {
            refreshSession: async () => ({ data: { user: null, session: null }, error: null }),
            getUser: async () => ({ data: { user: null }, error: null }),
            verifyOtp: async (params) => {
              signupTypes.push(params.type);
              if (params.type === "signup") {
                return {
                  data: { user: null, session: null },
                  error: { message: "Token has expired or is invalid", status: 403 },
                };
              }
              return { data: { user: { id: "u2" }, session: {} }, error: null };
            },
          },
          rpc: async () => ({ data: null, error: null }),
        },
        { email: "new@gmail.com", token: "654321", flow: "signup" },
      );
      assert.equal(signupFallbackRes.ok, true);
      assert.deepEqual(signupTypes, ["signup", "email"]);

      const badFormat = await submitEmailOtpVerification(
        {
          auth: {
            refreshSession: async () => ({ data: { user: null, session: null }, error: null }),
            getUser: async () => ({ data: { user: null }, error: null }),
            verifyOtp: async () => {
              throw new Error("must not call");
            },
          },
          rpc: async () => ({ data: null, error: null }),
        },
        { email: "new@gmail.com", token: "123", flow: "signup" },
      );
      assert.equal(badFormat.ok, false);
      assert.equal(badFormat.errorCode, "invalid_code_format");

      const expiredRes = await submitEmailOtpVerification(
        {
          auth: {
            refreshSession: async () => ({ data: { user: null, session: null }, error: null }),
            getUser: async () => ({ data: { user: null }, error: null }),
            verifyOtp: async () => ({
              data: { user: null, session: null },
              error: { message: "Token has expired or is invalid", status: 403 },
            }),
          },
          rpc: async () => ({ data: null, error: null }),
        },
        { email: "new@gmail.com", token: "999999", flow: "email_change" },
      );
      assert.equal(expiredRes.ok, false);
      assert.equal(expiredRes.errorCode, "invalid_or_expired");

      const offlineOtp = await submitEmailOtpVerification(
        {
          auth: {
            refreshSession: async () => ({ data: { user: null, session: null }, error: null }),
            getUser: async () => ({ data: { user: null }, error: null }),
            verifyOtp: async () => {
              throw new Error("Failed to fetch");
            },
          },
          rpc: async () => ({ data: null, error: null }),
        },
        { email: "new@gmail.com", token: "111222", flow: "email_change" },
      );
      assert.equal(offlineOtp.ok, false);
      assert.equal(offlineOtp.errorCode, "offline");
    });

    await test("processAuthCallbackUrl handles token_hash, PKCE mismatch, implicit hash, errors, message, and clean URL stripping", async () => {
      assert.equal(
        stripAuthParamsFromUrl(
          "https://levelia-focus.pages.dev/?token_hash=abc&type=email_change&keep=1#access_token=xyz",
        ),
        "/?keep=1",
      );

      let replaced = "";
      const tokenHashCalls = [];
      const tokenHashRes = await processAuthCallbackUrl(
        {
          auth: {
            refreshSession: async () => ({ data: { user: null, session: null }, error: null }),
            getUser: async () => ({ data: { user: null }, error: null }),
            verifyOtp: async (p) => {
              tokenHashCalls.push(p);
              return { data: { user: { id: "u-th" }, session: {} }, error: null };
            },
          },
          rpc: async () => ({ data: null, error: null }),
        },
        "https://levelia-focus.pages.dev/?token_hash=hash123&type=email_change",
        (clean) => {
          replaced = clean;
        },
      );
      assert.equal(tokenHashRes.kind, "verified");
      assert.deepEqual(tokenHashCalls, [
        { token_hash: "hash123", type: "email_change" },
      ]);
      assert.equal(replaced, "/");

      const recRes = await processAuthCallbackUrl(
        {
          auth: {
            refreshSession: async () => ({ data: { user: null, session: null }, error: null }),
            getUser: async () => ({ data: { user: null }, error: null }),
            verifyOtp: async () => ({
              data: { user: { id: "u-rec" }, session: {} },
              error: null,
            }),
          },
          rpc: async () => ({ data: null, error: null }),
        },
        "https://levelia-focus.pages.dev/?token_hash=rec123&type=recovery",
        (clean) => {
          replaced = clean;
        },
      );
      assert.equal(recRes.kind, "recovery");
      assert.equal(replaced, "/?resetPassword=1");

      const pkceOk = await processAuthCallbackUrl(
        {
          auth: {
            refreshSession: async () => ({ data: { user: null, session: null }, error: null }),
            getUser: async () => ({ data: { user: null }, error: null }),
            exchangeCodeForSession: async (code) => {
              assert.equal(code, "good-code");
              return { data: { user: { id: "u-pkce" }, session: {} }, error: null };
            },
          },
          rpc: async () => ({ data: null, error: null }),
        },
        "https://levelia-focus.pages.dev/?code=good-code",
        (clean) => {
          replaced = clean;
        },
      );
      assert.equal(pkceOk.kind, "verified");
      assert.equal(replaced, "/");

      const pkceMismatch = await processAuthCallbackUrl(
        {
          auth: {
            refreshSession: async () => ({ data: { user: null, session: null }, error: null }),
            getUser: async () => ({ data: { user: null }, error: null }),
            exchangeCodeForSession: async () => ({
              data: { user: null, session: null },
              error: { message: "both auth code and code verifier should be non-empty" },
            }),
          },
          rpc: async () => ({ data: null, error: null }),
        },
        "https://levelia-focus.pages.dev/?code=cross-browser",
        (clean) => {
          replaced = clean;
        },
      );
      assert.equal(pkceMismatch.kind, "pkce_mismatch");
      assert.equal(replaced, "/");

      let setSessionArgs = null;
      const implicitRes = await processAuthCallbackUrl(
        {
          auth: {
            refreshSession: async () => ({ data: { user: null, session: null }, error: null }),
            getUser: async () => ({ data: { user: null }, error: null }),
            getSession: async () => ({ data: { session: null }, error: null }),
            setSession: async (args) => {
              setSessionArgs = args;
              return { data: { user: { id: "u-imp" }, session: {} }, error: null };
            },
          },
          rpc: async () => ({ data: null, error: null }),
        },
        "https://levelia-focus.pages.dev/#access_token=at1&refresh_token=rt1&type=email_change",
        (clean) => {
          replaced = clean;
        },
      );
      assert.equal(implicitRes.kind, "verified");
      assert.deepEqual(setSessionArgs, {
        access_token: "at1",
        refresh_token: "rt1",
      });
      assert.equal(replaced, "/");

      const errRes = await processAuthCallbackUrl(
        {
          auth: {
            refreshSession: async () => ({ data: { user: null, session: null }, error: null }),
            getUser: async () => ({ data: { user: null }, error: null }),
          },
          rpc: async () => ({ data: null, error: null }),
        },
        "https://levelia-focus.pages.dev/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired",
        (clean) => {
          replaced = clean;
        },
      );
      assert.equal(errRes.kind, "expired_or_invalid");
      assert.equal(replaced, "/");

      const partialRes = await processAuthCallbackUrl(
        {
          auth: {
            refreshSession: async () => ({ data: { user: null, session: null }, error: null }),
            getUser: async () => ({ data: { user: null }, error: null }),
          },
          rpc: async () => ({ data: null, error: null }),
        },
        "https://levelia-focus.pages.dev/#message=Confirmation+link+accepted",
        (clean) => {
          replaced = clean;
        },
      );
      assert.equal(partialRes.kind, "partial_email_change");
      assert.equal(replaced, "/");
    });

    await test("EN and AR localization strings exist for all new email verification keys", () => {
      const requiredKeys = [
        "checkNow",
        "checkingNow",
        "notConfirmedYet",
        "otpLabel",
        "otpPlaceholder",
        "verifyCode",
        "verifyingCode",
        "otpInvalidFormat",
        "otpInvalidOrExpired",
        "offlineVerify",
        "verifiedToastTitle",
        "verifiedAndClaimedTitle",
        "verifiedAndClaimedDesc",
        "pkceMismatchTitle",
        "pkceMismatchDesc",
        "linkExpiredTitle",
        "linkExpiredDesc",
        "emailChangeStepOne",
      ];
      for (const key of requiredKeys) {
        assert.equal(typeof journeyCopy.en[key], "string", `missing EN.${key}`);
        assert.ok(journeyCopy.en[key].trim().length > 0, `empty EN.${key}`);
        assert.equal(typeof journeyCopy.ar[key], "string", `missing AR.${key}`);
        assert.ok(journeyCopy.ar[key].trim().length > 0, `empty AR.${key}`);
      }
      assert.equal(journeyCopy.en.checkNow, "I confirmed — Check now");
      assert.equal(journeyCopy.ar.checkNow, "أكّدت الإيميل — تحقّق الآن");
      assert.equal(journeyCopy.en.verifyCode, "Verify Code");
      assert.equal(journeyCopy.ar.verifyCode, "تأكيد الكود");
      assert.equal(
        journeyCopy.ar.notConfirmedYet,
        "لسه ما اتأكدش — افتح رسالة التأكيد في إيميلك أو اكتب الكود المكوّن من 6 أرقام",
      );
    });

    console.log(`\nALL ${passed} EMAIL VERIFICATION TESTS PASSED.`);
  })()
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => {
      fs.rmSync(outDir, { recursive: true, force: true });
    });
} catch (err) {
  fs.rmSync(outDir, { recursive: true, force: true });
  throw err;
}

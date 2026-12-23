/* eslint-disable @typescript-eslint/no-require-imports */
"use strict";

const assert = require("node:assert/strict");
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const rootDir = __dirname;
const outDir = path.join(rootDir, ".verify-progression-fp-build");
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
        include: [
          "../src/lib/focus-points.ts",
          "../src/lib/rpg-engine.ts",
          "../src/lib/sync-merge.ts",
        ],
      },
      null,
      2
    )
  );
  execSync("npx.cmd tsc -p .verify-progression-fp-build/tsconfig.json", {
    cwd: rootDir,
    stdio: "inherit",
  });

  const {
    GENERAL_LEVEL_UP_FP,
    CHARACTER_BOOST_FP,
    computeProgressionFpDelta,
  } = require(path.join(outDir, "lib", "focus-points.js"));
  const {
    awardGeneralExp,
    createInitialGameState,
    revokeGeneralExp,
    syncSeasonAndStreaks,
  } = require(path.join(outDir, "lib", "rpg-engine.js"));
  const { mergeGameStates } = require(path.join(outDir, "lib", "sync-merge.js"));

  let passed = 0;
  function test(name, fn) {
    fn();
    passed += 1;
    console.log(`PASS ${name}`);
  }

  const t0 = Date.UTC(2026, 11, 20, 12, 0, 0);

  test("Lv 1 -> 2 (+1 FP), multi-level jump Lv 2 -> 5 (+3 FP), climb to Lv 100 (99 FP total)", () => {
    assert.equal(GENERAL_LEVEL_UP_FP, 1);
    assert.equal(CHARACTER_BOOST_FP, 10);

    let g = createInitialGameState(t0);
    // Lv 1 -> Lv 2 (10 EXP)
    let r = awardGeneralExp(g, 10, t0, { bypassDailyCap: true });
    assert.equal(r.state.general.level, 2);
    assert.equal(r.summary.generalLevelFpEarned, 1);
    assert.equal(r.summary.boostFpEarned, 0);
    assert.equal(r.state.focusPoints, 1);

    // Multi-level jump Lv 2 -> Lv 5 (30 EXP)
    r = awardGeneralExp(r.state, 30, t0, { bypassDailyCap: true });
    assert.equal(r.state.general.level, 5);
    assert.equal(r.summary.generalLevelFpEarned, 3);
    assert.equal(r.summary.boostFpEarned, 0);
    assert.equal(r.state.focusPoints, 4);

    // Climb to Lv 100 (950 EXP)
    r = awardGeneralExp(r.state, 950, t0, { bypassDailyCap: true });
    assert.equal(r.state.general.level, 100);
    assert.equal(r.state.general.boost, 0);
    assert.equal(r.summary.generalLevelFpEarned, 95);
    assert.equal(r.summary.boostFpEarned, 0);
    assert.equal(r.state.focusPoints, 99);
  });

  test("Cycle reset Lv 100 -> 1 awards +10 FP Boost unlock, then Lv 1 -> 2 awards +1 FP again", () => {
    let g = createInitialGameState(t0);
    // Reach Lv 100 (990 EXP -> 99 FP)
    let r = awardGeneralExp(g, 990, t0, { bypassDailyCap: true });
    assert.equal(r.state.general.level, 100);
    assert.equal(r.state.focusPoints, 99);

    // Cross prestige reset (10 EXP -> Boost 1, Lv 1)
    r = awardGeneralExp(r.state, 10, t0, { bypassDailyCap: true });
    assert.equal(r.state.general.boost, 1);
    assert.equal(r.state.general.level, 1);
    assert.equal(r.summary.boostsGained, 1);
    assert.equal(r.summary.generalLevelFpEarned, 0);
    assert.equal(r.summary.boostFpEarned, 10);
    assert.equal(r.state.focusPoints, 109);

    // New cycle Lv 1 -> 2 (10 EXP -> +1 FP again!)
    r = awardGeneralExp(r.state, 10, t0, { bypassDailyCap: true });
    assert.equal(r.state.general.boost, 1);
    assert.equal(r.state.general.level, 2);
    assert.equal(r.summary.generalLevelFpEarned, 1);
    assert.equal(r.summary.boostFpEarned, 0);
    assert.equal(r.state.focusPoints, 110);
  });

  test("Character Boost level-up (+10 FP per level) including multi-boost jump", () => {
    const step1 = computeProgressionFpDelta({
      prevCycle: 1,
      prevLevel: 100,
      prevBoostRewarded: 1,
      nextCycle: 2,
      nextLevel: 1,
    });
    assert.equal(step1.boostFp, 10);
    assert.equal(step1.levelFp, 0);
    assert.equal(step1.nextRewardedBoost, 2);

    let g = createInitialGameState(t0);
    // Boost 0 -> Boost 1 (1,000 EXP)
    let r = awardGeneralExp(g, 1000, t0, { bypassDailyCap: true });
    assert.equal(r.state.general.boost, 1);
    assert.equal(r.state.focusPoints, 109); // 99 + 10

    // Jump Boost 1 -> Boost 3, Lv 2 (2,010 EXP)
    r = awardGeneralExp(r.state, 2010, t0, { bypassDailyCap: true });
    assert.equal(r.state.general.boost, 3);
    assert.equal(r.state.general.level, 2);
    assert.equal(r.summary.boostFpEarned, 20);
    assert.equal(r.summary.generalLevelFpEarned, 199); // (2 * 99) + 1
    assert.equal(r.state.focusPoints, 109 + 20 + 199);
  });

  test("Pre-v1.2.2 baseline migration sets watermarks with zero double-payout", () => {
    const legacy = createInitialGameState(t0);
    legacy.general = {
      level: 58,
      exp: 4,
      boost: 2,
      allTimeExp: 2574,
    };
    legacy.focusPoints = 100;

    const synced = syncSeasonAndStreaks(legacy, t0).state;
    assert.equal(synced.general.rewardedGeneralLevelCycle, 2);
    assert.equal(synced.general.rewardedGeneralLevel, 58);
    assert.equal(synced.general.rewardedBoostCount, 2);
    assert.equal(synced.focusPoints, 100, "Must NOT pay retroactive FP locally");

    // Next level-up (58 -> 59) pays strictly +1 FP
    const next = awardGeneralExp(synced, 10, t0, { bypassDailyCap: true });
    assert.equal(next.state.general.level, 59);
    assert.equal(next.summary.generalLevelFpEarned, 1);
    assert.equal(next.summary.boostFpEarned, 0);
    assert.equal(next.state.focusPoints, 101);
  });

  test("Revoke anti-farming and sync-merge watermark monotonicity prevent double-payout", () => {
    let g = createInitialGameState(t0);
    let r = awardGeneralExp(g, 20, t0, { bypassDailyCap: true }); // Lv 1 -> 3 (+2 FP)
    assert.equal(r.state.general.level, 3);
    assert.equal(r.state.focusPoints, 2);

    const revoked = revokeGeneralExp(r.state, { general: 20, season: 40, track: 40 }, t0);
    assert.equal(revoked.general.level, 1);
    assert.equal(revoked.general.rewardedGeneralLevel, 3, "Watermark must NOT drop on revoke");

    // Re-earning Lv 1 -> 3 must award 0 extra level-up FP
    const reearned = awardGeneralExp(revoked, 20, t0, { bypassDailyCap: true });
    assert.equal(reearned.summary.generalLevelFpEarned, 0);
    assert.equal(reearned.state.focusPoints, 2);

    // Sync-merge keeps strictly higher watermark pair
    const stale = createInitialGameState(t0);
    stale.general.rewardedGeneralLevelCycle = 0;
    stale.general.rewardedGeneralLevel = 1;
    stale.general.rewardedBoostCount = 0;
    const merged = mergeGameStates(stale, r.state, t0 + 1000);
    assert.equal(merged.general.rewardedGeneralLevelCycle, 0);
    assert.equal(merged.general.rewardedGeneralLevel, 3);
    assert.equal(merged.general.rewardedBoostCount, 0);
  });

  console.log(`\nALL ${passed} PROGRESSION FP CHECKS PASSED.`);
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}

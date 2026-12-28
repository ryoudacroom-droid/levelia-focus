/* eslint-disable @typescript-eslint/no-require-imports */
"use strict";

const assert = require("node:assert/strict");
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const rootDir = __dirname;
const outDir = path.join(rootDir, ".verify-version-build");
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
        include: ["../src/lib/app-version.ts"],
      },
      null,
      2
    )
  );
  execSync("npx.cmd tsc -p .verify-version-build/tsconfig.json", {
    cwd: rootDir,
    stdio: "inherit",
  });

  const {
    APP_VERSION,
    UPDATE_DISMISS_TTL_MS,
    compareVersions,
    parseVersionManifest,
    evaluateAppUpdate,
  } = require(path.join(outDir, "lib", "app-version.js"));

  let passed = 0;
  function test(name, fn) {
    fn();
    passed += 1;
    console.log(`PASS ${name}`);
  }

  test("Android matches APP_VERSION and the manifest is published or held at the approved release", () => {
    const gradle = fs.readFileSync(
      path.join(rootDir, "android", "app", "build.gradle"),
      "utf8"
    );
    assert.match(gradle, new RegExp(`versionName\\s+"${APP_VERSION.replace(/\./g, "\\.")}"`));
    const manifestJson = JSON.parse(
      fs.readFileSync(path.join(rootDir, "public", "app-version.json"), "utf8")
    );
    const versionCode = Number(gradle.match(/versionCode\s+(\d+)/)?.[1]);
    if (APP_VERSION === "1.3.6" && manifestJson.latestVersion === "1.3.5") {
      // Only the unchanged, previously published announcement may lag this build.
      assert.equal(versionCode, 12);
      assert.equal(manifestJson.versionCode, 11);
      assert.equal(
        require("node:crypto").createHash("sha256").update(JSON.stringify(manifestJson)).digest("hex"),
        "d43e2773415fa0b566e158b0117c263570a3d4101c807f4c66f3bb728b322837"
      );
    } else {
      assert.equal(manifestJson.latestVersion, APP_VERSION);
      assert.equal(manifestJson.versionCode, versionCode);
    }
    assert.equal(manifestJson.minSupportedVersion, "1.1.0");
  });

  test("compareVersions compares major.minor.patch accurately", () => {
    assert.equal(compareVersions("1.0.0", "1.0.0"), 0);
    assert.equal(compareVersions("1.1.0", "1.2.0"), -1);
    assert.equal(compareVersions("1.10.0", "1.2.0"), 1);
    assert.equal(compareVersions("2.0", "1.9.9"), 1);
    assert.equal(compareVersions("v1.1.0", "1.1.0"), 0);
    assert.equal(compareVersions("1.1.0", "1.1.1"), -1);
    assert.equal(compareVersions("invalid", "1.1.0"), 0);
  });

  test("same version returns none", () => {
    const m = parseVersionManifest({
      latestVersion: "1.1.0",
      minSupportedVersion: "1.1.0",
      forceUpdate: false,
      downloadUrl: "https://github.com/ryoudacroom-droid/levelia-focus/releases/latest/download/Levelia-Focus.apk",
    });
    assert.equal(
      evaluateAppUpdate({ currentVersion: "1.1.0", manifest: m }).kind,
      "none"
    );
  });

  test("newer latest with forceUpdate=false returns optional (respecting 24h dismiss)", () => {
    const now = 1_700_000_000_000;
    const m = parseVersionManifest({
      latestVersion: "1.2.0",
      minSupportedVersion: "1.1.0",
      forceUpdate: false,
      releaseNotesEn: ["Offline support"],
      releaseNotesAr: ["دعم الأوفلاين"],
    });
    assert.equal(
      evaluateAppUpdate({ currentVersion: "1.1.0", manifest: m, nowMs: now }).kind,
      "optional"
    );
    assert.equal(
      evaluateAppUpdate({
        currentVersion: "1.1.0",
        manifest: m,
        dismissed: { version: "1.2.0", dismissedAt: now - 1000 },
        nowMs: now,
      }).kind,
      "none"
    );
    assert.equal(
      evaluateAppUpdate({
        currentVersion: "1.1.0",
        manifest: m,
        dismissed: { version: "1.2.0", dismissedAt: now - UPDATE_DISMISS_TTL_MS - 1 },
        nowMs: now,
      }).kind,
      "optional"
    );
  });

  test("newer latest with forceUpdate=true returns mandatory and ignores dismiss", () => {
    const now = 1_700_000_000_000;
    const m = parseVersionManifest({
      latestVersion: "1.2.0",
      minSupportedVersion: "1.1.0",
      forceUpdate: true,
    });
    assert.equal(
      evaluateAppUpdate({
        currentVersion: "1.1.0",
        manifest: m,
        dismissed: { version: "1.2.0", dismissedAt: now - 1000 },
        nowMs: now,
      }).kind,
      "mandatory"
    );
  });

  test("currentVersion below minSupportedVersion returns mandatory", () => {
    const m = parseVersionManifest({
      latestVersion: "1.3.0",
      minSupportedVersion: "1.2.0",
      forceUpdate: false,
    });
    assert.equal(
      evaluateAppUpdate({ currentVersion: "1.1.0", manifest: m }).kind,
      "mandatory"
    );
  });

  test("malformed or null manifest fails silently with none", () => {
    assert.equal(parseVersionManifest(null), null);
    assert.equal(parseVersionManifest({}), null);
    assert.equal(parseVersionManifest({ latestVersion: "not-semver" }), null);
    assert.equal(
      evaluateAppUpdate({ currentVersion: "1.1.0", manifest: null }).kind,
      "none"
    );
  });

  console.log(`\nALL ${passed} APP VERSION CHECKS PASSED.`);
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}

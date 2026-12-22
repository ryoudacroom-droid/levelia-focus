/* eslint-disable @typescript-eslint/no-require-imports */
"use strict";

const assert = require("node:assert/strict");
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const rootDir = __dirname;
const outDir = path.join(rootDir, ".verify-study-group-build");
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
        include: ["../src/lib/study-group.ts"],
      },
      null,
      2
    )
  );
  execSync("npx.cmd tsc -p .verify-study-group-build/tsconfig.json", {
    cwd: rootDir,
    stdio: "inherit",
  });

    const {
    STUDY_GROUP_MIN_MEMBERS,
    STUDY_GROUP_MAX_MEMBERS,
    STUDY_GROUP_DURATION_PRESETS,
    STUDY_GROUP_MIN_MINUTES,
    STUDY_GROUP_MAX_MINUTES,
    buildStudyGroupInviteUrl,
    normalizeRoomCode,
    generateRoomCode,
    canJoinStudyGroup,
    canStartStudyGroup,
    canSwapAvatarInGroup,
    computeGroupRemainingMs,
  } = require(path.join(outDir, "lib", "study-group.js"));

  let passed = 0;
  function test(name, fn) {
    fn();
    passed += 1;
    console.log(`PASS ${name}`);
  }

  test("Constants enforce 2 to 20 member capacity and exact Solo Focus duration bounds", () => {
    assert.equal(STUDY_GROUP_MIN_MEMBERS, 2);
    assert.equal(STUDY_GROUP_MAX_MEMBERS, 20);
    assert.deepEqual(STUDY_GROUP_DURATION_PRESETS, [15, 25, 50, 90]);
    assert.equal(STUDY_GROUP_MIN_MINUTES, 10);
    assert.equal(STUDY_GROUP_MAX_MINUTES, 120);
    assert.equal(
      buildStudyGroupInviteUrl("ab-3k 9m"),
      "https://levelia-focus.pages.dev/?joinGroup=AB3K9M"
    );
  });

  test("Room codes generate 6 uppercase alphanumeric chars and normalize safely", () => {
    for (let i = 0; i < 20; i += 1) {
      const code = generateRoomCode();
      assert.match(code, /^[A-Z0-9]{6}$/);
    }
    assert.equal(normalizeRoomCode(" ab-3k 9m!z "), "AB3K9M");
  });

  test("Join capacity enforces lobby-only and max 20 members", () => {
    assert.deepEqual(
      canJoinStudyGroup({ status: "lobby", memberCount: 19, maxMembers: 20 }),
      { ok: true }
    );
    assert.deepEqual(
      canJoinStudyGroup({ status: "lobby", memberCount: 20, maxMembers: 20 }),
      { ok: false, reason: "ROOM_FULL" }
    );
    assert.deepEqual(
      canJoinStudyGroup({ status: "running", memberCount: 2, maxMembers: 20 }),
      { ok: false, reason: "NOT_LOBBY" }
    );
    assert.deepEqual(
      canJoinStudyGroup({
        status: "running",
        memberCount: 2,
        maxMembers: 20,
        alreadyMember: true,
      }),
      { ok: true }
    );
  });

  test("Only Session Leader (host) can start with >= 2 members in lobby", () => {
    assert.deepEqual(
      canStartStudyGroup({
        hostId: "host-1",
        currentUserId: "member-2",
        status: "lobby",
        memberCount: 4,
      }),
      { ok: false, reason: "NOT_HOST" }
    );
    assert.deepEqual(
      canStartStudyGroup({
        hostId: "host-1",
        currentUserId: "host-1",
        status: "lobby",
        memberCount: 1,
      }),
      { ok: false, reason: "NEED_MORE_MEMBERS" }
    );
    assert.deepEqual(
      canStartStudyGroup({
        hostId: "host-1",
        currentUserId: "host-1",
        status: "running",
        memberCount: 3,
      }),
      { ok: false, reason: "NOT_LOBBY" }
    );
    assert.deepEqual(
      canStartStudyGroup({
        hostId: "host-1",
        currentUserId: "host-1",
        status: "lobby",
        memberCount: 2,
      }),
      { ok: true }
    );
  });

  test("Avatar switching is strictly lobby-only", () => {
    assert.equal(canSwapAvatarInGroup("lobby"), true);
    assert.equal(canSwapAvatarInGroup("running"), false);
    assert.equal(canSwapAvatarInGroup("completed"), false);
    assert.equal(canSwapAvatarInGroup("cancelled"), false);
  });

  test("Wall-clock countdown computes exact remaining ms and floors at 0", () => {
    const now = 1_700_000_000_000;
    const endsAt = new Date(now + 125_000).toISOString();
    assert.equal(computeGroupRemainingMs(endsAt, now), 125_000);
    assert.equal(computeGroupRemainingMs(endsAt, now + 200_000), 0);
    assert.equal(computeGroupRemainingMs(null, now), 0);
  });

  console.log(`\nALL ${passed} STUDY GROUP CHECKS PASSED.`);
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}

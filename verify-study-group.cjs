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
        include: [
          "../src/lib/study-group.ts",
          "../src/lib/rpg-engine.ts",
          "../src/lib/sync-merge.ts",
        ],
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
    isStudyGroupReadyRoom,
    evaluateStudyGroupCompletion,
    canJoinStudyGroup,
    canStartStudyGroup,
    canSwapAvatarInGroup,
    computeGroupRemainingMs,
  } = require(path.join(outDir, "lib", "study-group.js"));
  const {
    completePomodoroSession,
    createInitialGameState,
    formatDateKey,
  } = require(path.join(outDir, "lib", "rpg-engine.js"));
  const { appendFocusSession } = require(path.join(outDir, "lib", "sync-merge.js"));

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

  test("Only Session Leader (host) can start with >= 2 members in lobby or completed room", () => {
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
    assert.deepEqual(
      canStartStudyGroup({
        hostId: "host-1",
        currentUserId: "host-1",
        status: "completed",
        memberCount: 2,
      }),
      { ok: true }
    );
  });

  test("Avatar switching is allowed in ready rooms (lobby and completed only)", () => {
    assert.equal(isStudyGroupReadyRoom("lobby"), true);
    assert.equal(isStudyGroupReadyRoom("completed"), true);
    assert.equal(isStudyGroupReadyRoom("running"), false);
    assert.equal(isStudyGroupReadyRoom("cancelled"), false);
    assert.equal(canSwapAvatarInGroup("lobby"), true);
    assert.equal(canSwapAvatarInGroup("completed"), true);
    assert.equal(canSwapAvatarInGroup("running"), false);
    assert.equal(canSwapAvatarInGroup("cancelled"), false);
  });

  test("Wall-clock countdown computes exact remaining ms and floors at 0", () => {
    const now = 1_700_000_000_000;
    const endsAt = new Date(now + 125_000).toISOString();
    assert.equal(computeGroupRemainingMs(endsAt, now), 125_000);
    assert.equal(computeGroupRemainingMs(endsAt, now + 200_000), 0);
    assert.equal(computeGroupRemainingMs(null, now), 0);
  });

  // Helper simulating the exact StudyGroupView completion + idempotency flow
  function simulateGroupTick(state, claimedSet, group, memberJoinedAt, nowMs) {
    const tentativeKey = group.started_at ? `sg_${group.id}_${group.started_at}` : null;
    const alreadyClaimed = tentativeKey ? claimedSet.has(tentativeKey) : true;
    const decision = evaluateStudyGroupCompletion({
      group,
      memberJoinedAt,
      nowMs,
      alreadyClaimed,
    });
    let nextState = state;
    if (decision.shouldCredit && decision.roundKey) {
      claimedSet.add(decision.roundKey);
      const res = completePomodoroSession(
        nextState,
        group.duration_minutes,
        nowMs,
        null
      );
      nextState = appendFocusSession(res.state, {
        id: `sess_${decision.roundKey}`,
        date: formatDateKey(nowMs),
        minutes: group.duration_minutes,
        completedAt: nowMs,
        startedAt: decision.startedAtMs,
        endedAt: nowMs,
      });
    }
    const nextGroup = decision.shouldHostMarkCompleted
      ? { ...group, status: "completed" }
      : group;
    return { state: nextState, group: nextGroup, decision };
  }

  test("Round 1 completion credits session (+1), minutes, and EXP while staying in completed room", () => {
    const t0 = Date.UTC(2026, 11, 20, 10, 0, 0);
    const r1Start = new Date(t0).toISOString();
    const r1End = new Date(t0 + 25 * 60_000).toISOString();
    const joinedAt = new Date(t0 - 60_000).toISOString();
    const dk = formatDateKey(t0);
    const initial = createInitialGameState(t0);
    const claimed = new Set();

    const group = {
      id: "grp-1",
      status: "running",
      duration_minutes: 25,
      started_at: r1Start,
      ends_at: r1End,
    };

    const tickBefore = simulateGroupTick(initial, claimed, group, joinedAt, t0 + 10_000);
    assert.equal(tickBefore.decision.shouldCredit, false);
    assert.equal(tickBefore.group.status, "running");

    const tickEnd = simulateGroupTick(
      tickBefore.state,
      claimed,
      group,
      joinedAt,
      t0 + 25 * 60_000
    );
    assert.equal(tickEnd.decision.shouldCredit, true);
    assert.equal(tickEnd.decision.shouldHostMarkCompleted, true);
    assert.equal(tickEnd.group.status, "completed");
    assert.equal(tickEnd.group.started_at, r1Start, "started_at must remain preserved");
    assert.equal(tickEnd.group.ends_at, r1End, "ends_at must remain preserved");
    assert.equal(tickEnd.state.dailyHistory[dk].pomodoroSessions, 1);
    assert.equal(tickEnd.state.dailyHistory[dk].focusedMinutes, 25);
    assert.equal(tickEnd.state.dailyHistory[dk].generalExpEarned, 12);
    assert.equal(tickEnd.state.focusSessions.length, 1);
  });

  test("Member waking from background after status=completed still receives credit once (late joiner blocked)", () => {
    const t0 = Date.UTC(2026, 11, 20, 11, 0, 0);
    const r1Start = new Date(t0).toISOString();
    const r1End = new Date(t0 + 25 * 60_000).toISOString();
    const dk = formatDateKey(t0);
    const completedGroup = {
      id: "grp-bg",
      status: "completed",
      duration_minutes: 25,
      started_at: r1Start,
      ends_at: r1End,
    };

    // Valid member who joined before ends_at wakes up 20 minutes late
    const awakeRes = simulateGroupTick(
      createInitialGameState(t0),
      new Set(),
      completedGroup,
      new Date(t0 - 10_000).toISOString(),
      t0 + 45 * 60_000
    );
    assert.equal(awakeRes.decision.shouldCredit, true);
    assert.equal(awakeRes.state.dailyHistory[dk].pomodoroSessions, 1);
    assert.equal(awakeRes.state.dailyHistory[dk].focusedMinutes, 25);

    // Late joiner who joined after ends_at must NOT get credit
    const lateRes = simulateGroupTick(
      createInitialGameState(t0),
      new Set(),
      completedGroup,
      new Date(t0 + 30 * 60_000).toISOString(),
      t0 + 45 * 60_000
    );
    assert.equal(lateRes.decision.shouldCredit, false);
    assert.equal(lateRes.state.dailyHistory[dk].pomodoroSessions, 0);
  });

  test("Re-rendering or Realtime re-sync on completed room never double-credits", () => {
    const t0 = Date.UTC(2026, 11, 20, 12, 0, 0);
    const r1Start = new Date(t0).toISOString();
    const r1End = new Date(t0 + 25 * 60_000).toISOString();
    const joinedAt = new Date(t0 - 5_000).toISOString();
    const dk = formatDateKey(t0);
    const claimed = new Set();
    const group = {
      id: "grp-dup",
      status: "completed",
      duration_minutes: 25,
      started_at: r1Start,
      ends_at: r1End,
    };

    const first = simulateGroupTick(
      createInitialGameState(t0),
      claimed,
      group,
      joinedAt,
      t0 + 26 * 60_000
    );
    const second = simulateGroupTick(first.state, claimed, group, joinedAt, t0 + 27 * 60_000);
    const third = simulateGroupTick(second.state, claimed, group, joinedAt, t0 + 28 * 60_000);

    assert.equal(first.decision.shouldCredit, true);
    assert.equal(second.decision.shouldCredit, false);
    assert.equal(third.decision.shouldCredit, false);
    assert.equal(third.state.dailyHistory[dk].pomodoroSessions, 1);
    assert.equal(third.state.dailyHistory[dk].focusedMinutes, 25);
    assert.equal(third.state.focusSessions.length, 1);
  });

  test("Starting Round 2 in the SAME room with new started_at credits a 2nd session (total = 2)", () => {
    const t0 = Date.UTC(2026, 11, 20, 13, 0, 0);
    const dk = formatDateKey(t0);
    const joinedAt = new Date(t0 - 10_000).toISOString();
    const claimed = new Set();

    const round1 = {
      id: "grp-multi",
      status: "running",
      duration_minutes: 25,
      started_at: new Date(t0).toISOString(),
      ends_at: new Date(t0 + 25 * 60_000).toISOString(),
    };
    const afterR1 = simulateGroupTick(
      createInitialGameState(t0),
      claimed,
      round1,
      joinedAt,
      t0 + 25 * 60_000
    );
    assert.equal(afterR1.group.status, "completed");
    assert.equal(afterR1.state.dailyHistory[dk].pomodoroSessions, 1);

    // Host starts Round 2 directly from completed room (same group id, new started_at)
    const t2 = t0 + 30 * 60_000;
    const round2 = {
      id: "grp-multi",
      status: "running",
      duration_minutes: 30,
      started_at: new Date(t2).toISOString(),
      ends_at: new Date(t2 + 30 * 60_000).toISOString(),
    };
    const afterR2 = simulateGroupTick(
      afterR1.state,
      claimed,
      round2,
      joinedAt,
      t2 + 30 * 60_000
    );
    assert.equal(afterR2.group.status, "completed");
    assert.equal(afterR2.state.dailyHistory[dk].pomodoroSessions, 2);
    assert.equal(afterR2.state.dailyHistory[dk].focusedMinutes, 55);
    assert.equal(afterR2.state.focusSessions.length, 2);
  });

  console.log(`\nALL ${passed} STUDY GROUP CHECKS PASSED.`);
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}

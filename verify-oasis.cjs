/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const {test} = require("node:test");
const fs = require("node:fs");
const {battleFrame, bases, roster} = require("./src/components/oasis/visual-state.mjs");
const {sceneFor, preferenceKey} = require("./src/components/oasis/sky.mjs");

test("Oasis uses device-local hour boundaries and honors a pinned sky", () => {
  for (const [hour, expected] of [[0,"night"],[4,"night"],[5,"dawn"],[7,"dawn"],[8,"day"],[16,"day"],[17,"dusk"],[18,"dusk"],[19,"night"],[23,"night"]]) {
    const clock = new Date(2026, 11, 29, hour, 0);
    assert.equal(sceneFor("auto", clock), expected);
    assert.equal(sceneFor("dusk", clock), "dusk");
    assert.equal(sceneFor("invalid", clock), expected);
  }
  assert.equal(preferenceKey, "levelia.ui.oasis.sky.v1");
});

test("Filtered appearances keep their IDs, object identity and ownership", () => {
  const skin = Object.freeze({id:"cyber_runner", owned:true});
  const items = Object.freeze([skin, ...bases.toReversed().map(id => Object.freeze({id, owned:false}))]);
  const groups = roster(items, item => item.id);
  assert.equal(groups.basic.length, 6);
  assert.deepEqual(groups.basic, items.slice(1));
  assert.equal(groups.skins[0], skin);
  assert.equal(groups.skins.length, 1);
  const files = require("./public/characters/v2/roster.json");
  assert.equal(files.length, bases.length);
  for (const id of bases) {
    assert.equal(fs.existsSync("public/models/" + id + ".glb"), false);
    assert.equal(fs.existsSync("public/thumbnails/" + id + ".webp"), false);
  }
  for (const hero of files) {
    assert.equal(fs.statSync("public/characters/v2/" + hero.file).size, hero.bytes);
    assert.ok(fs.existsSync("public/characters/v2/" + hero.poster));
  }
  assert.deepEqual(roster([skin]).basic, []);
});

test("Every minute resolves once with a stable, different boss every tenth opponent", () => {
  for (const baseId of bases) {
    const input = Object.freeze({baseId, seed:1798538400000, durationMs:7200000, status:"running"});
    const frame = elapsedMs => battleFrame({...input, elapsedMs});
    let bosses = 0;
    for (let n = 1; n <= 120; n++) {
      const end = n * 60000;
      const before = frame(end - 1);
      assert.equal(before.attack, "finisher");
      assert.equal(before.kills, n - 1);
      assert.equal(before.boss, n % 10 === 0);
      assert.equal(frame(end).kills, n);
      assert.equal(frame(end).hp, 0);
      if (before.boss) {
        bosses++;
        assert.notEqual(before.foe, baseId);
        assert.equal(before.foe, frame(end - 55000).foe);
      }
    }
    assert.equal(bosses, 12);
    assert.equal(frame(9000000).kills, 120);
  }
});

test("Pause, breaks, a legacy skin, reduced motion, and the final fade are presentation only", () => {
  const input = Object.freeze({appearanceId:"cyber_runner",seed:44,elapsedMs:900,status:"running"});
  const frame = battleFrame(input);
  assert.equal(frame.actor, input.appearanceId);
  assert.equal(frame.attack, "dash");
  assert.ok(frame.travel > .9 && frame.swing > .5);
  assert.deepEqual(battleFrame({...input,status:"paused"}),frame);
  assert.equal(battleFrame({...input,reducedMotion:true}).attack,"idle");
  assert.equal(battleFrame({...input,status:"break",elapsedMs:61000}).kills,0);
  assert.equal(battleFrame({...input,status:"finished",elapsedMs:60000,outroMs:870}).death,1);
});
test("Oasis weapons use the equipped model, with the same hit clock on both sides", () => {
  const { combatStyle, attackPhase, bindParts } = require("./src/components/oasis/combat.mjs");
  const roster = require("./public/characters/v2/roster.json");
  assert.equal(new Set(bases.map(id => combatStyle(id).move)).size, 6);
  for (const id of bases) {
    const style = combatStyle(id);
    const hero = roster.find(r => r.id === style.id);
    assert.equal(Boolean(style.melee), hero.role === "knight");
    assert.equal({arrow:"hunter",falcon:"hunter",moon:"mage",arcane:"mage",sun:"knight",lion:"knight"}[style.move], hero.role);
    const bytes = fs.readFileSync("public/characters/v2/" + hero.file);
    const doc = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
    const count = doc.meshes[0].primitives.reduce((sum, p) => sum + doc.accessors[p.attributes.POSITION].count, 0);
    const {groups} = bindParts({p:{length:9*count}}, id);
    assert.ok(groups.some(Boolean));
    assert.ok(groups.includes(0));
    const frame = elapsedMs => battleFrame({baseId:id, seed:42, status:"running", elapsedMs, durationMs:1500000});
    for (const impact of [900,8450,15250,22580,60000]) {
      assert.ok(Math.abs(attackPhase(frame(impact)) - 1) < 1e-6);
      assert.ok(attackPhase(frame(impact - 100)) < 1);
    }
    const boss = frame(547780);
    assert.ok(boss.boss && combatStyle(boss.foe));
    assert.ok(Math.abs(attackPhase(boss,true) - 1) < 1e-6);
    assert.equal(attackPhase(frame(3100)), null);
  }
});

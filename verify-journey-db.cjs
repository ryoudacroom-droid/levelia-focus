const fs = process.getBuiltinModule("node:fs"),
  assert = process.getBuiltinModule("node:assert/strict");
const sql = fs.readFileSync(
  "supabase/migrations/20270101000000_journey_accounts.sql",
  "utf8",
);
const erase = fs.readFileSync(
  "supabase/migrations/20270101000100_account_erasure.sql",
  "utf8",
);
const a = "00000000-0000-4000-8000-000000000001",
  b = "00000000-0000-4000-8000-000000000002";
async function run(upgrade) {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema auth;
 create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid')::uuid $$;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);
 create table profiles(id uuid primary key,role text);
 create schema storage;create table storage.objects(name text,owner_id text,bucket_id text);
 create table awarded_seasons(winners jsonb);
 create table monthly_leaderboard_settlements(top3_summary jsonb);
 create table weekly_leaderboard_settlements(top3_summary jsonb);
 create table study_groups(id int primary key,host_id uuid references auth.users(id) on delete cascade);
 create table study_group_members(group_id int references study_groups(id) on delete cascade,user_id uuid references auth.users(id) on delete cascade);
 create table user_saves(user_id uuid primary key references auth.users(id) on delete cascade,game_state jsonb not null,study_hub_state jsonb not null,updated_at timestamptz default now());
 grant select,insert,update on user_saves to authenticated;
 set test.uid='${a}';`);
    if (upgrade)
      await db.exec(
        `insert into auth.users values('${a}','alice@leveliafocus.app',now(),'{}'),('${b}','legacy@example.invalid',now(),'{}')`,
      );
    await db.exec(sql);
    await db.exec(sql);
    await db.exec(erase);
    await db.exec(erase);
    if (!upgrade)
      await db.exec(
        `insert into auth.users values('${a}','a@example.invalid',null,'{"username":"Alice"}'),('${b}','b@example.invalid',now(),'{"username":"Bob","guest_import":"${b}"}')`,
      );
    await db.exec(
      `insert into user_saves values('${a}','{"focusPoints":1,"journey":{"studyHubTutorialCompleted":true}}','{}',now());set role authenticated`,
    );
    const claim = (event) =>
      db
        .query("select claim_journey($1) as result", [event])
        .then((r) => r.rows[0].result);
    await assert.rejects(db.query("select * from levelia_private.claims"));
    await assert.rejects(db.query("select levelia_resolve('alice')"));
    await assert.rejects(claim("email.v1"));
    await assert.rejects(db.query("select import_journey($1,'{}','{}')", [b]));
    const [one, two] = await Promise.all([
      claim("study.v1"),
      claim("study.v1"),
    ]);
    assert.deepEqual(one, two);
    await assert.rejects(db.query("update user_saves set game_state='{}'"));
    await db.exec(
      `reset role;update auth.users set email='confirmed@example.invalid',email_confirmed_at=now() where id='${a}';set role authenticated`,
    );
    const reward = await claim("email.v1");
    assert.equal(reward.crates.length, 5);
    assert(reward.crates.every((c) => c.type === "star1"));
    assert.deepEqual(await claim("email.v1"), reward);
    const game = (await db.query("select game_state from user_saves")).rows[0]
      .game_state;
    assert.equal(game.focusPoints, 51);
    assert.equal(game.unopenedCrates.length, 5);
    await db.exec(`reset role;set test.uid='${b}';set role authenticated`);
    if (upgrade) {
      await db.query("insert into user_saves values($1,'{}','{}',now())", [b]);
      await assert.rejects(claim("email.v1"));
    } else {
      const snapshot = {
        journey: { events: ["dashboard.v1", "study.v1"] },
        focusPoints: 51,
      };
      for (let i = 0; i < 2; i++)
        await db.query("select import_journey($1,$2,'{}')", [b, snapshot]);
      await claim("study.v1");
      assert.equal(
        (
          await db.query("select game_state from user_saves where user_id=$1", [
            b,
          ])
        ).rows[0].game_state.focusPoints,
        51,
      );
    }
    await assert.rejects(db.query("select levelia_delete_request($1)", [a]));
    await db.exec("reset role");
    await assert.rejects(db.query("select levelia_erasure_plan($1)", [a]));
    await db.query("select levelia_delete_request($1)", [a]);
    await db.query(
      "insert into storage.objects values($1,$2,'topup-receipts')",
      [a + "/x", b],
    );
    await assert.rejects(db.query("select levelia_erasure_plan($1)", [a]));
    await db.query("update storage.objects set owner_id=$1", [a]);
    assert.deepEqual(
      (await db.query("select levelia_erasure_plan($1) as files", [a])).rows[0]
        .files,
      [a + "/x"],
    );
    await assert.rejects(db.query("delete from auth.users where id=$1", [a]));
    await assert.rejects(
      db.query("update user_saves set game_state='{}' where user_id=$1", [a]),
    );
    await db.query("insert into study_groups values(1,$1),(2,$2)", [a, b]);
    await db.query(
      "insert into study_group_members values(1,$1),(1,$2),(2,$2)",
      [a, b],
    );
    await db.query("insert into awarded_seasons values($1)", [
      JSON.stringify([{ user_id: a }, { user_id: b }]),
    ]);
    await db.exec("truncate storage.objects");
    await db.query("delete from auth.users where id=$1", [a]);
    assert.deepEqual((await db.query("select user_id from user_saves")).rows, [
      { user_id: b },
    ]);
    assert.deepEqual(
      (await db.query("select * from study_group_members")).rows,
      [{ group_id: 2, user_id: b }],
    );
    assert.deepEqual(
      (await db.query("select winners from awarded_seasons")).rows[0].winners,
      [{ user_id: b }],
    );
    console.log(
      "PASS PostgreSQL fixture",
      upgrade ? "legacy" : "fresh",
      "rerun, ownership, stale writes, idempotence, verification",
    );
  } finally {
    await db.close();
  }
}
run(false)
  .then(() => run(true))
  .catch((e) => {
    console.error(e.message, e.detail);
    process.exitCode = 1;
  });

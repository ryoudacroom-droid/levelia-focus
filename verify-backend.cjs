const assert = require("node:assert/strict");
const fs = require("node:fs");
const { PGlite } = require("@electric-sql/pglite");
const dir = "supabase/migrations/";
const read = (prefix) => {
  const matches = fs.readdirSync(dir).filter(f => f.startsWith(prefix));
  assert.equal(matches.length, 1, prefix);
  return fs.readFileSync(dir + matches[0], "utf8");
};
const a = "00000000-0000-4000-8000-000000000001";
const b = "00000000-0000-4000-8000-000000000002";
const g = "00000000-0000-4000-8000-000000000003";
const c = "00000000-0000-4000-8000-000000000004";
const fields = "id username display_name general_level general_exp boost_count season_level season_exp season_id season_leaderboard_exp monthly_general_exp monthly_period_id yearly_general_exp yearly_period_id equipped_title equipped_frame equipped_name_color role is_promoter is_first_trial top3_finishes updated_at".split(" ");
async function run() {
  const db = new PGlite("memory://");
  const exec = async sql => {
    const body = sql.replace(/^begin;\s*/im,"").replace(/commit;\s*$/i,"");
    assert.doesNotMatch(body,/^\s*(commit|end transaction|rollback)\s*;/im);
    await db.exec(body);
  };
  const rows = async sql => (await db.query(sql)).rows;
  const value = async sql => (await rows("select " + sql + " as result"))[0].result;
  const asUser = uid => exec(`reset role; set test.uid='${uid}'; set role authenticated;`);
  const fails = async (sql, pattern) => {
    await db.exec("savepoint expected_failure");
    await assert.rejects(db.query(sql), pattern);
    await db.exec("rollback to expected_failure; release expected_failure");
  };
  try {
    await db.exec("begin");
    await exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid')::uuid $$;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);
      create schema storage; create table storage.objects(name text,owner_id text,bucket_id text);`);
    await exec(fs.readFileSync("supabase/schema.sql","utf8"));
    await exec(read("20261220_leader"));
    await exec(read("20261220_rewards").split("-- 10.")[0]);
    const store = read("20261220_topup");
    await exec(store.slice(store.indexOf("-- 2. Single-row"), store.indexOf("-- 4. Alter promo_codes")));
    await exec(store.slice(store.indexOf("alter table public.store_settings enable"), store.indexOf("-- 6. Store")));
    for (const prefix of ["20261227_", "20261230_"]) {
      await exec(read(prefix).match(/alter table public.topup_orders\s+add column[^;]+;/i)[0]);
    }
    const phase4 = read("20261227_");
    await exec(phase4.slice(phase4.indexOf("-- 6. Extend Direct Gift"), phase4.indexOf("-- 7. Extend promo_codes")));
    await exec(`grant execute on function public.owner_send_direct_gift(uuid,text,text,text,text,int,int,int,int,text,int,int,text) to authenticated;`);
    await exec(read("20261221_unify_weekly").split("-- 3.")[0]);
    for (const prefix of ["20261228_", "20261232_", "20261233_", "20270101000000_", "20270101000100_"]) await exec(read(prefix));
    await exec(`alter table profiles add column email text, add column recovery_email text, add column private_metadata jsonb;
      grant all on user_saves, levelia_private.accounts to anon;
      grant select(email) on profiles to authenticated;
      insert into auth.users values('${a}','a@example.invalid',now(),'{}'),('${b}','b@example.invalid',now(),'{}'),('${c}','c@example.invalid',now(),'{}');
      insert into profiles(id,username,display_name,email) values('${b}','bob','B','b@example.invalid');`);
    await exec(read("20270102000000_"));
    // Verify forward-only idempotency on re-application
    await exec(read("20270102000000_"));
    assert.equal(await value("has_function_privilege('service_role','levelia_erasure_plan(uuid)','execute')"),true);
    assert.equal(await value("has_function_privilege('authenticated','levelia_erasure_plan(uuid)','execute')"),false);
    await exec(`insert into topup_orders(user_id,package_id,currency,amount,instapay_ref,receipt_path)
      values('${a}','crates_3star_2','EGP',10,'sample','${a}/sample');
      update profiles set role='owner' where id='${b}'`);
    for (const table of ["user_saves","profiles","levelia_private.accounts","levelia_private.claims","levelia_private.throttles","user_inbox","study_material_bodies","study_reward_ledger","topup_orders","promo_codes","promo_code_redemptions","study_groups","study_group_members"]) {
      assert.equal(await value(`has_table_privilege('anon','${table}','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_any_column_privilege('anon','${table}','SELECT,INSERT,UPDATE,REFERENCES')`),false,table);
    }
    await exec("set role anon");
    assert.equal(await value("(select count(*)::int from app_settings)"),1);
    assert.equal(await value("(select count(*)::int from store_settings)"),1);
    await asUser(a);
    assert.equal((await value("get_leaderboard('weekly_season')")).caller,null);
    await exec(`insert into profiles(id,username) values('${a}','alice') on conflict(id) do update set username=excluded.username;
      insert into user_saves(user_id,game_state,study_hub_state) values('${a}','{"focusPoints":1}','{}');
      update user_saves set study_hub_state='{"tabs":2}' where user_id=auth.uid();`);
    assert.deepEqual(await rows("select study_hub_state from user_saves"),[{study_hub_state:{tabs:2}}]);
    assert.equal(await value("has_column_privilege('profiles','email','SELECT')"),false);
    assert.deepEqual(await rows("select reset_nonce from profiles"),[{reset_nonce:0}]);
    const clientColumns = fs.readFileSync("src/lib/storage.ts", "utf8")
      .match(/export const PROFILE_SELECT_COLS =\s*"([a-z_0-9, ]+)"/)[1];
    const [profile] = await rows(`insert into profiles(id,username,equipped_title) values(auth.uid(),'alice','ex-owner-title')
      on conflict(id) do update set username=excluded.username, equipped_title=excluded.equipped_title returning ${clientColumns}`);
    assert.equal(profile.reset_nonce,0);
    assert.equal(profile.role,"user");
    assert.equal(profile.equipped_title,null);
    await fails(`insert into user_saves(user_id,game_state,study_hub_state) values('${b}','{}','{}')`, /row-level security/);
    await fails(`update user_saves set user_id='${b}'`, /row-level security/);
    const profiles = await rows("select * from public.public_profiles order by username");
    assert.equal(profiles.length,2);
    assert.deepEqual(Object.keys(profiles[0]).sort(),[...fields].sort());
    assert.equal(profiles[0].display_name,null);
    for (const board of ["weekly_season","monthly_general","yearly_general"]) {
      const dto = await value(`get_leaderboard('${board}')`);
      assert.equal(dto.board_type, board);
      assert.equal(dto.total_players,2);
      assert.deepEqual(dto.caller,{user_id:a,rank:1,score:0});
      assert.deepEqual(Object.keys(dto.entries[0]).sort(),[...fields,"rank","score"].sort());
      assert.equal(dto.entries.find(r=>r.id===b).display_name,"B");
      assert.equal(dto.entries[0].equipped_frame,null);
    }
    // A failure after the receipt insert must undo the receipt and account flag.
    await exec(`reset role; update levelia_private.accounts set erasing=true where uid='${a}'; set role authenticated`);
    await fails("select claim_journey('email.v1')",/account removal in progress/);
    await exec("reset role");
    assert.equal(await value("(select count(*)::int from levelia_private.claims)"),0);
    await exec(`update levelia_private.accounts set erasing=false where uid='${a}'; set role authenticated`);
    for (const key of ["study.v1","email.v1"]) {
      const first = await value(`claim_journey('${key}',true)`);
      assert.deepEqual(await value(`claim_journey('${key}')`),first);
    }
    const game = await value("(select game_state from user_saves)");
    assert.equal(game.focusPoints,51);
    assert.equal(game.unopenedCrates.length,5);
    assert(game.unopenedCrates.every(c=>c.type==="star1"));
    assert.equal((await value("sync_first_trial_inbox_gift(false,false)")).inserted,true);
    assert.equal((await value("sync_first_trial_inbox_gift(true,true)")).inserted,false);
    assert.equal(await value("(select count(*)::int from user_inbox)"),1);
    await exec(`insert into study_groups(id,code,host_id) values('${g}','ABC123',auth.uid());
      insert into study_group_members(group_id,user_id,username,avatar_id) values('${g}',auth.uid(),'alice','starter');`);
    await asUser(b);
    assert.deepEqual(await rows("select user_id from user_saves"),[]);
    assert.deepEqual(await rows("update user_saves set game_state='{}' returning user_id"),[]);
    await exec(`insert into study_group_members(group_id,user_id,username,avatar_id) values('${g}',auth.uid(),'bob','starter');`);
    await asUser(a);
    await exec("update study_groups set status='running'");
    await asUser(b);
    assert.deepEqual(await rows("select status from study_groups"),[{status:"running"}]);
    assert.equal((await rows("select username from study_group_members")).length,2);
    assert.equal((await rows("select reset_nonce from profiles")).length,2);
    const badge = await value(`owner_set_user_badges('${a}','user',true,1)`);
    assert.deepEqual(Object.keys(badge).sort(),[...fields,"reset_nonce"].sort());
    const orders = await value("owner_list_topup_orders()");
    assert.equal(orders[0].email,null);
    assert.equal(orders[0].username,"alice");
    // Existing owner self-upsert preserves role='owner' and ex-owner-* cosmetics
    const [ownerSaved] = await rows(`insert into profiles(id,username,equipped_title,equipped_frame,equipped_name_color)
      values(auth.uid(),'bob','ex-owner-title','ex-owner-frame','ex-owner-color')
      on conflict(id) do update set username=excluded.username, equipped_title=excluded.equipped_title,
        equipped_frame=excluded.equipped_frame, equipped_name_color=excluded.equipped_name_color
      returning ${clientColumns}`);
    assert.equal(ownerSaved.role,"owner");
    assert.equal(ownerSaved.equipped_title,"ex-owner-title");
    assert.equal(ownerSaved.equipped_frame,"ex-owner-frame");
    assert.equal(ownerSaved.equipped_name_color,"ex-owner-color");
    // Owner direct gifts (multiple) & promo codes remain unaffected by First Trial unique index
    const gift1 = await value(`owner_send_direct_gift('${a}','Gift 1','هدية 1','Body 1','نص 1',1,0,0,0,null,0,100,null)`);
    const gift2 = await value(`owner_send_direct_gift('${a}','Gift 2','هدية 2','Body 2','نص 2',2,0,0,0,null,0,200,null)`);
    assert.equal(gift1.source_type,"gift");
    assert.equal(gift2.source_type,"gift");
    const createdPromo = await value(`owner_create_promo_code('HARDEN26','Test','اختبار',1,0,0,0,null,null,10)`);
    assert.equal(createdPromo.code,"HARDEN26");
    assert.equal((await value("owner_list_promo_codes()")).length,1);
    assert.equal((await value("owner_set_first_trial_open(false)")).is_open,false);
    // Regular user can redeem promo code, and new sign-up named hamzaelsheikh cannot escalate role or cosmetics
    await asUser(a);
    assert.equal((await value("redeem_promo_code('HARDEN26')")).ok,true);
    assert.equal(await value("(select count(*)::int from user_inbox)"),4);
    await asUser(c);
    const [newSignup] = await rows(`insert into profiles(id,username,equipped_title) values(auth.uid(),'hamzaelsheikh','ex-owner-title') returning ${clientColumns}`);
    assert.equal(newSignup.role,"user");
    assert.equal(newSignup.equipped_title,null);
    // Owner reset succeeds and claim_journey stays once-only idempotent afterwards
    await asUser(b);
    assert.equal((await value(`owner_reset_user('${a}')`)).reset_nonce,1);
    await asUser(a);
    assert.deepEqual(await value("claim_journey('study.v1',true)"),{fp:50});
    assert.equal(await value("(select coalesce((game_state->>'focusPoints')::int,0) from user_saves)"),0);
    await exec(`reset role; select levelia_delete_request('${a}');
      insert into storage.objects values('${a}/sample','${a}','topup-receipts');
      savepoint large_plan;
      insert into storage.objects select '${a}/'||i,'${a}','topup-receipts' from generate_series(1,1000) i`);
    await fails(`select levelia_erasure_plan('${a}')`,/review required/);
    assert.equal(await value(`(select erasing from levelia_private.accounts where uid='${a}')`),false);
    await db.exec("rollback to large_plan; set role service_role");
    assert.deepEqual(await value(`levelia_erasure_plan('${a}')`),[a+"/sample"]);
    console.log("PASS private ACLs, saves, DTOs, retry payouts, group lobby and running membership");
  } finally {
    await db.exec("rollback");
    assert.equal(await value("to_regclass('public.user_saves')"),null);
    await db.close();
  }
}
run().catch(e=>{console.error(e.code,e.message.slice(0,200),e.position);process.exitCode=1});

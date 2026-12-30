const assert = process.getBuiltinModule("node:assert/strict");
const fs = process.getBuiltinModule("node:fs");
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
  const { PGlite } = await import("@electric-sql/pglite");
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
    // Compare the previous RPC with the upgraded one inside the same database.
    await db.exec("savepoint portrait_test; reset role");
    await exec(read("20261229_").split("-- 2.")[0]);
    await exec(read("20261231_owen").slice(read("20261231_owen").indexOf("create or replace function")));
    await exec(`update user_saves set game_state =
      '{"focusPoints":123,"avatar":{"ownedIds":["cyber_runner","formal_girl"]}}'
      where user_id='${a}';
      update profiles set role='user', season_id=to_char(now() at time zone 'UTC','IYYY-"W"IW'),
        season_leaderboard_exp=case when id='${a}' then 90 else 80 end;
      update profiles set updated_at=now()-interval '1 minute' where id='${a}';`);
    const board = () => value("get_leaderboard('weekly_season')");
    const equip = id => value(`equip_avatar('${id}')`);
    const portrait = async () => (await board()).entries.find(row => row.id===a);
    await asUser(b);
    const old = await board();
    assert.equal(old.entries.length,2);
    assert.equal(old.entries[0].id,a);
    await exec("reset role");
    const upgrade = read("20270103000000_");
    await exec(upgrade);
    await exec(upgrade);
    const verified = read("20270104000000_");
    const issue = id => exec(`select owner_send_direct_gift('${a}','test','test','test','test',p_avatar_id=>'${id}')`);
    await exec(`reset role; update profiles set role='owner' where id='${b}'`);
    await asUser(b);
    await issue("cyber_runner");
    await exec(`reset role; update user_inbox set claimed=true,claimed_at=now() where user_id='${a}' and source_type='gift'`);
    await exec(verified);
    await exec(verified);
    const access = read("20270105000000_");
    await exec(access);
    await exec(access);
    assert.equal(await value("(select count(*)::int from levelia_private.avatar_review)"),1);
    await asUser(a);
    assert.equal((await equip('formal_girl')).reason,'LOCKED');
    assert.equal((await equip('cyber_runner')).ok,true);
    await exec(`update user_saves set game_state='{"focusPoints":999999,"avatar":{"ownedIds":["kaito"],"selectedId":"kaito"}}'`);
    assert.equal((await equip("kaito")).reason,"LOCKED");
    assert.deepEqual(await value("my_avatar_access()"),{ uid:a, items:["cyber_runner"] });
    assert.equal((await portrait()).avatar_id,"cyber_runner");
    for (const sql of [
      "insert into levelia_private.avatar_rights(uid,item,evidence) values(auth.uid(),'kaito','fake')",
      "update levelia_private.avatar_equipped set item='kaito'",
      "update user_inbox set claimed=true", "update topup_orders set status='approved'",
      "update store_settings set pricing_config='{}'",
      "select owner_send_direct_gift(auth.uid(),'x','x','x','x',p_avatar_id=>'kaito')"
    ]) await fails(sql,/permission denied|Owner access/);
    await asUser(b);
    assert.deepEqual(await rows("select * from my_avatar_rights()"),[]);
    await fails(`insert into levelia_private.avatar_rights values('${a}','kaito','fake')`,/permission denied/);
    await issue("formal_girl");
    await exec(`reset role;
      update user_inbox set claimed=true,claimed_at=now() where user_id='${a}' and source_type='gift';
      update user_inbox set claimed=true where user_id='${a}' and source_type='gift';
      update profiles set role='user' where id='${b}';
      update user_saves set game_state=jsonb_set(game_state,'{focusPoints}','123') where user_id='${a}'`);
    assert.equal(await value("(select count(*)::int from levelia_private.avatar_rights)"),2);
    await asUser(a);
    assert.equal((await rows("select * from my_avatar_rights()")).length,2);
    assert((await Promise.all([equip("formal_girl"),equip("formal_girl")])).every(x=>x.ok));
    await asUser(b);
    assert.equal((await portrait()).avatar_id,"formal_girl");
    await exec("reset role; update levelia_private.avatar_policy set starters_only=true");
    await asUser(a);
    assert.equal((await equip('formal_girl')).reason,'LOCKED');
    assert.deepEqual(await value("my_avatar_access()"),{ uid:a, items:[] });
    assert.equal((await portrait()).avatar_id,"arcane_mage");
    await exec("reset role; update levelia_private.avatar_policy set starters_only=false");
    await asUser(b);
    assert.equal((await portrait()).avatar_id,"formal_girl");
    await exec("reset role; update levelia_private.avatar_rights set revoked_at=now() where item='formal_girl'");
    await exec(verified);
    await asUser(b);
    assert.equal((await portrait()).avatar_id,"arcane_mage");
    await asUser(a);
    assert.equal((await equip("formal_girl")).reason,"LOCKED");
    await exec("reset role; update levelia_private.avatar_rights set revoked_at=null; set role anon");
    for (const sql of ["select my_avatar_access()","select my_avatar_rights()","select equip_avatar('formal_girl')","select get_leaderboard('weekly_season')"])
      await fails(sql,/permission denied/);
    await exec("reset role");
    console.log("PASS private grants, idempotent replay, spoofed save, restricted mode, rollback, revocation, guest");

    await exec("set role anon");
    await fails("select get_leaderboard('weekly_season')",/permission denied/);
    await asUser(b);
    const upgraded = await board();
    assert.equal(upgraded.entries[0].avatar_id,"formal_girl");
    for (const entry of upgraded.entries) delete entry.avatar_id;
    assert.deepEqual(upgraded,old);
    assert.deepEqual(await rows("select * from user_saves"),[]);
    await asUser(a);
    assert.equal((await equip("cyber_runner")).ok,true);
    assert.equal((await equip("kaito")).reason,"LOCKED");
    await asUser(b);
    assert.equal((await portrait()).avatar_id,"cyber_runner");
    assert.equal((await portrait()).rank,1);
    await asUser(a);
    assert.equal((await portrait()).avatar_id,"cyber_runner");
    assert.equal((await equip("formal_girl")).ok,true);
    await asUser(b);
    assert.equal((await portrait()).avatar_id,"formal_girl");
    await exec(`reset role;
      insert into auth.users(id,email,raw_user_meta_data)
        select md5(i::text)::uuid,i||'@example.invalid','{}' from generate_series(1,105) i;
      insert into profiles(id,username,season_id,season_leaderboard_exp,updated_at)
        select md5(i::text)::uuid,'player_'||i,to_char(now() at time zone 'UTC','IYYY-"W"IW'),
          case when i <= 3 then 100 else 0 end,now()+i*interval '1 second' from generate_series(1,105) i;`);
    await asUser(b);
    const large = await board();
    assert.equal(large.total_players,107);
    assert.equal(large.entries.length,100);
    assert.deepEqual(large.entries.slice(0,4).map(e=>e.rank),[1,1,1,4]);
    assert.equal(large.entries[3].avatar_id,"formal_girl");
    for (const type of ["weekly_season","monthly_general","yearly_general"]) {
      const dto = await value(`get_leaderboard('${type}')`);
      assert.deepEqual(Object.keys(dto.entries[0]).sort(),[...fields,"rank","score","avatar_id"].sort());
    }
    await asUser(a);
    assert.equal((await equip("male_scholar")).ok,true);
    assert.equal((await equip("female_guardian")).reason,"COOLDOWN");
    assert.equal((await portrait()).avatar_id,"arcane_mage");
    for (const id of ["","not_in_catalog","kaito"]) {
      await exec(`update user_saves set game_state=jsonb_set(game_state,'{avatar,selectedId}','"${id}"')`);
      assert.equal((await portrait()).avatar_id,"arcane_mage");
    }
    assert.equal(await value("(select game_state->>'focusPoints' from user_saves)"),"123");
    await exec(`insert into study_groups(id,code,host_id) values('${g}','TEST04',auth.uid());
      insert into study_group_members(group_id,user_id,username,avatar_id) values('${g}',auth.uid(),'alice','arcane_mage');`);
    await asUser(b);
    await exec(`insert into study_group_members(group_id,user_id,username,avatar_id) values('${g}',auth.uid(),'bob','female_sage');`);
    await exec("update study_group_members set avatar_id='kaito' where user_id=auth.uid()");
    assert.equal(await value("(select avatar_id from study_group_members where user_id=auth.uid())"),"arcane_mage");
    await asUser(a);
    await exec("update study_group_members set avatar_id='formal_girl' where user_id=auth.uid()");
    assert.equal(await value("(select avatar_id from study_group_members where user_id=auth.uid())"),"formal_girl");
    // Simulate the historical package constraint and review in the disposable DB only.
    await exec("reset role");
    await exec(phase4.slice(phase4.indexOf("-- 2. Expand"), phase4.indexOf("-- 3.")));
    await exec(`insert into topup_orders(user_id,package_id,currency,amount,instapay_ref,receipt_path)
      values('${a}','avatar_formal_girl','EGP',10,'qa-legacy','${a}/qa-legacy')`);
    const proofs = () => value("(select count(*)::int from levelia_private.avatar_rights where item='formal_girl' and revoked_at is null)");
    assert.equal(await proofs(), 1);
    await exec("update topup_orders set status='approved' where instapay_ref='qa-legacy'");
    assert.equal(await proofs(), 1);
    await exec(`update topup_orders set status='approved', reviewed_by='${b}', reviewed_at=now() where instapay_ref='qa-legacy';
      update topup_orders set status='approved' where instapay_ref='qa-legacy'`);
    assert.equal(await proofs(), 2);
    const groupAvatar = () => value(`(select avatar_id from study_group_members where user_id='${a}')`);
    await exec("update topup_orders set status='rejected' where instapay_ref='qa-legacy'");
    assert.equal(await proofs(), 1);
    assert.equal(await groupAvatar(), "formal_girl");
    for (const change of [
      "delete from levelia_private.avatar_rights where item='formal_girl' and revoked_at is null",
      `update levelia_private.avatar_rights set uid='${b}' where item='formal_girl' and revoked_at is null`,
      "update levelia_private.avatar_rights set item='kaito' where item='formal_girl' and revoked_at is null",
      "update levelia_private.avatar_policy set starters_only=true",
      `update store_settings set pricing_config='{"avatar_formal_girl":{"adminOnly":true}}' where id=1`,
    ]) {
      await db.exec("savepoint rights_change");
      await exec(change);
      assert.equal(await groupAvatar(), "arcane_mage", change);
      await db.exec("rollback to rights_change; release rights_change");
    }
    await db.exec("savepoint old_portrait");
    await exec(`drop trigger check_group_avatar on study_group_members;
      update study_group_members set avatar_id='kaito' where user_id='${a}'`);
    await exec(access);
    assert.equal(await groupAvatar(), "arcane_mage");
    await exec(`update profiles set role='admin' where id='${a}';
      update study_group_members set avatar_id='character_01' where user_id='${a}'`);
    assert.equal(await groupAvatar(), "character_01");
    await exec(`update profiles set role='user' where id='${a}'`);
    assert.equal(await groupAvatar(), "arcane_mage");
    await db.exec("rollback to old_portrait; release old_portrait");
    console.log("PASS order reversal, proof deletion and transfer, old portraits, store, role and policy changes");
    await exec("update levelia_private.avatar_rights set revoked_at=now() where item='formal_girl'");
    assert.equal(await proofs(), 0);
    await asUser(b);
    assert.equal(await groupAvatar(), "arcane_mage");
    await asUser(a);
    assert.equal((await equip("formal_girl")).reason, "LOCKED");
    assert.deepEqual(await value("my_avatar_access()"), {uid:a, items:["cyber_runner"]});
    assert.equal(await value("(select game_state->>'focusPoints' from user_saves)"), "123");
    console.log("PASS pending, incomplete review, duplicate approval, partial and final lobby revocation");
    await db.exec("rollback to portrait_test; release portrait_test");
    console.log("PASS leaderboard appearance, two identities, legacy DTO, ACL, retries, ties and limit");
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

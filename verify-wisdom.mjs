import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {advanceWisdom, restoreWisdom, wisdomKey} from "./src/lib/wisdom.ts";

const rows = JSON.parse(readFileSync("src/lib/wisdom.json","utf8"));
const ids = rows.map(x=>x.id);
const clean = s => s.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const event = {visible:true, entering:true, focus:"", resting:false, finish:"", delta:0};
function fixture() {
  let seed = 117;
  const rng = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  let state = restoreWisdom(null,ids,rng);
  return {
    get state(){return state;},
    reopen(){state=restoreWisdom(JSON.stringify(state),ids,rng);},
    step(props={}) {advanceWisdom(state,{...event,...props},ids,rng);return state.current;}
  };
}
test("bilingual library has 1000 unique, complete entries",()=>{
  assert.equal(rows.length,1000);
  for(const row of rows){
    assert.match(row.id,/^wisdom-\d{4}$/);
    assert.match(row.topic,/^[a-z]+$/);
    assert.match(row.ar,/\p{Script=Arabic}/u);
    assert.match(row.en,/[A-Za-z]/);
  }
  for(const key of ["id","ar","en"]) assert.equal(new Set(rows.map(x=>clean(x[key]))).size,1000);
});
test("two shuffled cycles including restart and cycle boundary",()=>{
  const x=fixture();
  const seq=Array.from({length:2000},(_,i)=>{
    if(i===500||i===1444){const before=x.state; x.reopen(); assert.deepEqual(x.state,before);}
    return x.step({delta:300000});
  });
  for(const start of [0,1000]) assert.deepEqual(new Set(seq.slice(start,start+1000)),new Set(ids));
  assert.notEqual(seq[999],seq[1000]);
  const fixed=restoreWisdom(null,["a","b"],()=>0);
  fixed.current="a";fixed.seen=["b","a"];fixed.remaining=[];
  advanceWisdom(fixed,{...event,delta:300000},["a","b"],()=>0);
  assert.equal(fixed.current,"b");
});
test("foreground clock, background exclusion, threshold and same screen",()=>{
  const x=fixture(),a=x.step();
  const exit=delta=>x.step({visible:false,entering:false,delta});
  exit(120000);
  x.reopen();
  assert.equal(x.step(),a);
  exit(179000);assert.equal(x.step(),a);
  exit(1000);const b=x.step();assert.notEqual(a,b);
  assert.equal(x.step({entering:false,delta:1200000}),b);
  exit(0);assert.notEqual(x.step(),b);
  assert.equal(x.state.seen.length,3);
});
test("focus, pause, resume, cancellation, finish, automatic rest and deferred slot",()=>{
  const x=fixture(),a=x.step();
  for(const delta of [600000,1500000,3600000,7200000]){
    assert.equal(x.step({focus:"A",delta}),a);x.reopen();
  }
  assert.equal(x.step(),a);assert.equal(x.state.elapsed,0);
  x.step({focus:"B"});
  const b=x.step({finish:"B",resting:true,entering:false});
  assert.notEqual(a,b);
  x.reopen();assert.equal(x.step({finish:"B"}),b);
  x.step({focus:"C"});x.step({finish:"C",visible:false});
  assert.equal(x.step({focus:"D"}),b);
  assert.equal(x.step({focus:"D",finish:"C"}),b);
  x.step({finish:"D",visible:false});
  const c=x.step(); assert.notEqual(c,b);
  assert.equal(x.step({finish:"D",resting:true}),c);
  assert.equal(x.state.seen.length,3);
});
test("repair, changed catalog, scoped accounts and memory",()=>{
  const x=fixture();
  for(let i=0;i<5;i++)x.step({delta:300000});
  const next=[...ids.filter(id=>id!==x.state.seen[0]),"new"];
  const s=restoreWisdom(JSON.stringify(x.state),next,()=>0);
  assert.deepEqual(s.seen,x.state.seen.slice(1));
  assert(s.remaining.includes("new"));
  assert.deepEqual(new Set([...s.seen,...s.remaining]),new Set(next));
  for(const raw of ["{", "null", "42", "[]", "{}"])assert.equal(restoreWisdom(raw,ids).remaining.length,1000);
  const accounts=new Map(["guest","A","B"].map(id=>[wisdomKey(id),fixture()]));
  assert.equal(accounts.size,3);accounts.get(wisdomKey("A")).step();
  assert.equal(accounts.get(wisdomKey("B")).state.seen.length,0);
});
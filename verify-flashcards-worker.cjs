/* eslint-disable @typescript-eslint/no-require-imports */
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {webpack}=require("next/dist/compiled/webpack/webpack");
const {archive,longArchive}=require("./verify-flashcards-import.cjs");
const {runFixture}=require("./verify-flashcards-browser.cjs");

async function browserTest(Library,study,commitStudy,createWorker,large){
  const results=[];
  const check=(ok,key)=>{if(!ok)throw Error(key);};
  async function job(owner,files,select,mode){
    const worker=createWorker(),id=crypto.randomUUID();
    let resolve,reject;
    worker.onerror=e=>reject(Error(e.message));
    worker.onmessage=e=>{
      const {phase,error,processed}=e.data;
      if(mode==="cancel" && phase==="staging" && processed)worker.postMessage({action:"cancel"});
      if(phase==="error")reject(Error(error));
      if(["selection","review","done","download"].includes(phase))resolve(e.data);
    };
    function send(action,values={}){
      return new Promise((res,rej)=>{
        resolve=res;reject=rej;worker.postMessage({action,owner,job:id,...values});
      });
    }
    const db=new Library(owner);
    try{
      const scan=await send("open",{files});
      const picked=await send("select",{keys:[select]});
      const reviewed=await send("review",{quality:"balanced"});
      if(mode==="convert"){
        const output=[];
        let part=await send("export");
        for(;;){
          output.push(new File([part.part],part.index+".levelia"));
          if(part.last)break;
          part=await send("next");
        }
        return output;
      }
      if(mode==="conflict"){check(reviewed.conflicts===1,"edit conflict");return;}
      const saved=await send("save");
      check(picked.count===saved.applied && saved.applied===reviewed.count,"count mismatch");
      results.push([owner,scan.count,saved.applied,reviewed.media,reviewed.peak]);
    }finally{
      worker.terminate();await db.discard(id);db.close();
    }
  }
  const source=async name=>[new File([await fetch(name).then(r=>r.blob())],name)];
  const legacy=await source("legacy.apkg"),modern=await source("modern.apkg");
  await job("single",legacy,"t:English::Travel::Airport");
  const db=new Library("single");
  const q={text:"",pack:"",filter:"all"};
  const first=await db.browse(q,0,10);
  check(first.total===1,"unselected leaked");
  check((await db.browse({...q,text:"tag:English::Travel::Airport"},0,10)).total===1,"tag filter");
  const card=first.rows[0].card;
  const {note,files}=await db.detail(card.note);
  await db.save({...note,front:"Personal"},files,note);
  await job("single",modern,"*","conflict");
  await job("single",modern,"t:Electrical_Circuits::DC::Ohm");
  const both=await db.browse(q,0,10);
  check(both.total===2 && both.rows.some(r=>r.card.id===card.id && r.card.question==="Personal"),"reimport");
  check((await db.usage()).media===4096,"dedup");
  const portable=await job("desktop",modern,"*","convert");
  await job("mobile",portable,"*");
  const groups=new Library("mobile");
  const restored=await groups.browse(q,0,3);
  check(restored.total===2,"portable");
  const pack=restored.packs[0],at=Date.now();
  const firstView=await study(groups,pack,"start",at);
  await commitStudy(groups,firstView,{kind:"grade",rating:3,times:{recall:100,total:200}},at+200);
  const progress=async()=>groups.run(false,async r=>JSON.stringify([
    await r.get("progress",firstView.card.id),await r.history(firstView.card.id)
  ]));
  const graded=await progress();
  await job("mobile",modern,"*");
  check((await groups.browse(q,0,3)).total===2 && await progress()===graded,"reimport changed history");
  await groups.run(true,r=>r.put("preferences","no-new:"+pack,"1"));
  check((await study(groups,pack,"refresh",at+601000)).card?.id===firstView.card.id,"due work hidden");
  const duplicate=[new File([JSON.stringify({version:1,collection:"dup",notes:[
    {id:"n",front:"Q",back:"A"},{id:"n",front:"Q",back:"A"}
  ]})],"dups.json")];
  await job("duplicate",duplicate,"*");
  check((await new Library("duplicate").browse(q,0,2)).total===1,"duplicate");
  const input=n=>[new File([JSON.stringify({version:1,collection:"test",notes:Array.from({length:n},(_,i)=>({
    id:"n"+i,front:"Question "+i,back:"Answer",pack:"Physics",tags:[i%2?"Physics::DC":"Physics::AC"]
  }))})],"data.json")];
  await job("cancel",input(1000),"*","cancel").then(()=>{throw Error("expected abort");},e=>check(/abort/i.test(e.message),"abort reason "+e));
  await job("mobile",input(1000),"*","cancel").then(()=>{throw Error("expected abort");},e=>check(/abort/i.test(e.message),"interruption"));
  check((await groups.browse(q,0,3)).total===2 && await progress()===graded,"interrupted import damaged library");
  const cancelled=new Library("cancel");
  check(Object.values(await cancelled.usage()).every(n=>!n),"cancel left rows");
  if(large){
    const start=performance.now(),big=new Library("large");
    let beats=0,lag=0,last=start,peak=0;
    const timer=setInterval(()=>{beats++;lag=Math.max(lag,performance.now()-last);last=performance.now();},50);
    const sample=setInterval(async()=>{peak=Math.max(peak,(await navigator.storage.estimate()).usage);},500);
    await job("large",input(30001),"*");
    const saved=await big.browse(q,0,1);
    check(saved.total===30001 && saved.packs.length>300,"large import");
    const view=await study(big,saved.packs[0],"start");
    check(view.counts[0]===20,"admission");
    const sizes=await big.usage();
    clearInterval(timer);clearInterval(sample);
    results.push({total:saved.total,packs:saved.packs.length,sizes,ms:Math.round(performance.now()-start),beats,maxGap:Math.round(lag),peakOrigin:peak});
  }
  return "WORKER_OK "+JSON.stringify(results);
}

async function test(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"levelia-worker-"));
  const ui=process.argv.includes("--ui");
  let server;
  try{
    const entry=path.join(dir,"test.js");
    fs.writeFileSync(entry,ui?`
      import {verifyImportUI} from "ui";
      window.fixture=verifyImportUI(location.search.includes("ar")).catch(e=>"FAILED "+e.stack+" "+document.body.innerText.slice(0,250));`:`
      import {Library} from "cards/library";
      import {study,commitStudy} from "cards/study";
      const test=${browserTest.toString()};
      window.fixture=test(Library,study,commitStudy,()=>new Worker(new URL("cards/import-entry.js",import.meta.url),{type:"module"}),${process.argv.includes("--many")}).catch(e=>"FAILED "+e.stack);`);
    const stats=await new Promise((resolve,reject)=>webpack({
      mode:"production",target:"web",entry,optimization:{minimize:false},devtool:false,
      resolve:{extensions:[".ts",".tsx",".js",".mjs"],alias:{cards:path.resolve("src/lib/flashcards"),ui:path.resolve("verify-flashcards-ui.ts")}},
      module:{rules:[{test:/\.tsx?$/,loader:require.resolve("./verify-flashcards-browser.cjs")}]},
      output:{path:dir,filename:"app.js"}
    },(err,out)=>err?reject(err):resolve(out)));
    if(stats.hasErrors())throw Error(stats.toString({all:false,errors:true}));
    await archive(path.join(dir,"legacy.apkg"),false);await archive(path.join(dir,"modern.apkg"),true);
    if(ui){
      await longArchive(path.join(dir,"long.apkg"));
      await longArchive(path.join(dir,"long-modern.apkg"),true,11000,9400);
      const css=path.join("out","_next","static","chunks");
      fs.writeFileSync(path.join(dir,"style.css"),fs.readdirSync(css).filter(f=>f.endsWith(".css")).map(f=>fs.readFileSync(path.join(css,f),"utf8")).join("\n"));
    }
    fs.writeFileSync(path.join(dir,"index.html"),'<meta charset="utf-8">'+(ui?'<link rel="stylesheet" href="style.css">':'')+'<body><script src="app.js"></script>');
    const allowed=new Set(fs.readdirSync(dir).filter(s=>s!=="test.js"));
    server=require("node:http").createServer((req,res)=>{
      const name=req.url.slice(1).split("?")[0];
      if(!allowed.has(name)){res.writeHead(404);res.end();return;}
      res.setHeader("Content-Security-Policy","default-src 'self'; style-src 'self' 'unsafe-inline'; media-src blob:; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'");
      res.setHeader("Content-Type",name.endsWith(".css")?"text/css":name.endsWith(".js")?"text/javascript":name.endsWith(".wasm")?"application/wasm":name.endsWith(".html")?"text/html":"application/octet-stream");
      fs.createReadStream(path.join(dir,name)).pipe(res);
    });
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    for(const width of ui?[1366,360]:[360]){
      const result=await runFixture(path.join(process.env.ProgramFiles,"Google/Chrome/Application/chrome.exe"),dir,
        "http://127.0.0.1:"+server.address().port+"/index.html"+(ui&&width===360?"?ar":""),ui||process.argv.includes("--many")?600000:120000,width);
      if(!result.startsWith(ui?"UI_OK":"WORKER_OK"))throw Error(result);
      console.log(result);
    }
  }finally{
    server?.close();
    if(path.dirname(dir)===os.tmpdir()&&path.basename(dir).startsWith("levelia-worker-"))fs.rmSync(dir,{recursive:true,maxRetries:5});
  }
}
test().catch(e=>{console.error(e);process.exitCode=1;});

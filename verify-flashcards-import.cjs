/* eslint-disable @typescript-eslint/no-require-imports */
const assert=require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path"), os=require("node:os");
const {DatabaseSync}=require("node:sqlite");
const {zstdCompressSync}=require("node:zlib");
const {ZipWriter,Uint8ArrayReader}=require("@zip.js/zip.js/index-native.js");
const {Writable}=require("node:stream");
const ts=require("typescript");

const answer=(length,i)=>(i+" نهاية").padStart(length,"A");
function fixture(modern,count,answerLength=0,cloze=false){
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE cards(id INTEGER PRIMARY KEY,nid,did,ord); CREATE TABLE notes(id INTEGER PRIMARY KEY,guid,mid,tags,flds);");
  const model={flds:[{name:"Front"},{name:"Back"}],tmpls:[{qfmt:"{{Front}}",afmt:"{{FrontSide}}<hr>{{Back}}"}]};
  if(cloze)model.tmpls[0]={qfmt:"{{cloze:Front}}",afmt:"{{cloze:Front}}<hr>{{Back}}"};
  if(modern){
    db.exec("CREATE TABLE decks(id INTEGER PRIMARY KEY,name);CREATE TABLE templates(ntid,ord,config);CREATE TABLE fields(ntid,ord,name);INSERT INTO fields VALUES(1,0,'Front'),(1,1,'Back'); INSERT INTO decks VALUES(1,'English'||char(31)||'Travel');");
    const {qfmt,afmt}=model.tmpls[0];
    db.prepare("INSERT INTO templates VALUES(1,0,?)").run(Buffer.concat([Buffer.from([10,qfmt.length]),Buffer.from(qfmt),Buffer.from([18,afmt.length]),Buffer.from(afmt)]));
  }else{
    db.exec("CREATE TABLE col(models,decks)");
    db.prepare("INSERT INTO col VALUES(?,?)").run(JSON.stringify({1:model}),JSON.stringify({1:{name:"English::Travel"}}));
  }
  const n=db.prepare("INSERT INTO notes VALUES(?,?,1,?,?)"),c=db.prepare("INSERT INTO cards VALUES(?,?,1,0)");
  for(let i=0;i<count;i++){
    const ref=i===2?"missing.wav":(i<2?"0.wav":i+".wav");
    if(cloze){
      n.run(1,"shared","医学","{{c1::قلب}} {{c2::心}}<img src='heart.png'>\x1fشرح");
      db.exec("INSERT INTO cards VALUES(2,1,1,1)");
    }else if(answerLength)n.run(i+1,"guid"+i,"Medicine::Clinical","Q"+i+"\x1f"+answer(answerLength,i));
    else n.run(i+1,"guid"+i,i%2?"English::Travel::Airport":"Electrical_Circuits::DC::Ohm", "Q"+i+"[sound:"+ref+"]\x1fA"+i);
    c.run(i+1,i+1);
  }
  const bytes=db.serialize();db.close();return bytes;
}
async function archive(filename,modern,large=false){
  const count=large?2861:3, length=large?1048576:4096;
  const zip=new ZipWriter(Writable.toWeb(fs.createWriteStream(filename)),{useWebWorkers:false,zip64:large});
  const write=(name,data)=>zip.add(name,new Uint8ArrayReader(modern&&name!=="meta"?zstdCompressSync(data):data),
    {level:modern||/^\d+$/.test(name)?0:6});
  if(modern)await write("meta",Buffer.from([8,3]));
  await write(modern?"collection.anki21b":"collection.anki2",fixture(modern,count));
  const map={},proto=[];
  const wav=Buffer.alloc(length);
  wav.write("RIFF");wav.writeUInt32LE(length-8,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);
  wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(22050,24);wav.writeUInt32LE(44100,28);
  wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(length-44,40);
  for(let j=44;j<length;j+=2)wav.writeInt16LE(Math.round(1500*Math.sin(j*.027)),j);
  for(let i=0;i<count;i++){
    wav.writeUInt16LE(i,44);
    const name=i+".wav";map[i]=name;
    if(modern)proto.push(Buffer.from([10,5+name.length,10,name.length]),Buffer.from(name),Buffer.from([16,128,32]));
    await write(String(i),wav);
  }
  await write("media",modern?Buffer.concat(proto):Buffer.from(JSON.stringify(map)));
  await zip.close();
}
async function longArchive(file,modern=false,count=11000,length=4000){
  const zip=new ZipWriter(Writable.toWeb(fs.createWriteStream(file)),{useWebWorkers:false});
  const bytes=fixture(modern,count,length);
  await zip.add(modern?"collection.anki21b":"collection.anki2",
    new Uint8ArrayReader(modern?zstdCompressSync(bytes):bytes),{level:modern?0:6});
  await zip.close();
  return bytes.length;
}
module.exports={archive,longArchive};
async function verify(){
  const core=await import("@zip.js/zip.js/lib/zip-core-native.js");
  const binary=fs.readFileSync(require.resolve("sql.js/dist/sql-wasm-browser.wasm"));
  require.extensions[".ts"]=(m,p)=>{
    const source=fs.readFileSync(p,"utf8").replace('locateFile:()=>new URL("sql.js/dist/sql-wasm-browser.wasm",import.meta.url).href','locateFile:()=>""');
    const load=m.require.bind(m);
    m.require=id=>id==="@zip.js/zip.js/lib/zip-core-native.js"?core:load(id);
    m._compile(ts.transpileModule(source,{compilerOptions:{
      module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,p);
  };
  const init=require("sql.js/dist/sql-wasm-browser.js");
  await init({wasmBinary:binary});
  const {apkg}=require("./src/lib/flashcards/apkg");
  const {prepareMedia,optimize}=require("./src/lib/flashcards/import-media");
  const {parts,portable,portableProblem}=require("./src/lib/flashcards/portable");
  const {NotePages}=require("./src/lib/flashcards/note-pages");
  const {organize,add,empty,textSource,plain,safeName}=require("./src/lib/flashcards/sources");
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"levelia-archive-"));
  try{
    if(process.argv.includes("--long-notes")){
      for(const modern of [false,true]){
        const count=11000,length=modern?9400:4000;
        const file=path.join(dir,"long-"+modern+".apkg");
        const sqliteBytes=await longArchive(file,modern,count,length);
        const pages=new NotePages();
        let processed=0;
        const source=await apkg(await fs.openAsBlob(file),{pages,progress:n=>{processed=n;}});
        assert.equal(processed,count);
        assert.equal(source.items.length,count);
        assert.deepEqual(source.issues,[]);
        organize(source.items,"deck");
        for(const i of [0,512,10999,1]){
          const item=source.items[i];
          assert.ok(pages.bytes(item.draft)>=length);
          const draft=await pages.read(item.draft);
          assert.equal(draft.front,"Q"+i);
          assert.equal(draft.back,answer(length,i));
          assert.deepEqual(draft.tags,["Medicine::Clinical"]);
        }
        const files=[];
        assert.equal(portableProblem(source.items,pages),modern?"data volume":undefined);
        if(modern)await assert.rejects(parts(source.items,source.read,pages).next(),/data volume/);
        const selected=modern?source.items.slice(-6000):source.items;
        for await(const part of parts(selected,source.read,pages))files.push(part.file);
        const readPages=new NotePages();
        const restored=await portable(files.reverse(),readPages);
        assert.equal(restored.items.length,selected.length);
        for(const index of [0,512,selected.length-1]){
          const item=restored.items[index],i=count-selected.length+index;
          assert.equal(item.source.noteId,"guid"+i);
          assert.equal((await readPages.read(item.draft)).back,answer(length,i));
        }
        console.log({modern,count,length,sqliteBytes,processed,restored:restored.items.length,parts:files.length,peakRssKiB:process.resourceUsage().maxRSS});
      }
    }
    {
      const file=path.join(dir,"cloze.apkg");
      const zip=new ZipWriter(Writable.toWeb(fs.createWriteStream(file)),{useWebWorkers:false});
      const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64");
      for(const [name,data] of [["collection.anki2",fixture(false,1,0,true)],["media",Buffer.from('{"0":"heart.png"}')],["0",png]])
        await zip.add(name,new Uint8ArrayReader(data));
      await zip.close();
      const pages=new NotePages();
      const source=await apkg(await fs.openAsBlob(file),{pages,progress:()=>{}});
      assert.deepEqual(source.items.map(i=>i.slot),["c1","c2"]);
      assert.equal(source.items[0].draft,source.items[1].draft);
      assert.equal(source.items[0].draft.front,"");
      assert.equal((await pages.read(source.items[1].draft)).front,"{{c1::قلب}} {{c2::心}}");
      assert.equal((await prepareMedia(await source.read("heart.png"),"original")).file.type,"image/png");
    }
    for(const mode of process.argv.includes("--large")?["large"]:["legacy","modern"]){
      const file=path.join(dir,mode+".apkg");
      await archive(file,mode==="modern",mode==="large");
      const input=await fs.openAsBlob(file);
      const start=performance.now();
      let peak=process.memoryUsage().rss,beats=0;
      const timer=setInterval(()=>{beats++;peak=Math.max(peak,process.memoryUsage().rss);},10);
      try{
        const source=await apkg(input);
        assert.equal(source.items.length,mode==="large"?2860:2);
        assert.match(source.issues[0],/missing media/);
        organize(source.items,"topic");
        const all=[];
        for await(const piece of parts(source.items.slice(0,2),source.read))all.push(piece.file);
        const restored=await portable(all);
        assert.equal(restored.items.length,2);assert.equal(restored.sizes.size,1);
        const media=await prepareMedia(await restored.read("0.wav"),"balanced");
        assert.equal(media.file.type,"audio/wav");
        const providerFile=await restored.read("0.wav");
        Object.defineProperty(providerFile,"slice",{value:()=>{throw Error("provider-backed slice");}});
        const detached=await prepareMedia(providerFile,"original");
        assert.equal(detached.id,media.id);
        assert.deepEqual(await detached.file.arrayBuffer(),await providerFile.arrayBuffer());
        await assert.rejects(()=>portable([new Blob([all[0].slice(0,-1)])]));
        console.log({mode,bytes:input.size,ms:Math.round(performance.now()-start),peakRSS:peak,beats,entries:source.sizes.size,
          selected:2,uniqueMedia:restored.sizes.size,portableBytes:all[0].size});
      }finally{clearInterval(timer);}
    }
    assert.throws(()=>safeName("../x"),/path/);
    assert.throws(()=>plain('<img src="https://invalid.example/x">',[]),/path/);
    assert.equal(plain("<script>run()</script><style>html{display:none}</style><b>safe</b>",[]),"safe");
    const bomb=Buffer.alloc(24);
    bomb.writeUInt32BE(0x89504e47);bomb.writeUInt32BE(8192,16);bomb.writeUInt32BE(8192,20);
    await assert.rejects(()=>prepareMedia(new Blob([bomb]),"original"),/pixels/);
    const sample=empty();
    add(sample,{namespace:"test",collectionId:"course",noteId:"42"},
      {kind:"cloze",front:"{{c2::one}} {{c5::two}}",back:"",pack:"DC",tags:["Engineering::DC"],media:[]},["x.wav","y.wav"]);
    assert.deepEqual(sample.items.map(item=>item.ordinal),[1,4]);
    const split=[];
    for await(const part of parts(sample.items,async()=>new Blob([new Uint8Array(11*1024*1024)])))split.push(part.file);
    assert.equal(split.length,2);
    await assert.rejects(()=>portable(split.slice(1)));
    assert.deepEqual((await portable(split.reverse())).items.map(item=>item.slot),["c2","c5"]);
    const bad=new Blob([new Uint8Array(120000)],{type:"image/jpeg"});
    assert.equal(await optimize(bad),bad);
    const s=empty();
    for(let i=0;i<30001;i++)add(s,{namespace:"test",collectionId:"x",noteId:String(i)},
      {kind:"basic",front:"Q"+i,back:"A",pack:"Deck",tags:[],media:[]},[]);
    organize(s.items,"topic");
    const counts=new Map();
    for(const item of s.items)counts.set(item.pack,(counts.get(item.pack)||0)+1);
    assert.equal(s.items.length,30001);assert.ok(Math.max(...counts.values())<=80);
    console.log("30001 cards",counts.size,"packs",Math.min(...counts.values()),Math.max(...counts.values()));
    for(const sep of [",","\t"]){
      const result=await textSource(new File(["id"+sep+"front"+sep+"back\n1"+sep+'"line\n2"'+sep+"أهلا"],sep===","?"a.csv":"a.tsv"),
        {id:0,front:1,back:2,deck:-1,tags:-1,collection:"test"});
      assert.equal(result.result.items[0].draft.front,"line\n2");
    }
  }finally{
    if(path.dirname(dir)===os.tmpdir()&&path.basename(dir).startsWith("levelia-archive-"))fs.rmSync(dir,{recursive:true,maxRetries:5});
  }
}
if(require.main===module)verify().catch(e=>{console.error(e);process.exitCode=1;});

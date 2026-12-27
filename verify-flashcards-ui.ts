import { createElement } from "react";
import { createRoot } from "react-dom/client";
import LibraryView from "./src/components/flashcards/LibraryView";
import { Library } from "./src/lib/flashcards/library";

// Run with node verify-flashcards-worker.cjs --ui after the static build.
export async function verifyImportUI(ar:boolean){
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const owner=crypto.randomUUID(),db=new Library(owner),target=document.createElement("main");
  document.body.append(target);
  const query={pack:"",filter:"all" as const,text:""};
  const file=new File([await fetch(ar?"long-modern.apkg":"long.apkg").then(r=>r.blob())],"long.apkg");
  const mount=()=>{
    const root=createRoot(target);
    root.render(createElement(LibraryView,{owner,ar,back:()=>{}}));
    return root;
  };
  let root=mount();
  function check(ok:unknown,label:string){if(!ok)throw Error(label);}
  async function wait(test:()=>unknown,label:string){
    const end=Date.now()+180000;
    while(!test()){
      const alert=document.querySelector('[role="alert"]');
      if(Date.now()>end||(alert&&!alert.textContent?.includes("64 MiB")))throw Error(label);
      await new Promise(resolve=>setTimeout(resolve,60));
    }
  }
  const button=(s:string)=>Array.from(document.querySelectorAll("button")).find(b=>b.textContent===s&&!b.disabled);
  async function click(label:string){await wait(()=>button(label),label);button(label)!.click();}
  const fits=()=>check(document.documentElement.scrollWidth<=innerWidth,"horizontal overflow");
  async function review(){
    await click(t("Import","استيراد"));
    await wait(()=>target.querySelector("input[type=file]"),"file picker");
    const input=target.querySelector<HTMLInputElement>("input[type=file]")!,data=new DataTransfer();
    data.items.add(file);input.files=data.files;input.dispatchEvent(new Event("change",{bubbles:true}));
    await click(t("Select all","اختيار الكل"));
    await wait(()=>target.querySelector("section strong")?.textContent?.includes("11000"),"selection count");
    const labels=Array.from(target.querySelectorAll("label bdi"),b=>b.textContent);
    const indices=["09","10","11","100"].map(n=>labels.findIndex(s=>s?.endsWith(" · "+n)));
    check(indices.every((n,i)=>n>=0&&(!i||n>indices[i-1])),"numeric sorting");
    fits();
    await click(t("Check selection","مراجعة الاختيار"));
    await wait(()=>button(t("Confirm import","تأكيد الاستيراد")),"review");
    check(!!button(t("Convert to portable pack","تحويل لحزمة محمولة"))===!ar,"portable export limit");
    if(ar)check(target.innerText.includes("64 MiB"),"portable warning");
    check(!target.querySelector("details[open]")&&!target.innerText.includes("Q0"),"preview hidden");
    check(!(await db.browse(query,0,1)).total,"no activation before confirmation");
  }
  try{
    await review();await click(t("Cancel","إلغاء"));
    await review();
    const start=performance.now();
    await click(t("Confirm import","تأكيد الاستيراد"));
    await wait(()=>button(t("Library","المكتبة"))&&target.innerText.includes("11000"),"save");
    const saveMs=Math.round(performance.now()-start);
    root.unmount();root=mount();
    await click(t("Browse cards","تصفّح البطاقات"));
    await wait(()=>target.innerText.includes("11000"),"reopen");
    const input=target.querySelector<HTMLInputElement>("input[type=search]")!;
    for(const q of ["Q0","Q10999"]){
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input,q);
      input.dispatchEvent(new Event("input",{bubbles:true}));
      await wait(()=>target.querySelector('[aria-label$=" '+q+'"]'),"find "+q);
      fits();
    }
    await click(t("← Back","→ رجوع"));
    await wait(()=>target.querySelector("summary"),"expand deck");
    target.querySelector("summary")!.click();
    await click(t("Study","ذاكر"));
    await wait(()=>button(t("Reveal answer","كشف الإجابة")),"prompt");
    check(!document.querySelector("footer bdi")&&!document.body.innerText.includes("AAAA"),"answer hidden");
    await click(t("Reveal answer","كشف الإجابة"));
    await wait(()=>document.querySelectorAll("footer bdi").length===4,"intervals");
    check(document.body.innerText.includes("AAAA"),"answer shown");
    fits();
    document.querySelectorAll<HTMLButtonElement>("footer button")[2].click();
    await wait(()=>button(t("Undo","تراجع")),"grade");
    await click(t("Back","رجوع"));
    await wait(()=>target.querySelector("summary"),"return");
    const events=await db.run(false,r=>r.count("events"));
    check(events===1,"one recorded grade");
    return "UI_OK "+JSON.stringify({ar,width:innerWidth,saveMs,cards:11000,events});
  }finally{root.unmount();db.close();}
}

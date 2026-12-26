import type { McqQuestion } from "../../types/study";
import { normalize,type Draft } from "./content";
import type { SourceNote } from "./identity";

export type Candidate={source:SourceNote;draft:Draft;selected:boolean;existing?:string};
const dependent=/\b(following|statements?|assertions?|correct option|incorrect option|it|they|he|she|above|below|options?|choices?|pictured|figure|diagram|chart|image|passage|excerpt|these|those|this|given table|both [a-h]|neither [a-h]|all of|none of|[a-h] (?:and|or) [a-h])\b|مما يأتي|مما ياتي|ما يلي|مما يلي|العبارات|البدائل|الإجابات|كل ما|كلاهما|كلا من|جميعها|الصور|هذا|هذه|الآتية|الاتية|التال[يى]|السابقة|ما سبق|الخيارات|الصورة|الشكل|الرسم|الجدول|النص المرفق|جميع ما|كل من|أعلاه|ادناه|أدناه|[<>]|https?:|\[sound:/iu;
const label=/^(?:[a-hأابجدهو]|true|false|صح|خطأ|yes|no|نعم|لا|both|neither|all|none)[.)]?$/iu;

export function candidates(questions:McqQuestion[],answers:Record<string,number>,collectionId:string){
  const out:Candidate[]=[],seen=new Set<string>();
  for(const q of questions){
    const choice=Object.hasOwn(answers,q.id)?answers[q.id]:undefined;
    if(choice===undefined||!Number.isInteger(choice)||!q.options[choice]||choice===q.correctIndex||q.visualReference)continue;
    const front=q.stem.trim(),back=q.options[q.correctIndex]?.trim();
    if(!front || !back || q.options.length<2 || q.options.some(o=>!o.trim()) || !q.id || !/[?؟]$/.test(front) || front.split(/\s+/).length<3 ||
       !/^(?:what|when|where|who|how|why|which|name|ما|متى|أين|اين|من|كم|كيف|لماذا|أي|اي)\s/iu.test(front) ||
       dependent.test(front+" "+back) || /^(?:which (?:one )?(?:is|are) (?:not )?(?:true|false|correct|incorrect)|what is (?:it|correct)|أيها صحيح)[?؟]$/iu.test(front) || /(?:^|\s)[A-Hأبجد]\s*(?:and|or|و|أو|[+&])\s*[A-Hأبجد](?:$|\s)/iu.test(back) || label.test(back) || /^[A-Hأبجد][.)-]\s/iu.test(back) ||
       /[?؟].+[?؟]|\n\s*[A-Hأبجد][.)]/iu.test(front) ||
       new Set(q.options.map(normalize)).size!==q.options.length || !Number.isInteger(q.correctIndex))continue;
    const key=JSON.stringify([normalize(front),normalize(back)]);
    if(seen.has(key))continue;
    seen.add(key);
    out.push({source:{namespace:"levelia-mcq",collectionId,noteId:q.id},selected:true,
      draft:{kind:"basic",front,back,explanation:q.explanation,pack:"",tags:[],media:[]}});
  }
  return out;
}

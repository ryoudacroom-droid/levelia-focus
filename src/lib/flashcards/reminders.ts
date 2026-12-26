import type { Library } from "./library";

export const day=86400000;
export type Reminder={disabled?:boolean;until?:number;days?:number;dismissed?:string};
export function reason(cards:number,reviews:number,total:number,age:number,pressure:boolean,days=14){
  if(!total)return "";
  if(pressure)return "storage";
  if(cards>=100)return "import";
  if(age===Infinity)return "first";
  if(cards>=10||reviews>=50)return "activity";
  return age>=days*day?"age":"";
}
export async function backupStatus(db:Library){
  const space=await navigator.storage?.estimate?.().catch(()=>undefined);
  const pressure=!!space?.quota && (space.usage??0)>space.quota*.9;
  return db.run(false,async(r,m)=>{
    const [total,cards,reviews]=await Promise.all([r.count("cards"),r.count("preferences","dirty-card:"),r.count("preferences","dirty-grade:")]);
    const full=m.receipt?.fullAt??(m.receipt?.kind==="full"?m.receipt.at:undefined);
    return {total,cards:full?cards:total,reviews,full,pressure,at:m.receipt?.at};
  });
}

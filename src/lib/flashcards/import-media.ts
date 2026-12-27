import { MiB, requireValid, digest } from "./sources";

export type Quality="lite"|"balanced"|"original";
function identify(data:Uint8Array){
  const v=new DataView(data.buffer,data.byteOffset,data.byteLength);
  const str=(offset:number,length:number)=>String.fromCharCode(...data.subarray(offset,offset+length));
  function image(type:string,w:number,h:number){
    requireValid(w>0 && h>0 && w<=8192 && h<=8192 && w*h<=16000000,"pixels");
    return {type,w,h};
  }
  if(v.getUint32(0)===0x89504e47)return image("image/png",v.getUint32(16),v.getUint32(20));
  if(str(0,3)==="GIF")return image("image/gif",v.getUint16(6,true),v.getUint16(8,true));
  if(v.getUint16(0)===0xffd8){
    for(let i=2;i<data.length-8 && data[i]===255;){
      const marker=data[i+1],len=v.getUint16(i+2);
      if([192,193,194].includes(marker))return image("image/jpeg",v.getUint16(i+7),v.getUint16(i+5));
      if(len<2||marker===218)break;
      i+=len+2;
    }
  }
  if(str(8,4)==="WEBP"){
    const tag=str(12,4);
    if(tag==="VP8X")return image("image/webp",1+(v.getUint32(24,true)&0xffffff),1+(v.getUint32(27,true)&0xffffff));
    if(tag==="VP8 ")return image("image/webp",v.getUint16(26,true)&16383,v.getUint16(28,true)&16383);
    if(tag==="VP8L")return image("image/webp",1+(v.getUint32(21,true)&16383),1+((v.getUint32(21,true)>>>14)&16383));
  }
  if(str(0,3)==="ID3" || (v.getUint16(0)&0xffe0)===0xffe0)return {type:"audio/mpeg"};
  if(str(0,4)==="OggS")return {type:"audio/ogg"};
  if(str(0,4)==="RIFF" && str(8,4)==="WAVE")return {type:"audio/wav"};
  if(str(4,4)==="ftyp" && /^M4A/.test(str(8,4)))return {type:"audio/mp4"};
  throw Error("unsupported media");
}

// Only try opaque photographic JPEGs. Keep every pixel dimension and compare
// the decoded result, including a local error ceiling for sharp text edges.
export async function optimize(original:Blob){
  if(original.type!=="image/jpeg" || original.size<100000)return original;
  try{
    const bitmap=await createImageBitmap(original);
    const {width:w,height:h}=bitmap;
    try{
      if(w*h>4000000)return original;
      const canvas=new OffscreenCanvas(w,h),ctx=canvas.getContext("2d",{willReadFrequently:true});
      if(!ctx)return original;
      ctx.drawImage(bitmap,0,0);
      const result=await canvas.convertToBlob({type:"image/webp",quality:.96});
      if(result.type!=="image/webp" || result.size>=original.size)return original;
      const before=ctx.getImageData(0,0,w,h).data;
      const check=await createImageBitmap(result);
      try{ctx.drawImage(check,0,0);}finally{check.close();}
      const after=ctx.getImageData(0,0,w,h).data;
      let sum=0;
      for(let i=0;i<after.length;i++){
        const delta=Math.abs(before[i]-after[i]);
        if(delta>26)return original;
        sum+=delta*delta;
      }
      return sum/after.length<6?result:original;
    }finally{bitmap.close();}
  }catch{return original;}
}

export async function prepareMedia(blob:Blob,quality:Quality){
  requireValid(blob.size<=24*MiB && blob.size>=12,"media limit");
  const bytes=new Uint8Array(await blob.arrayBuffer());
  const {type}=identify(bytes);
  // WebView cannot persist slices backed by a content:// picker grant in
  // IndexedDB (InvalidBlob). The bounded bytes are already here for hashing.
  const original=new Blob([bytes],{type});
  if(type.startsWith("image/") && typeof createImageBitmap==="function"){
    const bitmap=await createImageBitmap(original).catch(()=>undefined);
    requireValid(bitmap,"unsupported media");
    const pixels=bitmap.width*bitmap.height;
    bitmap.close();
    requireValid(pixels<=16000000,"pixels");
  }
  const file=quality==="balanced"?await optimize(original):original;
  const id=await digest(file===original?bytes:new Uint8Array(await file.arrayBuffer()));
  return {original,file,id};
}

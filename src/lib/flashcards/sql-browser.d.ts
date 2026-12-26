declare module "sql.js/dist/sql-wasm-browser.js" {
  type Value=string|number|Uint8Array|null;
  export default function init(options:{locateFile:()=>string}):Promise<{Database:new(bytes:Uint8Array)=>{
    run(sql:string):void;
    prepare(sql:string):{step():boolean;get():Value[];free():void};
    close():void;
  }}>;
}

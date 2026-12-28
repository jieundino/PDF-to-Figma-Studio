declare module 'tesseract.js-core/tesseract-core-lstm.js' {
  interface TessBaseAPI {
    Init(dataPath:null,languages:string,mode:number):number;
    SetVariable(key:string,value:string):boolean;
    SetImageFile(orientation:number,angle:number):number;
    Recognize(monitor:null):number;
    GetTSVText(page:number):string;
    GetUTF8Text():string;
    Clear():void;
    End():void;
  }
  interface TessModule {
    TessBaseAPI:new()=>TessBaseAPI;
    FS:{writeFile(path:string,data:Uint8Array):void;unlink(path:string):void;};
    destroy(api:TessBaseAPI):void;
  }
  export default function core(options:{wasmBinary:Uint8Array;printErr:(message:string)=>void}):Promise<TessModule>;
}

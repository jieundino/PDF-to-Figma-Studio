import initCore from 'tesseract.js-core/tesseract-core-lstm.js';
import { koreanSpacing, type OcrWord } from './ocr-spacing';

declare const STUDIO_OCR_ASSETS:{wasm:string;kor:string;eng:string;};
type Module=Awaited<ReturnType<typeof initCore>>;
type API=InstanceType<Module['TessBaseAPI']>;
type Line={x:number;y:number;r:number;b:number;words:OcrWord[];};
const bytes=(encoded:string)=>Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
const languages=['kor','eng'] as const;

async function openEngine(){
  if(typeof WebAssembly==='undefined'||typeof DecompressionStream==='undefined')throw Error('이 환경에서는 로컬 OCR 런타임을 사용할 수 없습니다.');
  const module=await initCore({wasmBinary:bytes(STUDIO_OCR_ASSETS.wasm),printErr:message=>console.warn('OCR',message)});
  for(const language of languages){
    const compressed=new Blob([bytes(STUDIO_OCR_ASSETS[language])]).stream();
    const data=await new Response(compressed.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    module.FS.writeFile('/'+language+'.traineddata',new Uint8Array(data));
  }
  const api=new module.TessBaseAPI();
  try{
    if(api.Init(null,languages.join('+'),1)!==0)throw Error('한국어·영어 OCR 모델 초기화에 실패했습니다.');
    api.SetVariable('user_defined_dpi','220');
    return {module,api};
  }catch(error){api.End();module.destroy(api);throw error;}
}

function parseTsv(tsv:string,nativeText:string,w:number,h:number,scale:number){
  const lines=new Map<string,Line>();
  const lineBounds=new Map<string,{x:number;y:number;r:number;b:number}>();
  for(const row of tsv.split('\n')){
    const [level,page,block,paragraph,line,,left,top,width,height,confidence,...content]=row.split('\t');
    if(level!=='4'&&level!=='5')continue;
    const [x,y,a,b,score]=[left,top,width,height,confidence].map(Number);
    if(![x,y,a,b,score].every(Number.isFinite)||a<=0||b<=0)continue;
    const id=[page,block,paragraph,line].join('-');
    if(level==='4'){lineBounds.set(id,{x,y,r:x+a,b:y+b});continue;}
    const text=content.join('\t').trim();
    if(!text||score<25)continue;
    const entry=lines.get(id)||{x,y,r:x+a,b:y+b,words:[]};
    entry.x=Math.min(entry.x,x);entry.y=Math.min(entry.y,y);
    entry.r=Math.max(entry.r,x+a);entry.b=Math.max(entry.b,y+b);
    entry.words.push({text,score});lines.set(id,entry);
  }
  const result:Studio.Element[]=[];
  const nativeLines=nativeText.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  const aligned=nativeLines.length===lineBounds.size;
  const nativeById=new Map([...lineBounds.keys()].map((id,i)=>[id,aligned?nativeLines[i]:undefined]));
  for(const [id,line] of lines){
    const native=nativeById.get(id);
    const spacing=koreanSpacing(line.words,native);
    const text=spacing.text;
    const confidence=line.words.reduce((a,b)=>a+b.score,0)/line.words.length;
    if(confidence<40)continue;
    const box=lineBounds.get(id)??line;
    const x=Math.max(0,box.x/scale),y=Math.max(0,box.y/scale);
    const width=Math.min(w,box.r/scale)-x,height=Math.min(h,box.b/scale)-y;
    if(width<=0||height<=0)continue;
    result.push({id:'ocr-'+id,kind:'text',name:'OCR · '+text.slice(0,55),text,x,y,w:width,h:height,size:height*1.08,
      font:'Noto Sans KR',style:'Regular',color:'#000000',confidence:Math.round(confidence),
      ocrLayout:{rawText:native,tsvText:spacing.raw,spacesRemoved:spacing.removed,reviewSpacing:spacing.review}});
  }
  return result;
}

export class LocalOcr {
  private engine?:Promise<{module:Module;api:API}>;

  async recognize(png:string,w:number,h:number,scale:number,signal?:AbortSignal){
    const {module,api}=await (this.engine??=openEngine());
    signal?.throwIfAborted();
    await new Promise(resolve=>setTimeout(resolve,0));
    signal?.throwIfAborted();
    module.FS.writeFile('/input',bytes(png));
    try{
      if(api.SetImageFile(1,0)!==0||api.Recognize(null)!==0)throw Error('스캔 이미지 OCR에 실패했습니다.');
      const result=parseTsv(api.GetTSVText(0),api.GetUTF8Text(),w,h,scale);
      signal?.throwIfAborted();
      return result;
    }finally{api.Clear();module.FS.unlink('/input');}
  }

  async close(){
    if(!this.engine)return;
    try{const {module,api}=await this.engine;api.End();module.destroy(api);}
    catch{ /* Initialization failure has already been recorded per page. */ }
    finally{this.engine=undefined;}
  }
}

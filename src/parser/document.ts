import { AnnotationMode, getDocument, version, type PDFPageProxy } from 'pdfjs-dist';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';
import { annotations } from './annotations';
import { type Bounds, type Matrix } from './geometry';
import { readGraphics } from './graphics';
import { canvasSized, png } from './images';
import { digestFile,LocalRanges,rangeThreshold } from './localRanges';
import { LocalOcr } from './ocr';
import { recoverOutlinedType3 } from './outlineText';
import { foldPageBackground } from './pageBackground';
import { textElements } from './text';
import { offlineResources, openWorker } from './workerAdapter';

export const pdfEngine = 'PDF.js '+version;
const textEncoder = new TextEncoder();
const engineIdentity = 'pdfjs-5.4.624-plan-3';
const referenceIdentity = 'pdfjs-5.4.624-plan-1';
const maxInputBytes = 250 * 1024 * 1024;
export const digest = (bytes: Uint8Array) => bytesToHex(sha256(bytes));

export interface SourceDocument {
  filename:string; bytes:number; documentId:string; engine:string; encrypted:boolean|null;
  pages:Studio.CatalogPage[]; worker?:string; workerNote?:string; ranged?:boolean;
  thumbnail(page:number,signal?:AbortSignal):Promise<string>;
  plan(page:number,editable:boolean,reference:boolean,signal?:AbortSignal,ocr?:boolean):Promise<Studio.Plan>;
  close():Promise<void>;
}

type RenderPurpose='thumb'|'reference'|'ocr';
function renderScale(width:number,height:number,purpose:RenderPurpose){
  const choices={thumb:[1,208],reference:[1.5,2048],ocr:[3.1,2300]};
  const [maxScale,maxSide]=choices[purpose];
  return Math.min(maxScale,maxSide/Math.max(width,height));
}

async function render(page:PDFPageProxy, purpose:RenderPurpose, signal?:AbortSignal){
  signal?.throwIfAborted();
  const base=page.getViewport({scale:1});
  const scale=renderScale(base.width,base.height,purpose);
  const viewport=page.getViewport({scale});
  const {canvas,context,close}=canvasSized(viewport.width,viewport.height);
  const task=page.render({canvas,canvasContext:context,viewport,background:'#ffffff'});
  const abort=()=>task.cancel();
  signal?.addEventListener('abort',abort,{once:true});
  try{await task.promise;return png(canvas);}
  finally{signal?.removeEventListener('abort',abort);close();}
}

export async function openSource(file:File, signal?:AbortSignal, onPage?:(n:number,total:number)=>void):Promise<SourceDocument>{
  if(!file.size || file.size>maxInputBytes)throw Error('지원하는 파일 크기는 1바이트 ~ 250 MiB입니다.');
  const head=new Uint8Array(await file.slice(0,1024).arrayBuffer());
  signal?.throwIfAborted();
  const header=new TextDecoder().decode(head);
  if(/%PDF-\d\.\d/.test(header))return openPdf(file,signal,onPage);
  if(/^\s*\{/.test(header))return openJson(file,new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()));
  throw Error('PDF 또는 Studio 호환 JSON 파일의 형식을 확인하세요.');
}

async function openPdf(file:File,signal?:AbortSignal,onPage?:(n:number,total:number)=>void):Promise<SourceDocument>{
  const range=file.size>=rangeThreshold?new LocalRanges(file):undefined;
  const data=range?undefined:new Uint8Array(await file.arrayBuffer());
  const id=data?digest(data):await digestFile(file,signal);
  signal?.throwIfAborted();
  const runtime=await openWorker();
  const localOcr=new LocalOcr();
  const task=getDocument({
    data,range,disableAutoFetch:!!range,disableStream:!!range,rangeChunkSize:256*1024,
    worker:runtime.worker,...offlineResources,fontExtraProperties:true,
    isEvalSupported:false,enableXfa:false,stopAtErrors:true,
    useSystemFonts:false,maxImageSize:20_000_000, canvasMaxAreaInBytes:80_000_000
  });
  // Password-protected documents are identified and rejected without retaining a password.
  let protectedDocument=false;
  let closing:Promise<void>|undefined;
  const close=()=>closing??=task.destroy().finally(()=>runtime.close()).finally(()=>localOcr.close());
  const abort=()=>{void close().catch(()=>{});};
  task.onPassword=()=>{protectedDocument=true;abort();};
  if(range)range.onFailure=abort;
  signal?.addEventListener('abort',abort,{once:true});
  try{
    signal?.throwIfAborted();
    const doc=await task.promise;
    const [meta,labels,config]=await Promise.all([
      doc.getMetadata().catch(()=>null),doc.getPageLabels().catch(()=>null),doc.getOptionalContentConfig({intent:'display'})
    ]);
    const pages:Studio.CatalogPage[]=[];
    for(let n=1;n<=doc.numPages;n++){
      signal?.throwIfAborted();
      const page=await doc.getPage(n);
      const v=page.getViewport({scale:1});
      const title=labels?.[n-1];
      if(!(v.width>0 && v.height>0 && v.width<=100000 && v.height<=100000)) throw Error('지원하지 않는 페이지 크기: '+n);
      pages.push({number:n,title:title&&title!==String(n)?title:'Page '+n,w:v.width,h:v.height,rotation:v.rotation});
      page.cleanup();
      onPage?.(n,doc.numPages);
      if(n%12===0)await new Promise(resolve=>setTimeout(resolve,0));
    }
    return {
      filename:file.name,bytes:file.size,documentId:id,engine:pdfEngine,pages,
      encrypted:meta?!!(meta.info as {EncryptFilterName?:string})?.EncryptFilterName:null,
      worker:runtime.strategy,workerNote:runtime.fallbackReason,ranged:!!range,close,
      async thumbnail(n,signal){
        const page=await doc.getPage(n);
        try{return await render(page,'thumb',signal);}
        finally{page.cleanup();}
      },
      async plan(n,editable,reference,signal,ocr){
        signal?.throwIfAborted();
        const spec=pages[n-1];
        if(!spec)throw Error('Unknown page: '+n);
        const page=await doc.getPage(n);
        const v=page.getViewport({scale:1});
        const m=v.transform as Matrix;
        const bounds:Bounds=[0,0,v.width,v.height];
        const plan:Studio.Plan={
          ...spec,hash:'',identityVersion:engineIdentity,elements:[],
          reference:{id:'reference',kind:'reference',name:'PDF reference',x:0,y:0,w:v.width,h:v.height},
          warnings:[],unsupported:[]
        };
        try{
          if(editable){
            const [text,ops,ann]=await Promise.all([
              page.getTextContent(),page.getOperatorList({annotationMode:AnnotationMode.DISABLE}),page.getAnnotations({intent:'display'})
            ]);
            const graphics=await readGraphics(page,ops,m,bounds,config,signal);
            const runs=textElements(page,text,graphics.paint,m,bounds,graphics.warnings,graphics.issues,graphics.elements);
            const outlineTextIds=runs.filter(run=>run.element.hiddenText).map(run=>run.element.id);
            const outlined=recoverOutlinedType3(runs,graphics.elements,/^Figma\b/i.test(String(
              (meta?.info as {Producer?:string}|undefined)?.Producer??'')));
            if(outlined.recovered||outlined.hidden){
              plan.outlineTextIds=outlineTextIds;
              plan.identityVersion='pdfjs-5.4.624-plan-5';
              graphics.warnings.add(`Type 3 윤곽선 텍스트 ${outlined.recovered}개 편집용으로 복원 · ${outlined.hidden}개는 원본 윤곽선 유지 및 보조 텍스트 숨김`);
            }
            const ordered=[...graphics.elements.filter(item=>!outlined.removed.has(item)),...runs].sort((a,b)=>a.order-b.order);
            const background=foldPageBackground(ordered,v.width,v.height);
            plan.elements=ordered.slice(background.count).map(item=>item.element);
            plan.links=await annotations(doc,ann,m,plan.elements,graphics.issues);
            const imageArea=plan.elements.filter(e=>e.kind==='image').reduce((area,e)=>area+e.w*e.h,0);
            if(!plan.elements.some(e=>e.kind==='text')&&imageArea>=0.62*v.width*v.height){
              if(ocr){
                try{
                  const image=await render(page,'ocr',signal);
                  const lines=await localOcr.recognize(image,v.width,v.height,renderScale(v.width,v.height,'ocr'),signal);
                  if(lines.length){
                    plan.identityVersion=engineIdentity+'-ocr-2';
                    plan.elements.push(...lines);
                    graphics.warnings.add('OCR '+lines.length+'줄 · 기본 숨김 · 정확도를 확인하세요.');
                    const removed=lines.reduce((sum,line)=>sum+(line.ocrLayout?.spacesRemoved??0),0);
                    const review=lines.filter(line=>line.ocrLayout?.reviewSpacing).length;
                    if(removed)graphics.warnings.add('OCR 한글 공백 '+removed+'개 보정 · 원시 텍스트는 선택 페이지 JSON 백업에 포함됩니다.');
                    if(review)graphics.warnings.add('OCR '+review+'줄은 공백 판단이 불확실해 원시 간격을 유지했습니다. 수동으로 확인하세요.');
                  }else plan.ocrError='OCR에서 검토 가능한 텍스트를 찾지 못했습니다.';
                }catch(error){signal?.throwIfAborted();plan.ocrError='로컬 OCR을 실행할 수 없습니다. '+String(error);}
              }else graphics.warnings.add('스캔 추정 페이지입니다. 고급 설정에서 한국어·영어 OCR을 켤 수 있습니다.');
            }
            if(plan.elements.some(e=>e.linkRanges?.some(range=>'page' in range)))
              plan.identityVersion=plan.identityVersion?.replace(engineIdentity,'pdfjs-5.4.624-plan-4');
            if(background.count){
              plan.background=background.color;
              plan.identityVersion=plan.identityVersion?.replace(/-plan-\d+/,'-plan-6');
            }
            plan.warnings=[...graphics.warnings];
            plan.unsupported=[...graphics.issues];
          }
          if(reference){
            try{plan.reference.data=await render(page,'reference',signal);}
            catch(error){signal?.throwIfAborted();plan.referenceError=String(error);}
          }
          plan.hash=digest(textEncoder.encode(JSON.stringify([plan.identityVersion,n,spec.w,spec.h,plan.elements,plan.unsupported,
            ...(plan.background?[plan.background]:[])])));
          return plan;
        }finally{page.cleanup();}
      }
    };
  }catch(error){
    await close().catch(()=>{});
    if(protectedDocument)throw Error('암호가 필요한 PDF입니다. 보호를 해제한 사본을 선택하세요.');
    if(range?.failure)throw range.failure;
    throw error;
  }finally{signal?.removeEventListener('abort',abort);}
}

export function forMode(plan:Studio.Plan,mode:Studio.Mode):Studio.Plan{
  if(!plan.identityVersion||mode==='editable')return plan;
  // The reference checkpoint is independent of whether editable analysis also ran.
  const hash=digest(textEncoder.encode(JSON.stringify([referenceIdentity,'reference',plan.number,plan.w,plan.h,1])));
  return {...plan,identityVersion:referenceIdentity,hash,elements:[],warnings:[],unsupported:[],links:[]};
}

function openJson(file:File,source:string):SourceDocument{
  const doc=JSON.parse(source) as Studio.DocumentPlan;
  if(doc?.schema!==1||!/^[a-f0-9]{64}$/i.test(doc.documentId)||!Array.isArray(doc.pages)||!doc.pages.length)
    throw Error('지원하지 않는 JSON 스키마입니다.');
  const plans=new Map<number,Studio.Plan>();
  for(const plan of doc.pages){
    if(!plan||!Number.isInteger(plan.number)||plan.number<1||plans.has(plan.number)||
      !(plan.w>0&&plan.h>0)||!Array.isArray(plan.elements)||!plan.reference||typeof plan.hash!=='string'||
      !Array.isArray(plan.warnings)||!Array.isArray(plan.unsupported))throw Error('JSON 페이지 데이터가 유효하지 않습니다.');
    plans.set(plan.number,plan);
  }
  const get=(n:number)=>{const p=plans.get(n);if(!p)throw Error('Unknown page: '+n);return p;};
  return {
    documentId:doc.documentId.toLowerCase(),filename:typeof doc.filename==='string'?doc.filename:file.name,
    bytes:Number.isFinite(doc.bytes)?doc.bytes:file.size,engine:doc.engine||'Studio JSON',encrypted:null,
    pages:[...plans.values()].map(({number,title,w,h})=>({number,title,w,h})),
    async thumbnail(n){return get(n).reference.data||'';},
    async plan(n){return get(n);},async close(){plans.clear();}
  };
}

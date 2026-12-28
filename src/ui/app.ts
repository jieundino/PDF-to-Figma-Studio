import { digest,forMode,openSource,pdfEngine,type SourceDocument } from '../parser/document';
import { restoreTypography } from '../parser/typography';
import { comparePng } from './metrics';
import { Previews } from './preview';
import { PluginClient,Timeout } from './rpc';

type Row=Studio.Result&{
  analysisMs?:number; pagePayloadBytes?:number; heapBytes?:number; raster?:number; ocrLines?:number; ocrError?:string;
  sourceUnsupported?:string[]; expectedByKind?:Partial<Record<Studio.Kind,number>>;
};
const element=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const input=(id:string)=>element<HTMLInputElement>(id);
const client=new PluginClient();
let handshake:Promise<void>|undefined;
function connect(){
  if(handshake)return handshake;
  element('connection').textContent='Figma main 연결 확인 중';
  handshake=client.connect().then(()=>{
    element('connection').textContent='Figma main 연결됨';
  },error=>{
    element('connection').textContent='Figma main 연결 확인 실패';
    throw error;
  }).finally(()=>{handshake=undefined;});
  return handshake;
}
const labels:Record<Studio.Status,string>={
  PENDING:'대기',PARSING:'분석 중',IMPORTING:'생성 중',VALIDATING:'검증 중',COMPLETED:'완료',
  PARTIAL:'부분 완료',FAILED:'실패',RETRYING:'재시도 중',CANCELLED:'취소'
};
const retryable=(r:Row|undefined)=>!!r&&(r.status==='FAILED'||r.status==='CANCELLED'||
  (r.status==='PARTIAL'&&(r.missing.length>0||r.errors.length>0)));
let doc:SourceDocument|undefined,previews:Previews|undefined;
let typographyDoc:SourceDocument|undefined;
let chosen=new Set<number>(),results=new Map<string,Row>();
let loading=false,running=false,paused=false,job='',serial=0,abort:AbortController|undefined;
const key=(page:number,mode:string)=>page+':'+mode;
const status=(text:string)=>{element('status').textContent=text;};
const log=(text:string)=>{const field=element('log');field.textContent=(text+'\n'+field.textContent).slice(0,15000);};
const row=(page:number,mode:string,state:Studio.Status):Row=>({
  page,mode,status:state,expected:0,actual:0,missing:[],warnings:[],errors:[],substitutions:[],
  attempts:0,ms:0,visual:'NOT_RUN'
});

function controls(){
  for(const button of document.querySelectorAll<HTMLButtonElement|HTMLInputElement|HTMLSelectElement>('[data-setting]')){
    button.disabled=running||loading||(!doc&&!button.hasAttribute('data-file'));
  }
  element<HTMLButtonElement>('retry').disabled=running||loading||![...results.values()].some(retryable);
  element<HTMLButtonElement>('pause').disabled=!running||!job;
  element<HTMLButtonElement>('cancel').disabled=!running||!job;
  element<HTMLButtonElement>('json').disabled=!results.size;
  element<HTMLButtonElement>('md').disabled=!results.size;
}

async function openFile(file:File|undefined){
  if(!file||running||loading)return;
  loading=true;controls();
  const controller=new AbortController();
  status('파일 확인 중');
  try{
    await previews?.suspend();
    const incoming=await openSource(file,controller.signal,(n,total)=>status(`페이지 정보 읽는 중 · ${n}/${total}`));
    await previews?.close();
    await doc?.close().catch(error=>log(String(error)));
    await clearTypography();
    doc=incoming;chosen=new Set(doc.pages.map(p=>p.number));results=new Map();
    element('filename').textContent=doc.filename;
    const encryption=doc.encrypted===null?'암호화 정보 없음':doc.encrypted?'암호화됨':'암호화 없음';
    element('meta').textContent=`${(doc.bytes/1048576).toFixed(2)} MiB · ${doc.pages.length}페이지 · ${encryption} · ${doc.engine}${doc.ranged?' · 로컬 구간 읽기':''}`;
    if(doc.workerNote)log('PDF.js 내장 호환 모드로 문서를 열었습니다 · '+doc.workerNote.replace(/^Error:\s*/,''));
    input('range').value='';
    element('workspace').hidden=false;
    drawPages(doc);
    drawResults();
    status('분석 준비 완료 · 페이지를 선택해 가져오세요');
  }catch(error){
    previews?.resume();
    log(String(error));status('파일 읽기 실패 · 세부 로그를 확인하세요');
  }finally{loading=false;controls();}
}
for(const id of ['pdf','legacyJson'])input(id).onchange=()=>{
  const file=input(id).files?.[0];input(id).value='';void openFile(file);
};
async function clearTypography(){
  const old=typographyDoc;
  typographyDoc=undefined;
  element('typographySource').hidden=true;
  element('clearTypography').hidden=true;
  await old?.close().catch(error=>log(String(error)));
}
input('typographyPdf').onchange=async()=>{
  const picker=input('typographyPdf'),file=picker.files?.[0];
  picker.value='';
  if(!file||!doc||running||loading)return;
  loading=true;controls();
  let incoming:SourceDocument|undefined;
  try{
    incoming=await openSource(file);
    if(incoming.engine!==pdfEngine||incoming.documentId===doc.documentId||incoming.pages.length!==doc.pages.length)
      throw Error('가져올 PDF와 페이지 수가 같은 별도의 원본 PDF를 선택하세요.');
    await clearTypography();
    typographyDoc=incoming;incoming=undefined;
    const label=element('typographySource');
    label.textContent='글꼴 원본 · '+file.name;label.hidden=false;
    element('clearTypography').hidden=false;
    status('원본 PDF 글꼴 복원 준비 완료');
  }catch(error){status(String(error));}
  finally{await incoming?.close().catch(error=>log(String(error)));loading=false;controls();}
};
element('clearTypography').onclick=()=>{if(!running&&!loading)void clearTypography();};

async function withTypography(plan:Studio.Plan,signal?:AbortSignal){
  const donor=typographyDoc;
  if(!donor||!plan.outlineTextIds?.length)return;
  try{
    const original=await donor.plan(plan.number,true,false,signal);
    const matches=restoreTypography(plan,original);
    if(matches.length){
      plan.identityVersion='pdfjs-5.4.624-plan-7-type-'+donor.documentId;
      plan.hash=digest(new TextEncoder().encode(JSON.stringify([plan.hash,donor.documentId,matches])));
    }
  }catch(error){signal?.throwIfAborted();plan.warnings.push('원본 PDF 글꼴 복원 실패: '+String(error));}
}
const drop=element('drop');
drop.ondragover=event=>{event.preventDefault();if(!running&&!loading)drop.dataset.hover='true';};
drop.ondragleave=()=>{delete drop.dataset.hover;};
drop.ondrop=event=>{event.preventDefault();delete drop.dataset.hover;void openFile(event.dataTransfer?.files[0]);};

function drawPages(source:SourceDocument){
  const root=element('pages');
  root.replaceChildren();
  previews=new Previews(root,source);
  for(const p of source.pages){
    const card=document.createElement('article');card.className='page';
    const preview=document.createElement('div');preview.className='preview';
    const img=document.createElement('img');img.alt=p.number+'페이지 미리보기';img.hidden=true;
    const note=document.createElement('span');preview.append(note,img);
    const label=document.createElement('label');
    const check=document.createElement('input');check.type='checkbox';check.checked=true;check.dataset.setting='';check.value=String(p.number);
    check.onchange=()=>check.checked?chosen.add(p.number):chosen.delete(p.number);
    const title=document.createElement('span');title.textContent=p.number+' · '+p.title;title.title=p.title;
    label.append(check,title);
    const dim=document.createElement('small');
    dim.textContent=`${p.w.toFixed(1)} × ${p.h.toFixed(1)} pt · ${p.w>=p.h?'가로':'세로'}${p.rotation?' · '+p.rotation+'°':''}`;
    card.append(preview,label,dim);root.append(card);
    previews.add(card,p.number,img,note);
  }
}

function selectPages(value:Set<number>){
  chosen=value;
  for(const check of element('pages').querySelectorAll<HTMLInputElement>('input'))check.checked=chosen.has(Number(check.value));
}
element('all').onclick=()=>{if(doc)selectPages(new Set(doc.pages.map(p=>p.number)));};
element('none').onclick=()=>selectPages(new Set());
element('apply').onclick=()=>{
  if(!doc)return;
  try{
    const spans=input('range').value.split(',').map(part=>{
      const m=part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
      if(!m||+m[1]>+(m[2]||m[1]))throw Error('페이지 범위를 1–8, 10 형식으로 입력하세요. 구간에는 하이픈(-)을 사용하세요.');
      return [Number(m[1]),Number(m[2]||m[1])];
    });
    const selected=new Set(doc.pages.filter(p=>spans.some(([a,b])=>a<=p.number&&p.number<=b)).map(p=>p.number));
    if(!selected.size)throw Error('입력한 범위에 페이지가 없습니다.');
    selectPages(selected);
  }catch(error){status(String(error));}
};

function options(validateOnly:boolean):Studio.Options{
  const number=(id:string,min:number,max:number,integer=false)=>{
    const value=Number(input(id).value);
    if(!input(id).value||!Number.isFinite(value)||value<min||value>max||integer&&!Number.isInteger(value))throw Error(id+' 입력 범위 오류');
    return value;
  };
  return {
    mode:element<HTMLSelectElement>('mode').value as Studio.Options['mode'],columns:number('cols',1,4,true),
    gap:number('gap',0,1000),scale:number('scale',0.1,5),retries:number('retries',0,5,true),delay:number('delay',0,5000,true),
    fallback:input('font').value.trim(),koreanFont:input('korean').value.trim(),monoFont:input('mono').value.trim(),
    legacy:input('legacy').checked,visual:input('visual').checked,recover:input('recover').checked,
    staging:input('staging').checked,upgrade:input('upgrade').checked,ocr:input('ocr').checked,validateOnly
  };
}

function drawResults(){
  const body=element<HTMLTableSectionElement>('resultRows');
  body.replaceChildren();
  const values=[...results.values()].sort((a,b)=>a.page-b.page||a.mode.localeCompare(b.mode));
  element('resultTable').hidden=!values.length;
  for(const r of values){
    const line=body.insertRow();
    for(const value of [r.page,r.mode,labels[r.status],`${r.actual}/${r.expected}`,r.attempts])line.insertCell().textContent=String(value);
    line.dataset.state=r.status;
    const button=document.createElement('button');button.textContent='상세';button.type='button';
    button.onclick=()=>{
      element<HTMLDetailsElement>('logs').open=true;
      log(JSON.stringify(r,null,2));
      if(r.frameId)client.send({type:'focus',id:r.frameId});
    };
    line.insertCell().append(button);
  }
  const completed=values.filter(r=>r.status==='COMPLETED').length;
  const partial=values.filter(r=>r.status==='PARTIAL').length;
  const failed=values.filter(r=>r.status==='FAILED').length;
  const sum=(kind:Studio.Kind)=>values.reduce((total,r)=>total+(r.actualByKind?.[kind]||0),0);
  const checked=values.filter(r=>r.visual&&!r.visual.startsWith('NOT_RUN')).length;
  const substitutions=new Set(values.flatMap(r=>r.substitutions)).size;
  const review=values.filter(r=>r.sourceUnsupported?.length||r.warnings.length||r.errors.length).length;
  const ocr=values.reduce((total,r)=>total+(r.ocrLines||0),0);
  element('summary').textContent=values.length?`완료 ${completed} · 부분 ${partial} · 실패 ${failed} · 확인 필요 ${review}\n텍스트 ${sum('text')} · 이미지 ${sum('image')} · 벡터 ${sum('vector')} · REF ${sum('reference')}\n대체 글꼴 ${substitutions} · 부분 래스터 계획 ${values.reduce((total,r)=>total+(r.raster||0),0)} · 시각 비교 ${checked}${ocr?' · OCR '+ocr+'줄':''}`:'';
}

client.progress=message=>{
  if(message.job!==job)return;
  const r=message.result;
  results.set(message.pageId,{...results.get(message.pageId),...r});
  status(`p.${r.page} ${r.mode} · ${labels[r.status]} · 재시도 ${r.attempts}`);
  drawResults();
};

async function waitPaused(signal:AbortSignal){
  while(paused&&!signal.aborted)await new Promise(resolve=>setTimeout(resolve,80));
  signal.throwIfAborted();
}

async function run(action:'start'|'all'|'validate'|'retry'|'recover'){
  const source=doc;
  if(running||loading||!source)return;
  const controller=new AbortController();
  const {signal}=controller;
  const queued=new Map<string,Row>();
  let complete=0;
  try{
    const o=options(action==='validate');
    const modes:Studio.Mode[]=o.mode==='both'?['editable','reference']:[o.mode];
    const pages=source.pages.filter(p=>['all','validate','retry'].includes(action)||chosen.has(p.number)).flatMap(p=>{
      const selected=modes.filter(mode=>action!=='retry'||retryable(results.get(key(p.number,mode))));
      return selected.length?[{p,modes:selected}]:[];
    });
    if(!pages.length)throw Error('처리할 페이지가 없습니다.');
    running=true;paused=false;abort=controller;job=Date.now().toString(36)+'-'+(++serial);
    controls();
    status('가져오기 준비 중');
    await previews?.suspend();
    const progress=element<HTMLProgressElement>('progress');
    status('Figma main 연결 확인 중');
    await connect();
    signal.throwIfAborted();
    status('Figma 가져오기 작업 준비 중');
    await client.begin({type:'begin',job,documentId:source.documentId,catalog:pages.map(entry=>entry.p),modes,options:o});
    for(const {p,modes} of pages){
      for(const mode of modes){const r=row(p.number,mode,'PENDING');const k=key(p.number,mode);queued.set(k,r);results.set(k,r);}
    }
    progress.max=queued.size;progress.value=0;
    drawResults();
    for(const {p,modes} of pages){
      await waitPaused(signal);
      for(const mode of modes)results.set(key(p.number,mode),row(p.number,mode,'PARSING'));
      drawResults();
      status(`p.${p.number} PDF 분석 중 · ${complete}/${queued.size}`);
      const start=performance.now();
      const needsEditable=modes.includes('editable');
      const needsRef=modes.includes('reference')||o.visual&&needsEditable;
      let plan:Studio.Plan|undefined,parseError:unknown;
      try{
        plan=await source.plan(p.number,needsEditable,needsRef,signal,o.ocr);
        if(needsEditable)await withTypography(plan,signal);
      }
      catch(error){
        signal.throwIfAborted();
        parseError=error;
        if(needsEditable&&modes.includes('reference')){
          try{plan=await source.plan(p.number,false,true,signal);}
          catch(refError){signal.throwIfAborted();log(String(refError));}
        }
      }
      const analysisMs=Math.round(performance.now()-start);
      for(const mode of modes){
        await waitPaused(signal);
        const pageId=key(p.number,mode);
        let r:Row;
        if(!plan||(parseError&&mode==='editable')){
          r=row(p.number,mode,'FAILED');r.errors.push('PDF 분석 실패: '+String(parseError));
        }else if(mode==='reference'&&plan.referenceError){
          r=row(p.number,mode,'FAILED');r.errors.push('원본 PNG 렌더링 실패: '+plan.referenceError);
        }else{
          const planForMode=forMode(plan,mode);
          const expected=mode==='reference'?[planForMode.reference]:planForMode.elements;
          const outgoing=planForMode.identityVersion&&mode==='editable'?
            {...planForMode,reference:{...planForMode.reference,data:undefined}}:planForMode;
          try{
            const message=await client.page({type:'page',job,plan:outgoing,mode,pageId},
              ()=>status(`p.${p.number} · Figma 완료 상태 확인 중`));
            r=message.result;
            if(message.png&&plan.reference.data){
              try{r.visual=await comparePng(message.png,plan.reference.data);}
              catch(error){r.visual='NOT_RUN: '+String(error);}
            }else r.visual=plan.referenceError?'NOT_RUN: '+plan.referenceError:r.visual||'NOT_RUN';
          }catch(error){
            r=row(p.number,mode,signal.aborted?'CANCELLED':'FAILED');r.errors.push(String(error));
            results.set(pageId,r);
            if(error instanceof Timeout)throw error;
          }
          r.expectedByKind={};
          for(const e of expected)r.expectedByKind[e.kind]=(r.expectedByKind[e.kind]||0)+1;
          r.sourceUnsupported=outgoing.unsupported;
          r.raster=expected.filter(e=>e.raster).length;
          r.ocrLines=expected.filter(e=>e.confidence!==undefined).length;
          if(mode==='editable'&&plan.ocrError){
            r.ocrError=plan.ocrError;r.warnings.push(plan.ocrError);
            if(r.status==='COMPLETED')r.status='PARTIAL';
          }
          // Approximate structured-clone payload, without materializing another copy of it.
          r.pagePayloadBytes=expected.reduce((sum,e)=>sum+(e.data?.length||0)+(e.svg?.length||0)+2*(e.text?.length||0)+128,0);
        }
        r.analysisMs=analysisMs;
        r.heapBytes=(performance as Performance&{memory?:{usedJSHeapSize:number}}).memory?.usedJSHeapSize;
        results.set(pageId,r);progress.value=++complete;
        if(r.errors.length)log(`p.${p.number} ${mode} · ${r.errors.join(' / ')}`);
        drawResults();
      }
    }
    status(`처리 종료 · ${complete}/${queued.size} · 결과 표에서 확인`);
  }catch(error){
    if(!signal.aborted)log(String(error));
    status(signal.aborted?`취소 · ${complete}/${queued.size}`:String(error));
    for(const [id,entry] of queued){
      const current=results.get(id);
      if(current&&['PENDING','PARSING','IMPORTING','RETRYING','VALIDATING'].includes(current.status))
        results.set(id,{...entry,status:'CANCELLED'});
    }
    drawResults();
  }finally{
    if(job&&abort===controller)client.send({type:'cancel',job});
    job='';abort=undefined;running=false;paused=false;previews?.resume();
    element('pause').textContent='일시정지';controls();
  }
}

element('start').onclick=()=>void run('start');
element('importAll').onclick=()=>void run('all');
element('validate').onclick=()=>void run('validate');
element('retry').onclick=()=>void run('retry');
element('repair').onclick=()=>void run('recover');
element('pause').onclick=()=>{
  paused=!paused;
  element('pause').textContent=paused?'계속':'일시정지';
  if(paused)status('현재 작업 후 일시정지');
};
element('cancel').onclick=()=>{
  abort?.abort();
  if(job)client.send({type:'cancel',job});
  status('취소 처리 중');
};

function download(parts:BlobPart[],name:string,type:string){
  const url=URL.createObjectURL(new Blob(parts,{type}));
  const link=document.createElement('a');link.href=url;link.download=name;
  link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function report(){
  return {schema:1,pluginVersion:document.querySelector('.build')?.textContent,document:doc&&{
    filename:doc.filename,documentId:doc.documentId,bytes:doc.bytes,engine:doc.engine,pageCount:doc.pages.length,
    worker:doc.worker,workerNote:doc.workerNote
  },results:[...results.values()],note:'구조 검증과 PNG 비교는 별도 지표입니다. NOT_RUN은 비교를 실행하지 않은 상태입니다.'};
}
element('json').onclick=()=>download([JSON.stringify(report(),null,2)],'pdf-studio-report.json','application/json');
element('md').onclick=()=>{
  const r=report();
  const sections=r.results.map(x=>`## p.${x.page} ${x.mode} · ${labels[x.status]}\n\n- 레이어 ${x.actual}/${x.expected}\n- 재시도 ${x.attempts}회\n- 분석 / 생성 ${x.analysisMs??'—'} / ${x.ms} ms\n- 구조 ${JSON.stringify(x.actualByKind||{})}\n- 시각 비교 ${x.visual}\n- 누락 ${x.missing.join(', ')}\n- 대체 글꼴 ${x.substitutions.join(' / ')}\n- 경고 ${x.warnings.join(' / ')}\n- 오류 ${x.errors.join(' / ')}\n\n`);
  download(['# PDF to Figma Studio 검증 보고서\n\n',(r.document?.filename||'')+'\n\n',...sections,r.note],'pdf-studio-report.md','text/markdown;charset=utf-8');
};
element('exportPlan').onclick=async()=>{
  const source=doc;
  if(!source||running||loading)return;
  loading=true;controls();
  try{
    await previews?.suspend();
    const pages=source.pages.filter(p=>chosen.has(p.number));
    if(!pages.length)throw Error('내보낼 페이지를 선택하세요.');
    const header=JSON.stringify({schema:1,documentId:source.documentId,filename:source.filename,engine:source.engine,bytes:source.bytes});
    const parts:BlobPart[]=[header.slice(0,-1)+',"pages":['];
    for(const [index,p] of pages.entries()){
      status(`JSON 백업 준비 · ${index+1}/${pages.length}`);
      const plan=await source.plan(p.number,true,true,undefined,input('ocr').checked);
      await withTypography(plan);
      if(plan.referenceError)throw Error('원본 PNG 렌더링 실패: '+plan.referenceError);
      parts.push((index?',':'')+JSON.stringify(plan));
    }
    parts.push(']}');
    download(parts,'pdf-studio-plan.json','application/json');
    status('JSON 백업 준비 완료');
  }catch(error){status(String(error));}
  finally{loading=false;previews?.resume();controls();}
};
controls();
void connect().catch(()=>{});

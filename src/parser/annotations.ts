import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { type Bounds, type Matrix, transformBounds } from './geometry';

async function destinationPage(pdf:PDFDocumentProxy,dest:unknown){
  try{
    const explicit=typeof dest==='string'?await pdf.getDestination(dest):dest;
    if(!Array.isArray(explicit)||!explicit.length)return undefined;
    const ref=explicit[0];
    const index=Number.isInteger(ref)?ref:ref&&Number.isInteger(ref.num)&&Number.isInteger(ref.gen)?
      await pdf.getPageIndex(ref):-1;
    if(index>=0&&index<pdf.numPages)return index+1;
  }catch{ /* An invalid destination should not prevent importing its page. */ }
  return undefined;
}

export async function annotations(pdf:PDFDocumentProxy,items:Awaited<ReturnType<PDFPageProxy['getAnnotations']>>,v:Matrix,
  elements:Studio.Element[],issues:Set<string>){
  const links:{bounds:Bounds;url?:string;page?:number;type:string}[]=[];
  for(const item of items){
    if(!item.rect||item.noView)continue;
    const bounds=transformBounds(v,item.rect);
    if(item.subtype!=='Link'){
      issues.add('Annotation appearance requires reference: '+(item.subtype||'unknown'));
      continue;
    }
    const url=typeof item.url==='string'&&/^https?:\/\//i.test(item.url)?item.url:undefined;
    const page=url?undefined:await destinationPage(pdf,item.dest);
    links.push({bounds,url,page,type:url?'external':page?'internal':'unsupported'});
    if(!url&&!page){issues.add('PDF link destination is unsupported or invalid');continue;}
    let mapped=false;
    for(const e of elements){
      const [x,y,r,b]=bounds;
      if(e.kind!=='text'||e.text===undefined||Math.abs(e.angle||0)>0.01||e.y+e.h/2<y||e.y+e.h/2>b||e.x>=r||e.x+e.w<=x)continue;
      const n=e.text.length;
      const start=Math.max(0,Math.round((x-e.x)*n/e.w));
      const end=Math.min(n,Math.round((r-e.x)*n/e.w));
      if(end<=start)continue;
      if(!(e.linkRanges||[]).some(link=>start<link.end&&end>link.start)){
        (e.linkRanges??=[]).push({start,end,...(url?{url}:{page:page!})}); mapped=true;
      }
    }
    if(!mapped)issues.add('A PDF link has no editable text target');
  }
  return links;
}

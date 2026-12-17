import type { PDFPageProxy } from 'pdfjs-dist';
import { type Bounds, type Matrix, transformBounds } from './geometry';

export function annotations(items:Awaited<ReturnType<PDFPageProxy['getAnnotations']>>,v:Matrix,
  elements:Studio.Element[],issues:Set<string>){
  const links:{bounds:Bounds;url?:string;type:string}[]=[];
  for(const item of items){
    if(!item.rect||item.noView)continue;
    const bounds=transformBounds(v,item.rect);
    if(item.subtype!=='Link'){
      issues.add('Annotation appearance requires reference: '+(item.subtype||'unknown'));
      continue;
    }
    const url=typeof item.url==='string'&&/^https?:\/\//i.test(item.url)?item.url:undefined;
    links.push({bounds,url,type:url?'external':'internal or unsupported'});
    if(!url){issues.add('Internal PDF link requires manual recreation');continue;}
    let mapped=false;
    for(const e of elements){
      const [x,y,r,b]=bounds;
      if(e.kind!=='text'||e.text===undefined||Math.abs(e.angle||0)>0.01||e.y+e.h/2<y||e.y+e.h/2>b||e.x>=r||e.x+e.w<=x)continue;
      const n=e.text.length;
      const start=Math.max(0,Math.round((x-e.x)*n/e.w));
      const end=Math.min(n,Math.round((r-e.x)*n/e.w));
      if(end<=start)continue;
      if(!(e.linkRanges||[]).some(link=>start<link.end&&end>link.start)){
        (e.linkRanges??=[]).push({start,end,url}); mapped=true;
      }
    }
    if(!mapped)issues.add('A PDF link has no editable text target');
  }
  return links;
}

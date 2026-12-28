import type { PDFPageProxy } from 'pdfjs-dist';
import { type Bounds, type Matrix, compose, contains, intersect, transformBounds } from './geometry';
import type { IndexedElement, PaintRun } from './graphics';
import { isMetricOnlyType3 } from './outlineText';

type Text = Awaited<ReturnType<PDFPageProxy['getTextContent']>>;
type Item = Extract<Text['items'][number], {str:string}>;
type SourceFont = {name?:string;fallbackName?:string;bold?:boolean;italic?:boolean;isType3Font?:boolean;
  charProcOperatorList?:Record<string,{fnArray:number[]}>;metricOnly?:boolean};
type PlacedText = IndexedElement & { baseline:[number,number]; unit:[number,number]; fontSize:number; item:Item; painted:boolean; };
const unicodeKey=(s:string)=>s.normalize('NFKC').replace(/[\s\u200b-\u200f\ufeff]/gu,'');

function sourceFont(source:SourceFont|undefined,fallback:string){
  const ps=(source?.name||source?.fallbackName||fallback||'').replace(/^[A-Z]{6}\+/,'');
  const suffix=ps.match(/[-_,](ExtraBold|SemiBold|DemiBold|Bold|Medium|Regular|Italic|Oblique|Roman|Light|Black|Heavy|Thin|Book)(Italic|Oblique)?$/i);
  const family=(suffix?ps.slice(0,-suffix[0].length):ps).replace(/[-_,]+/g,' ');
  const weight=suffix?.[1]||family.match(/(Bold|Medium|Light|Black|Italic)$/i)?.[1]||(source?.bold?'Bold':'Regular');
  const italic=source?.italic||/italic|oblique/i.test(suffix?.[0]||weight);
  const style=(/regular|roman|book|italic|oblique/i.test(weight)?(italic?'Italic':'Regular'):
    weight.replace(/(Extra|Semi|Demi)Bold/i,'$1 Bold')+(italic?' Italic':''));
  return {family:suffix?family:family.replace(/(Bold|Medium|Light|Black|Italic)$/i,'').trim()||family,style};
}

function merge(previous:PlacedText,current:PlacedText) {
  const a=previous.element,b=current.element,[ux,uy]=previous.unit;
  const dx=current.baseline[0]-previous.baseline[0],dy=current.baseline[1]-previous.baseline[1];
  const along=dx*ux+dy*uy, apart=Math.abs(dx*uy-dy*ux);
  const gap=along-a.w;
  if(!previous.painted||!current.painted||current.order<previous.order||previous.item.hasEOL||
    a.font!==b.font||a.style!==b.style||a.color!==b.color||a.opacity!==b.opacity||a.hiddenText!==b.hiddenText||
    a.angle!==b.angle||previous.item.dir!=='ltr'||current.item.dir!=='ltr'||
    Math.abs(previous.fontSize-current.fontSize)>0.12||apart>0.35||
    gap < -previous.fontSize*0.22||gap>previous.fontSize*(/mono|courier|consolas/i.test(a.font||'')?0.36:0.48)) return false;
  a.text+=(gap>previous.fontSize*0.22&&!/\s$/.test(a.text!)&&!/^\s/.test(b.text!)?' ':'')+b.text;
  a.w=Math.max(a.w,along+b.w);
  previous.item=current.item;
  return true;
}

// Use small, explicitly painted rectangles as possible anchors for centered labels.
function anchorLabels(runs:PlacedText[],boxes:Studio.Element[]){
  const rectangles=boxes.filter(box=>box.shape==='rectangle'&&box.w>1&&box.h>1);
  for(const run of runs){
    const e=run.element,layout=e.layout!;
    if(Math.abs(e.angle||0)>0.01||run.item.dir!=='ltr'||!e.text?.trim()||e.text.length>80)continue;
    const mid=e.x+e.w/2;
    let match:Studio.Element|undefined;
    for(const box of rectangles){
      if(box.w>Math.max(e.w*3.2,run.fontSize*6)||box.h>run.fontSize*11||box.h<e.h||
        e.x<box.x+0.2||e.x+e.w>box.x+box.w-0.2||e.y<box.y-0.25||e.y+e.h>box.y+box.h+0.25)continue;
      if(Math.abs(mid-(box.x+box.w/2))>Math.min(0.65,run.fontSize*0.065))continue;
      if(!match||match.w*match.h>box.w*box.h)match=box;
    }
    if(match){layout.center=match.x+match.w/2;layout.boxWidth=match.w;}
  }
}

export function textElements(page:PDFPageProxy,text:Text,paint:PaintRun[],v:Matrix,bounds:Bounds,
  warnings:Set<string>,issues:Set<string>,graphics:IndexedElement[]){
  const runs:PlacedText[]=[];
  const graphicOrders=graphics.map(e=>e.order);
  const glyphs=paint.flatMap(run=>unicodeKey(run.unicode).split('').map(char=>({char,run})));
  const stream=glyphs.map(g=>g.char).join('');
  const fonts=new Map<string,SourceFont>();
  let cursor=0,last:PaintRun|undefined;
  for(const [i,entry] of text.items.entries()){
    if(!('str' in entry)||!entry.str)continue;
    const item=entry, key=unicodeKey(item.str);
    // PDF.js inserts standalone spaces for inter-column advances. They are geometry, not glyphs.
    if(!key)continue;
    if(!fonts.has(item.fontName)){
      try{
        const source:SourceFont=page.commonObjs.get(item.fontName);
        fonts.set(item.fontName,{name:source.name,fallbackName:source.fallbackName,bold:source.bold,
          italic:source.italic,isType3Font:source.isType3Font,metricOnly:isMetricOnlyType3(source)});
      }catch{fonts.set(item.fontName,{});}
    }
    const font=fonts.get(item.fontName);
    const style=text.styles[item.fontName];
    const {family,style:weight}=sourceFont(font,style?.fontFamily||'');
    const match=stream.indexOf(key,cursor);
    let run=last;
    let painted=false;
    if(match>=0&&match-cursor<160){
      const matched=glyphs.slice(match,match+key.length);
      run=matched[0].run;
      cursor=match+key.length;
      last=matched[matched.length-1].run;
      painted=true;
      if(matched.some(({run:other})=>other.color!==run?.color||other.opacity!==run?.opacity||other.mode!==run?.mode)){
        warnings.add('Mixed graphics state inside a PDF text run approximated');
      }
    }else warnings.add('Some text paint operators could not be aligned with Unicode runs');
    if(run&&(run.mode&3)===3&&painted)continue;
    if(entry.str.includes('\ufffd'))issues.add('Some text has incomplete Unicode mapping');
    if(run&&((run.mode&3)!==0||run.mode>=4||run.complex||run.color==='pattern'))issues.add('Text stroke, pattern, clipping or blending approximated');
    const [a,b,c,d,x,y]=compose(v,item.transform as Matrix);
    const size=Math.hypot(c,d)||Math.hypot(a,b)||item.height;
    const width=Math.max(0.01,Math.abs(item.width)*Math.hypot(v[0],v[1]));
    const length=Math.hypot(a,b)||1;
    if(!Number.isFinite(size)||size<=0||width<=0)continue;
    const ascent=style?.ascent && style.ascent>0 ? Math.min(1.25,style.ascent) : 0.88;
    const descent=style?.descent && style.descent<0 ? Math.min(0.5,-style.descent) : 0.22;
    if(font?.isType3Font)warnings.add('Type 3 text uses substitute font metrics');
    if(item.dir!=='ltr' || style?.vertical || Math.abs((a*c+b*d)/(size*length))>0.05){
      warnings.add('Vertical, bidirectional or skewed text requires visual review');
    }
    const px=x+c*ascent,py=y+d*ascent;
    const unit:[number,number]=[a/length,b/length], angle=-Math.atan2(b,a)*180/Math.PI;
    const matrix:Matrix=[unit[0],unit[1],-unit[1],unit[0],px,py];
    const lineHeight=size*(ascent+descent);
    const area=transformBounds(matrix,[0,0,width,lineHeight]);
    const clip=[bounds,...(painted?run?.clips||[]:[]).map(c=>c.bounds)].reduce(intersect);
    const visible=intersect(area,clip);
    if(visible[2]<=visible[0]||visible[3]<=visible[1])continue;
    // Near-edge text can include font ascenders outside its nominal Figma box.
    if(!contains(clip,area,0.5)||(painted&&run?.clips.some(c=>!c.rectangle))) warnings.add('Some text crosses a PDF clipping boundary');
    const order=run?.index??i;
    const current:PlacedText={
      order,painted,item,baseline:[x,y],unit,fontSize:size,
      element:{id:'t'+i,kind:'text',x:px,y:py,w:width,h:lineHeight,text:item.str,font:family,style:weight,size,
        angle,opacity:run?.opacity??1,color:run?.color==='pattern'?undefined:run?.color,layout:{baseline:[x,y],ascent,descent},
        hiddenText:font?.metricOnly||undefined}
    };
    const previous=runs.at(-1);
    if(previous&&!graphicOrders.some(n=>previous.order<n&&n<order)&&merge(previous,current))continue;
    runs.push(current);
  }
  anchorLabels(runs,graphics.map(e=>e.element));
  return runs;
}

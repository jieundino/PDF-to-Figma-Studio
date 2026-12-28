import { OPS } from 'pdfjs-dist';
import type { IndexedElement } from './graphics';

export function isMetricOnlyType3(font?:{isType3Font?:boolean;charProcOperatorList?:Record<string,{fnArray:number[]}>}){
  if(!font?.isType3Font||!font.charProcOperatorList)return false;
  const glyphs=Object.values(font.charProcOperatorList);
  return glyphs.length>0&&glyphs.some(glyph=>glyph.fnArray.length>0)&&glyphs.every(glyph=>
    glyph.fnArray.every(op=>op===OPS.setCharWidth||op===OPS.setCharWidthAndBounds));
}

// Figma exports the visible glyphs as filled paths and appends metric-only searchable text.
// Replace a path only if it and the text row independently have one eligible counterpart.
export function recoverOutlinedType3(runs:IndexedElement[],graphics:IndexedElement[],fromFigma:boolean){
  const rows=runs.filter(run=>run.element.hiddenText);
  if(!rows.length)return {recovered:0,hidden:0,removed:new Set<IndexedElement>()};
  const paths=fromFigma?graphics.filter(g=>g.outlinePaint):[];
  const matches=new Map<IndexedElement,IndexedElement[]>();
  const uses=new Map<IndexedElement,number>();
  for(const row of rows){
    const e=row.element;
    const size=e.size??0, baseline=e.layout?.baseline[1];
    if(!e.text||e.text.includes('\ufffd')||Math.abs(e.angle??0)>.01||baseline===undefined||size<=0)continue;
    const eligible=paths.filter(path=>{
      const p=path.element;
      return path.order<row.order&&Math.abs(p.x-e.x)<=size*.22&&
        Math.abs(p.x+p.w-e.x-e.w)<=size*.32&&p.w>=e.w*.72&&
        p.h>=size*.33&&p.h<=size*1.28&&
        p.y>=baseline-size*1.15&&p.y<=baseline-size*.25&&
        p.y+p.h>=baseline-size*.23&&p.y+p.h<=baseline+size*.36;
    });
    matches.set(row,eligible);
    for(const path of eligible)uses.set(path,(uses.get(path)??0)+1);
  }
  const removed=new Set<IndexedElement>();
  for(const [row,eligible] of matches){
    if(eligible.length!==1||uses.get(eligible[0])!==1)continue;
    const path=eligible[0],paint=path.outlinePaint!;
    row.order=path.order;
    row.element.color=paint.color;
    row.element.opacity=paint.opacity;
    delete row.element.hiddenText;
    removed.add(path);
  }
  return {recovered:removed.size,hidden:rows.length-removed.size,removed};
}

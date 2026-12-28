const normalize=(text:string)=>text.normalize('NFC').replace(/\s+/gu,' ').trim();

export function restoreTypography(target:Studio.Plan,source:Studio.Plan){
  const outlined=new Set(target.outlineTextIds);
  const candidates=new Map<string,Studio.Element[]>();
  const used=new Map<Studio.Element,number>();
  const assignments=new Map<Studio.Element,Studio.Element>();
  for(const e of source.elements){
    if(e.kind!=='text'||!e.font||!e.text||e.hiddenText||e.confidence!==undefined)continue;
    const key=normalize(e.text);
    const list=candidates.get(key)??[];
    list.push(e);
    candidates.set(key,list);
  }
  for(const e of target.elements){
    if(!outlined.has(e.id)||!e.text||!e.layout)continue;
    const [x,y]=e.layout.baseline;
    const matching=(candidates.get(normalize(e.text))??[]).filter(candidate=>{
      if(!candidate.layout)return false;
      const [sx,sy]=candidate.layout.baseline;
      const size=e.size??0, sourceSize=(candidate.size??0)*target.h/source.h;
      return Math.abs(x-sx*target.w/source.w)<=Math.max(3,size*.65)&&
        Math.abs(y-sy*target.h/source.h)<=Math.max(3,size*.55)&&
        Math.abs(size-sourceSize)<=Math.max(1,size*.2)&&Math.abs((e.angle??0)-(candidate.angle??0))<1;
    });
    for(const candidate of matching)used.set(candidate,(used.get(candidate)??0)+1);
    if(matching.length===1)assignments.set(e,matching[0]);
  }
  const matches=[...assignments].filter(([,candidate])=>used.get(candidate)===1);
  for(const [element,original] of matches){
    element.font=original.font;
    element.style=original.style;
  }
  target.warnings.push(`원본 PDF 글꼴·굵기 복원 ${matches.length}/${outlined.size}개 · 대응되지 않은 텍스트는 대체 글꼴 사용`);
  return matches.map(([e])=>[e.id,e.font,e.style]);
}

namespace Studio {
  let available:Promise<FontName[]>|undefined;
  const loaded=new Map<string,Promise<void>>();
  const normalize=(s:string)=>s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');

  export function paint(hex:string,opacity=1):SolidPaint{
    const s=/^#[0-9a-f]{6}$/i.test(hex)?hex:'#000000';
    return {type:'SOLID',opacity,color:{r:parseInt(s.slice(1,3),16)/255,g:parseInt(s.slice(3,5),16)/255,b:parseInt(s.slice(5,7),16)/255}};
  }

  export async function fontFor(e:Element,o:Options){
    available??=figma.listAvailableFontsAsync().then(entries=>entries.map(entry=>entry.fontName)).catch(error=>{
      available=undefined;
      throw error;
    });
    const all=await available;
    const name=(e.font||'').replace(/^[A-Z]{6}\+/,'');
    const korean=/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/.test(e.text||'');
    const mono=/mono|courier|consolas|code|fixed/i.test(name);
    const kFonts=['Pretendard','Noto Sans KR','Noto Sans CJK KR','Malgun Gothic','Apple SD Gothic Neo','NanumBarunGothic'];
    const mFonts=['Consolas','Roboto Mono','D2Coding','Courier New'];
    const aliases:Record<string,string[]>={
      notosanscjkkr:['Noto Sans CJK KR','Noto Sans KR'],notosanskr:['Noto Sans KR','Noto Sans CJK KR'],
      pretendardvariable:['Pretendard Variable','Pretendard'],pretendard:['Pretendard','Pretendard Variable'],
      arialmt:['Arial'],timesnewromanpsmt:['Times New Roman'],dejavusansmono:['DejaVu Sans Mono'],
      liberationmono:['Liberation Mono','Courier New'],liberationsans:['Liberation Sans','Arial']
    };
    const scriptFonts=korean?[o.koreanFont,...kFonts]:mono?[o.monoFont,...mFonts]:[];
    const names=[name,...aliases[normalize(name)]||[],...scriptFonts,o.fallback,'Inter','Arial'];
    const style=e.style||'Regular';
    const weight=(s:string)=>/black|heavy/i.test(s)?900:/extrabold/i.test(normalize(s))?800:
      /semibold|demibold/i.test(normalize(s))?600:/bold/i.test(s)?700:/medium/i.test(s)?500:
      /extralight/i.test(normalize(s))?200:/light/i.test(s)?300:/thin/i.test(s)?100:400;
    const slant=(s:string)=>/italic|oblique/i.test(s);
    const score=(s:string)=>normalize(s)===normalize(style)?1000:100-Math.abs(weight(s)-weight(style))/10-(slant(s)!==slant(style)?24:0);
    const visited=new Set<string>();
    for(const family of names){
      if(!family)continue;
      for(const font of all.filter(f=>normalize(f.family)===normalize(family)).sort((a,b)=>score(b.style)-score(a.style))){
        const key=JSON.stringify(font);
        if(visited.has(key))continue;
        visited.add(key);
        try{
          if(!loaded.has(key))loaded.set(key,figma.loadFontAsync(font));
          await loaded.get(key);
          return {font,substituted:normalize(font.family)!==normalize(name)||normalize(font.style)!==normalize(style)};
        }catch{loaded.delete(key);}
      }
    }
    throw Error('No loadable font: '+name);
  }
}

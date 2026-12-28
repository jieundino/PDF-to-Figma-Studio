namespace Studio {
  interface PageJump {start:number;end:number;page:number;bound?:string;verified?:boolean;}

  function hyperlinkMatches(value:HyperlinkTarget|null|typeof figma.mixed,id:string|undefined){
    return !!value&&typeof value==='object'&&value.type==='NODE'&&value.value===id;
  }

  export async function connectPageLinks(page:PageNode,doc:string,result:Result,scheduled:ReadonlyMap<string,unknown>,
    cancelled:()=>boolean){
    const frames=new Map<number,FrameNode[]>();
    for(const node of page.children){
      if(node.type!=='FRAME'||node.getPluginData('owner')!==node.id)continue;
      try{
        const [version,document,number,mode]=JSON.parse(node.getPluginData(KEY)||'[]');
        if(version!==1||document!==doc||mode!=='editable'||
          (!node.children.length&&node.getPluginData('status')!=='COMPLETED'))continue;
        const entries=frames.get(number)??[];
        entries.push(node);
        frames.set(number,entries);
      }catch{ /* Unrecognized frame metadata is not an import destination. */ }
    }
    const links:PageLinkResult[]=[];
    for(const [number,sources] of frames){
      for(const source of sources){
        for(const node of source.children){
          if(cancelled())return;
          if(node.type!=='TEXT'||!node.getPluginData('pdfPageLinks'))continue;
          let jumps:PageJump[];
          try{jumps=JSON.parse(node.getPluginData('pdfPageLinks'));if(!Array.isArray(jumps))throw Error();}
          catch{result.warnings.push(`PDF p.${number} 내부 링크 메타데이터를 읽을 수 없습니다.`);continue;}
          for(const jump of jumps){
            const record:PageLinkResult={source:number,target:jump.page,layerId:node.id,state:'pending'};
            links.push(record);
            try{
              const destinations=frames.get(jump.page)??[];
              if(destinations.length!==1){
                if(destinations.length>1)record.state='ambiguous';
                if(source.id===result.frameId&&(destinations.length>1||!scheduled.has(jump.page+':editable')))
                  result.warnings.push(`PDF p.${jump.page} 링크 대상 ${destinations.length?'중복':'미가져오기'} · 확인 필요`);
                continue;
              }
              const id=destinations[0].id;
              const alreadyLinked=()=>hyperlinkMatches(node.getRangeHyperlink(jump.start,jump.end),id);
              if(!alreadyLinked()){
                if(node.removed||node.locked||source.locked||wasEdited(node)){
                  record.state='protected';record.reason='Edited or locked layer';continue;
                }
                const fonts=node.getRangeAllFontNames(jump.start,jump.end);
                await Promise.all(fonts.map(font=>figma.loadFontAsync(font)));
                if(cancelled())return;
                if(node.removed||node.locked||source.locked||wasEdited(node)){
                  record.state='protected';record.reason='Layer changed during font loading';continue;
                }
                const existing=node.getStyledTextSegments(['hyperlink'],jump.start,jump.end).flatMap(segment=>
                  segment.hyperlink?[segment.hyperlink]:[]);
                if(existing.some(value=>!hyperlinkMatches(value,jump.bound))||
                  (!existing.length&&jump.verified&&[...frames.values()].some(list=>list.some(frame=>frame.id===jump.bound)))){
                  record.state='protected';record.reason='Existing hyperlink was changed or removed';continue;
                }
                const target:HyperlinkTarget={type:'NODE',value:id};
                const wholeText=jump.start===0&&jump.end===node.characters.length;
                try{node.setRangeHyperlink(jump.start,jump.end,target);}
                catch(error){if(!wholeText)throw error;}
                if(wholeText&&!alreadyLinked())node.hyperlink=target;
                if(!alreadyLinked())throw Error('Figma did not retain the destination on the text range');
                node.setPluginData('signature',signature(node));
              }
              jump.bound=id;
              jump.verified=true;
              node.setPluginData('pdfPageLinks',JSON.stringify(jumps));
              record.state='verified';
            }catch(error){
              record.state='failed';record.reason=String(error);
              result.warnings.push(`PDF p.${number} → p.${jump.page} 내부 링크 적용 실패: ${record.reason}`);
            }
          }
        }
      }
    }
    result.pageLinks=links;
  }
}

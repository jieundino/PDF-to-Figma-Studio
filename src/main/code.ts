namespace Studio {
  type Finished = Extract<Response,{type:'done'}>;
  interface Job {
    id:string; channel:string; documentId:string; page:PageNode; options:Options; positions:Map<string,{x:number;y:number}>;
    running?:string; cancelled:boolean; last?:Finished;
  }
  let job:Job|undefined;
  const send=(message:Response)=>figma.ui.postMessage(message);

  function startJob(message:Begin):Job{
    if(job?.running)throw Error('The previous page is still running');
    const page=figma.currentPage;
    const {options:o}=message;
    if(!/^[a-f0-9]{64}$/i.test(message.documentId)||!Number.isFinite(o.scale)||o.scale<0.1||o.scale>5||
      !Number.isInteger(o.columns)||o.columns<1||o.columns>4||!Number.isFinite(o.gap)||o.gap<0||o.gap>1000||
      !Number.isInteger(o.retries)||o.retries<0||o.retries>5||!Number.isFinite(o.delay)||o.delay<0||o.delay>5000)
      throw Error('Invalid import settings');
    const positions=new Map<string,{x:number;y:number}>();
    const origin=page.children.reduce((right,n)=>Math.max(right,n.x+n.width),0)+100;
    let x=origin,y=0,rowHeight=0,column=0;
    for(const p of message.catalog){
      for(const mode of message.modes){
        if(column>=o.columns){x=origin;y+=rowHeight+o.gap;rowHeight=0;column=0;}
        positions.set(p.number+':'+mode,{x,y});
        x+=p.w*o.scale+o.gap;
        rowHeight=Math.max(rowHeight,p.h*o.scale);
        column++;
      }
    }
    return {id:message.job,channel:message.channel,documentId:message.documentId,page,options:o,positions,cancelled:false};
  }

  figma.ui.onmessage=async(m:Request)=>{
    if(!m||typeof m.channel!=='string'||!/^[a-f0-9]{32}$/.test(m.channel))return;
    if(m.type==='focus'){
      if(job?.channel!==m.channel)return;
      const node=await figma.getNodeByIdAsync(m.id);
      if(node?.type==='FRAME'&&node.parent===figma.currentPage){
        figma.currentPage.selection=[node];figma.viewport.scrollAndZoomIntoView([node]);
      }
      return;
    }
    if(m.type==='cancel'){if(job?.id===m.job&&job.channel===m.channel)job.cancelled=true;return;}
    if(!Number.isSafeInteger(m.request)||typeof m.job!=='string')return;
    const envelope={request:m.request,job:m.job,channel:m.channel};
    try{
      if(m.type==='hello'){
        if(m.revision!==2)throw Error('UI/main 연결 버전이 다릅니다.');
        send({...envelope,type:'connected',revision:2});return;
      }
      if(m.type==='begin'){
        if(job?.id!==m.job||job.channel!==m.channel)job=startJob(m);
        send({...envelope,type:'ready'});return;
      }
      const active=job;
      if(!active||active.id!==m.job||active.channel!==m.channel)throw Error('Unknown import job');
      if(active.last?.pageId===m.pageId){send({...active.last,...envelope});return;}
      if(m.type==='pageStatus'){
        send({...envelope,type:active.running===m.pageId?'running':'unknown',pageId:m.pageId});return;
      }
      if(active.running)throw Error('A page is still running');
      if(active.cancelled||figma.currentPage!==active.page)throw Error('Import stopped or Figma page changed');
      const position=active.positions.get(m.plan.number+':'+m.mode);
      if(!position || m.pageId!==m.plan.number+':'+m.mode)throw Error('Invalid page request');
      active.running=m.pageId;
      active.last=undefined;
      const cancelled=()=>active.cancelled||figma.currentPage!==active.page;
      try{
        const result=await processPage(active.documentId,m.plan,m.mode,active.options,position,cancelled,
          progress=>send({...envelope,type:'progress',result:progress,pageId:m.pageId}));
        if(m.mode==='editable'&&!active.options.validateOnly&&!cancelled()){
          await connectPageLinks(active.page,active.documentId,result,active.positions,cancelled);
          const expectedLinks=m.plan.elements.reduce((total,e)=>
            total+(e.linkRanges?.filter(range=>'page' in range).length??0),0);
          const recorded=result.pageLinks?.filter(link=>link.source===m.plan.number).length??0;
          if(expectedLinks>recorded)result.warnings.push(`PDF 내부 링크 ${expectedLinks-recorded}개에 적용할 텍스트를 찾지 못했습니다.`);
        }
        let png:string|undefined;
        if(active.options.visual&&result.frameId&&m.mode==='editable'&&!cancelled()){
          try{
            const node=await figma.getNodeByIdAsync(result.frameId);
            if(node?.type!=='FRAME')throw Error('Frame unavailable');
            const bytes=await node.exportAsync({format:'PNG',constraint:{type:'WIDTH',value:Math.max(1,Math.min(1024,Math.round(m.plan.w)))}});
            png=figma.base64Encode(bytes);result.visual='EXPORTED';
          }catch(error){result.visual='NOT_RUN: '+String(error);}
        }
        active.last={...envelope,type:'done',result,png,pageId:m.pageId};
        send(active.last);
      }finally{active.running=undefined;}
    }catch(error){send({...envelope,type:'error',message:String(error)});}
  };
  figma.showUI(__html__,{width:510,height:700,themeColors:true});
}

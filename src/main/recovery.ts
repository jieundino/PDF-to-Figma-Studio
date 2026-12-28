namespace Studio {
  type Position={x:number;y:number};
  type Injection=(id:string,attempt:number)=>void;

  function checkpoint(frame:FrameNode,key:string,p:Plan,o:Options){
    frame.setPluginData(KEY,key);
    frame.setPluginData('scale',String(o.scale));
    frame.setPluginData('pageHash',p.hash);
    frame.setPluginData('owner',frame.id);
    frame.setPluginData('frameSignature',signature(frame,false));
  }

  function createFrame(p:Plan,position:Position,o:Options,name:string,mode:Mode){
    const frame=figma.createFrame();
    try{
      frame.name=name;
      frame.resize(p.w*o.scale,p.h*o.scale);
      frame.x=position.x;frame.y=position.y;
      frame.fills=[paint(mode==='editable'?p.background??'#ffffff':'#ffffff')];
      frame.clipsContent=true;
      return frame;
    }catch(error){frame.remove();throw error;}
  }

  function eligible(frame:FrameNode) {
    return !frame.locked&&frame.getPluginData('frameSignature')===signature(frame,false)&&frame.children.every(node=>
      !!node.getPluginData('elementId')&&!wasEdited(node)&&!node.locked);
  }

  function legacyMatches(children:readonly SceneNode[],p:Plan,o:Options,prefix:string,name:string){
    return children.filter((node):node is FrameNode=>node.type==='FRAME'&&!node.getPluginData(KEY)&&
      (node.name===name||(!!p.identityVersion&&node.name.startsWith(prefix)&&
        Math.abs(node.width-p.w*o.scale)<=1.5&&Math.abs(node.height-p.h*o.scale)<=1.5)));
  }

  function planRank(value:unknown){
    if(typeof value!=='string')return -1;
    const match=value.match(/^pdfjs-5\.4\.624-plan-(\d+)(?:-ocr-([12])|-type-[a-f0-9]{64})?$/);
    return match?Number(match[1])*3+Number(match[2]??0):-1;
  }

  function olderDirectFrames(children:readonly SceneNode[],doc:string,p:Plan){
    const target=planRank(p.identityVersion);
    if(target<0)return [];
    return children.filter((node):node is FrameNode=>{
      if(node.type!=='FRAME')return false;
      try{
        const [schema,document,page,mode,version]=JSON.parse(node.getPluginData(KEY));
        const rank=planRank(version);
        return schema===1&&document===doc&&page===p.number&&mode==='editable'&&rank>=0&&rank<target;
      }catch{return false;}
    });
  }

  async function restoreMissing(frame:FrameNode,expected:Element[],o:Options,r:Result,
    cancel:()=>boolean,progress:(r:Result)=>void,inject?:Injection){
    const permanent=new Map<string,string>();
    const imageHashes=new Map<string,string>();
    const indexes=new Map(expected.map((e,i)=>[e.id,i]));
    let missing=new Set(inspect(frame,expected,o).missing);
    const wasLocked=frame.locked;
    if(!missing.size)return [];
    frame.locked=false;
    let latest:string[]=[];
    try{
      for(let attempt=0;attempt<=(o.recover===false?0:o.retries);attempt++){
        if(cancel()||![...missing].some(id=>!permanent.has(id)))break;
        r.attempts=attempt;
        r.status=attempt?'RETRYING':'IMPORTING';
        progress({...r,missing:[...missing]});
        if(attempt)await pause(o.delay*attempt);
        const errors:string[]=[];
        let count=0;
        for(const e of expected){
          if(cancel())break;
          if(!missing.has(e.id)||permanent.has(e.id))continue;
          try{
            inject?.(e.id,attempt);
            const n=await createLayer(frame,e,o,r,imageHashes);
            const index=indexes.get(e.id)!;
            const next=frame.children.find(x=>(indexes.get(x.getPluginData('elementId'))??-1)>index);
            if(next)frame.insertChild(frame.children.indexOf(next),n);
          }catch(error){
            const message=e.id+': '+String(error);
            if(/Missing image bytes|Invalid or unsafe SVG/.test(String(error)))permanent.set(e.id,message);
            else errors.push(message);
          }
          if(++count%20===0)await pause(0);
        }
        missing=new Set(inspect(frame,expected,o).missing);
        latest=errors;
      }
    }finally{frame.locked=wasLocked;}
    return [...latest,...permanent.values()];
  }

  export async function processPage(doc:string,p:Plan,mode:Mode,o:Options,position:Position,
    cancel:()=>boolean,progress:(r:Result)=>void,inject?:Injection):Promise<Result>{
    const start=Date.now();
    const expected=mode==='reference'?[p.reference]:p.elements;
    const r:Result={page:p.number,mode,status:'IMPORTING',expected:expected.length,actual:0,missing:[],
      warnings:mode==='reference'?[]:[...p.warnings,...p.unsupported],errors:[],substitutions:[],attempts:0,ms:0};
    let frame:FrameNode|undefined,staging:FrameNode|undefined,owned=false,upgrading=false;
    let knownUnsupported=new Set<string>();
    const key=identity(doc,p,mode);
    const finish=()=>{
      r.ms=Date.now()-start;
      if(frame){
        r.frameId=frame.id;
        if(owned&&!o.validateOnly){
          frame.setPluginData('status',r.status);
          frame.setPluginData('summary',JSON.stringify({
            actual:r.actual,expected:r.expected,missing:r.missing.length,attempts:r.attempts,
            substitutions:r.substitutions.slice(0,100),warnings:r.warnings.slice(0,100)
          }).slice(0,95_000));
        }
      }
      return r;
    };
    try{
      checkPlan(p);
      const children=figma.currentPage.children;
      const matches=children.filter((node):node is FrameNode=>node.type==='FRAME'&&node.getPluginData(KEY)===key);
      if(matches.length>1)throw Error('Duplicate document identity; protected');
      frame=matches[0];
      if(!frame&&o.upgrade&&mode==='editable'&&!o.validateOnly){
        const candidates=olderDirectFrames(children,doc,p);
        if(candidates.length>1){
          r.status='PARTIAL';r.errors.push('Several older matching frames; manual selection required');return finish();
        }
        frame=candidates[0];
        if(frame){
          if(frame.getPluginData('owner')!==frame.id||Math.abs(Number(frame.getPluginData('scale'))-o.scale)>1e-6||!eligible(frame)){
            r.status='PARTIAL';r.errors.push('Older frame was edited, locked, copied or scaled differently; protected');return finish();
          }
          upgrading=true;
          try{knownUnsupported=new Set(JSON.parse(frame.getPluginData('summary')||'{}').warnings||[]);}catch{}
        }
      }
      if(frame&&!upgrading){
        if(frame.getPluginData('pageHash')!==p.hash)throw Error('Page plan changed; manual review required');
        if(Math.abs(Number(frame.getPluginData('scale'))-o.scale)>1e-6)throw Error('Existing frame scale differs');
        if(frame.getPluginData('owner')!==frame.id)throw Error('Copied or unowned frame; protected');
        owned=true;
        try{
          const previous=JSON.parse(frame.getPluginData('summary')||'{}');
          r.substitutions=previous.substitutions||[];
          r.warnings.push(...(previous.warnings||[]).filter((w:string)=>w.includes('text width approximation')));
        }catch{}
      }
      const prefix=(mode==='reference'?'REF · ':'')+String(p.number).padStart(2,'0')+' · ';
      const name=prefix+p.title;
      if(!frame&&o.legacy&&!o.validateOnly){
        const legacy=legacyMatches(children,p,o,prefix,name);
        if(legacy.length===1&&!legacy[0].children.length&&!legacy[0].locked){
          frame=legacy[0];frame.resize(p.w*o.scale,p.h*o.scale);
          checkpoint(frame,key,p,o);owned=true;
          r.warnings.push('Explicit legacy empty frame adoption');
        }else if(legacy.length){
          r.status='PARTIAL';r.errors.push('Legacy nonempty, locked or ambiguous frame protected');return finish();
        }
      }
      if(!frame&&o.validateOnly){
        r.status='FAILED';r.missing=expected.map(e=>e.id);r.errors.push('Frame not found');return finish();
      }
      const previouslyExisted=!!frame;
      if(!frame){
        frame=createFrame(p,position,o,name,mode);
        checkpoint(frame,key,p,o);owned=true;
      }
      const dimensionError=Math.abs(frame.width-p.w*o.scale)>1||Math.abs(frame.height-p.h*o.scale)>1;
      if(dimensionError)r.errors.push('Frame size differs; user geometry preserved');
      let v=inspect(frame,expected,o);
      if(!o.validateOnly&&!dimensionError&&eligible(frame)&&!cancel()&&
        (upgrading||(previouslyExisted&&o.staging&&(v.missing.length||v.errors.length)))){
        // The staged frame has no document identity until its replacement is committed.
        const original=frame, container=original.parent;
        const originalSignature=signature(original);
        staging=createFrame(p,original,o,original.name,mode);
        staging.visible=false;
        staging.setPluginData('stagedFor',key);
        const stagingErrors=await restoreMissing(staging,expected,o,r,cancel,progress,inject);
        const staged=inspect(staging,expected,o);
        if(!cancel()&&!staged.missing.length&&!staged.errors.length&&!stagingErrors.length&&
          (mode==='reference'||p.unsupported.every(issue=>upgrading&&knownUnsupported.has(issue)))&&
          !p.ocrError&&container&&'insertChild' in container&&
          !original.removed&&original.parent===container&&eligible(original)&&signature(original)===originalSignature&&
          staging.children.every(node=>!wasEdited(node))){
          staging.visible=true;
          staging.locked=original.locked||mode==='reference';
          container.insertChild(container.children.indexOf(original),staging);
          checkpoint(staging,key,p,o);
          original.remove();
          frame=staging;staging=undefined;owned=true;
          if(upgrading)r.warnings.push('Older editable frame replaced after staging verification');
        }else{
          r.errors.push('Staging validation did not pass; original frame preserved',...stagingErrors);
        }
      }else if(upgrading){
        r.errors.push('Older frame no longer eligible for staged upgrade; protected');
      }else if(!o.validateOnly&&mode==='editable'&&frame.locked&&v.missing.length){
        r.errors.push('Locked editable frame requires user review');
      }else if(!o.validateOnly){
        r.errors.push(...await restoreMissing(frame,expected,o,r,cancel,progress,inject));
      }
      r.status='VALIDATING';progress(r);
      v=inspect(frame,expected,o);
      if(!o.validateOnly&&mode==='reference')frame.locked=true;
      r.actual=v.actual;r.actualByKind=v.actualByKind;r.missing=v.missing;
      r.warnings=[...new Set([...r.warnings,...v.warnings])];
      r.errors=[...new Set([...r.errors,...v.errors])];
      const incomplete=r.missing.length||r.errors.length||(mode==='editable'&&p.unsupported.length);
      r.status=cancel()?'CANCELLED':incomplete?(r.actual||!expected.length?'PARTIAL':'FAILED'):'COMPLETED';
      return finish();
    }catch(error){r.status='FAILED';r.errors.push(String(error));return finish();}
    finally{if(staging&&!staging.removed)staging.remove();}
  }
}

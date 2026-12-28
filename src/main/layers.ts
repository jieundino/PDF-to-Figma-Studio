namespace Studio {
  type Managed = FrameNode | SceneNode;
  const legacyProperties=['type','name','x','y','width','height','rotation','opacity','visible','fills','strokes',
    'strokeWeight','vectorPaths','characters','fontName','fontSize','letterSpacing','lineHeight','textAlignHorizontal','hyperlink'];
  const properties=[...legacyProperties,'relativeTransform','locked','blendMode','effects','cornerRadius','isMask','strokeAlign',
    'clipsContent','layoutMode','paddingTop','paddingBottom','paddingLeft','paddingRight','layoutAlign','layoutPositioning','constraints'];
  // Keep the legacy signature property sequence so older imported nodes remain recognizable.
  export function signature(n:Managed,deep=true,legacy=false):string {
    const props=legacy?legacyProperties:properties;
    const raw=JSON.stringify(props.map(key=>{try{return Reflect.get(n,key);}catch{return null;}}))+
      (deep&&'children' in n&&n.children?JSON.stringify(n.children.map(child=>signature(child,true,legacy))):'');
    let h=2166136261;
    for(let i=0;i<raw.length;i++)h=Math.imul(h^raw.charCodeAt(i),16777619);
    return (h>>>0).toString(16);
  }

  export function wasEdited(n:Managed){
    return n.getPluginData('signature')!==signature(n,true,n.getPluginData('signatureVersion')!=='2');
  }

  async function fillText(n:TextNode,e:Element,o:Options,result:Result){
    const f=await fontFor(e,o);
    n.fontName=f.font;
    const size=Math.max(1,(e.size||12)*o.scale);
    n.fontSize=size;
    n.textAutoResize='WIDTH_AND_HEIGHT';
    n.characters=e.text||'';
    n.fills=[paint(e.color||'#000000')];
    n.lineHeight=e.layout?{unit:'PIXELS',value:Math.max(1,e.h*o.scale)}:{unit:'AUTO'};
    n.letterSpacing={unit:'PIXELS',value:0};
    if(f.substituted){
      const description=`${e.font||'?'} ${e.style||''} → ${f.font.family} ${f.font.style}`;
      if(!result.substitutions.includes(description))result.substitutions.push(description);
    }
    const ranges=e.linkRanges??(e.url?[{start:0,end:n.characters.length,url:e.url}]:[]);
    const jumps=ranges.filter((range):range is {start:number;end:number;page:number}=>
      'page' in range&&Number.isSafeInteger(range.page)&&range.page>0&&
      Number.isInteger(range.start)&&Number.isInteger(range.end)&&range.start>=0&&
      range.end<=n.characters.length&&range.start<range.end);
    if(jumps.length)n.setPluginData('pdfPageLinks',JSON.stringify(jumps));
    if(ranges.length){
      try{
        for(const r of ranges){
          if(!('url' in r))continue;
          if(/^https?:\/\//i.test(r.url))n.setRangeHyperlink(r.start,r.end,{type:'URL',value:r.url});
          else result.warnings.push(e.id+': unsupported link');
        }
        n.fills=[paint(e.color||'#000000')];
      }catch(error){result.warnings.push(e.id+': link '+String(error));}
    }
    const target=e.w*o.scale;
    if(e.ocrLayout&&target>0&&n.width>0){
      // Use metrics of the loaded Figma font. The OCR height describes ink, not an em.
      const factor=Math.max(.78,Math.min(1.18,target/n.width));
      n.fontSize=Math.max(1,size*factor);
      n.lineHeight={unit:'PIXELS',value:Math.max(1,e.h*o.scale)};
      const count=Array.from(n.characters).length;
      if(count>1&&n.width>target){
        n.letterSpacing={unit:'PIXELS',value:Math.max(-n.fontSize*.035,(target-n.width)/(count-1))};
      }
    }
    if(e.layout&&target>0){
      const count=Array.from(n.characters).length;
      const box=e.layout.boxWidth;
      const limit=Math.min(box===undefined?Infinity:box*o.scale-0.5,target+Math.max(0.45*o.scale,0.025*target));
      if(count>1&&n.width>limit){
        // Fit from the actual Figma width. Never spread glyphs to fill a wider PDF advance.
        n.letterSpacing={unit:'PIXELS',value:Math.max(-size*0.025,(limit-n.width)/(count-1))};
      }
      if(n.width>limit&&limit>0&&box!==undefined){
        n.fontSize=Math.max(1,size*Math.max(0.83,limit/n.width));
      }
      if(n.width>limit+Math.max(0.5*o.scale,target*.05))result.warnings.push(e.id+': text width overflow after fitting');
    }
  }

  export async function createLayer(parent:FrameNode,e:Element,o:Options,result:Result,imageHashes:Map<string,string>){
    let n:SceneNode|undefined;
    try{
      const s=o.scale;
      if(e.kind==='text'){
        n=figma.createText();
        parent.appendChild(n);
        await fillText(n,e,o,result);
      }else if(e.kind==='vector'&&e.shape){
        n=e.shape==='ellipse'?figma.createEllipse():figma.createRectangle();
        parent.appendChild(n);
        n.resize(Math.max(.01,e.w*s),Math.max(.01,e.h*s));
        n.fills=e.color?[paint(e.color,e.fillOpacity)]:[];
        if(e.stroke){n.strokes=[paint(e.stroke,e.strokeOpacity)];n.strokeWeight=(e.strokeWidth||1)*s;n.strokeAlign='CENTER';}
      }else if(e.kind==='vector'){
        if(!e.svg||/<\s*(script|foreignObject|image|use|style)\b|\bon\w+\s*=|\b(?:href|src)\s*=/i.test(e.svg))throw Error('Invalid or unsafe SVG');
        const offset=e.vectorOffset;
        if(offset){
          n=figma.createFrame();
          parent.appendChild(n);
          n.fills=[];n.clipsContent=true;
          n.resize(Math.max(.01,e.w*s),Math.max(.01,e.h*s));
        }
        const path=figma.createNodeFromSvg(e.svg);
        if(offset&&n?.type==='FRAME')n.appendChild(path);
        else{n=path;parent.appendChild(path);}
        if(s!==1&&typeof path.rescale==='function')path.rescale(s);
        const geometry=offset||e;
        if(Math.abs(path.width-geometry.w*s)>1||Math.abs(path.height-geometry.h*s)>1)
          path.resize(Math.max(.01,geometry.w*s),Math.max(.01,geometry.h*s));
        if(offset){path.x=offset.x*s;path.y=offset.y*s;}
      }else{
        if(!e.data)throw Error('Missing image bytes');
        let imageHash=imageHashes.get(e.data);
        if(!imageHash){
          imageHash=figma.createImage(figma.base64Decode(e.data)).hash;
          imageHashes.set(e.data,imageHash);
        }
        n=figma.createRectangle();
        parent.appendChild(n);
        n.resize(Math.max(.01,e.w*s),Math.max(.01,e.h*s));
        n.fills=[{type:'IMAGE',imageHash,scaleMode:'FILL'}];
        if(e.kind==='reference')n.locked=true;
      }
      n.name=e.name||e.text?.slice(0,64)||e.kind+' '+e.id;
      n.rotation=e.angle||0;
      n.x=n.type==='TEXT'&&e.layout?.center!==undefined?e.layout.center*s-n.width/2:e.x*s;
      n.y=e.y*s;
      n.opacity=e.opacity??1;
      if(e.confidence!==undefined||e.hiddenText)n.visible=false;
      n.setPluginData('elementId',e.id);
      n.setPluginData('signatureVersion','2');
      n.setPluginData('signature',signature(n));
      return n;
    }catch(error){
      if(n&&!n.removed)n.remove();
      throw error;
    }
  }

  export function inspect(frame:FrameNode,expected:Element[],o:Options){
    const missing:string[]=[],warnings:string[]=[],errors:string[]=[];
    const actualByKind:NonNullable<Result['actualByKind']>={};
    let actual=0;
    const nodes=new Map<string,SceneNode[]>();
    for(const node of frame.children){
      const id=node.getPluginData('elementId');
      if(id){
        if(!nodes.has(id))nodes.set(id,[]);
        nodes.get(id)!.push(node);
      }else warnings.push('Unmanaged layer preserved: '+node.name);
    }
    for(const e of expected){
      const list=nodes.get(e.id)||[];
      if(!list.length){missing.push(e.id);continue;}
      if(list.length!==1){errors.push('Duplicate '+e.id);continue;}
      const node=list[0];
      const edited=wasEdited(node);
      if(edited)warnings.push('User-modified layer preserved: '+e.id);
      const validImage='fills' in node && Array.isArray(node.fills) && node.fills.some(f=>f.type==='IMAGE'&&f.imageHash&&figma.getImageByHash(f.imageHash));
      const validVector=e.shape?node.type===e.shape.toUpperCase():node.type==='VECTOR'||('children' in node&&!!node.children?.length);
      const valid=e.kind==='text'?node.type==='TEXT'&&(edited||node.characters===e.text):
        e.kind==='vector'?validVector:validImage;
      if(!valid){errors.push('Invalid layer '+e.id);continue;}
      actual++;
      actualByKind[e.kind]=(actualByKind[e.kind]||0)+1;
      const scale=o.scale;
      const expectedX=e.layout?.center!==undefined?e.layout.center*scale-node.width/2:e.x*scale;
      const widthDeviation=e.kind==='text'&&e.layout?node.width-e.w*scale:Math.abs(node.width-e.w*scale);
      if(!edited&&(Math.abs(node.x-expectedX)>2||Math.abs(node.y-e.y*scale)>2||
        widthDeviation>Math.max(2,e.w*scale*.12)||(e.kind!=='text'&&Math.abs(node.height-e.h*scale)>2)))
        warnings.push('Geometry deviation: '+e.id);
      if(node.width<=0||node.height<=0)errors.push('Zero size: '+e.id);
      if(node.x < -2||node.y < -2||node.x+node.width>frame.width+2||node.y+node.height>frame.height+2)
        warnings.push('Outside frame (review): '+e.id);
    }
    const ids=new Set(expected.map(e=>e.id));
    const order=frame.children.map(n=>n.getPluginData('elementId')).filter(id=>ids.has(id));
    const present=new Set(order);
    const wanted=expected.filter(e=>present.has(e.id)).map(e=>e.id);
    if(order.some((id,i)=>id!==wanted[i]))warnings.push('Layer order differs; user order preserved');
    return {actual,actualByKind,missing,warnings,errors};
  }
}

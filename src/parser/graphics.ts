import { OPS, type PDFDocumentProxy, type PDFPageProxy } from 'pdfjs-dist';
import { type Bounds, type Matrix, compose, transformBounds } from './geometry';
import { atlasImages, imageElement, imageWithMatrix, type PdfImage } from './images';
import { shadingElement } from './shading';
import { type Graphics, pathData, vectorElement } from './vector';

export interface PaintRun {
  index:number; font:string; unicode:string; color:string; opacity:number; mode:number;
  clips:Graphics['clips']; complex:boolean;
}
export interface IndexedElement { order:number; element:Studio.Element; outlinePaint?:{color:string;opacity:number}; backdrop?:'opaque'|'masked'; }
type PdfObjects = PDFPageProxy['objs'];
type Operators = Awaited<ReturnType<PDFPageProxy['getOperatorList']>>;
type Arguments = any[];

function rectangleClip(matrix: Matrix, bounds: Bounds) {
  const [x,y,r,b]=bounds;
  const path=pathData([0,x,y,1,r,y,1,r,b,1,x,b,4],matrix);
  return {path:path.d,rule:'nonzero' as const,bounds:transformBounds(matrix,bounds),rectangle:path.rectangle};
}

function getObject<T>(objects: PdfObjects,id: string,signal?:AbortSignal):Promise<T>{
  return new Promise((resolve,reject)=>{
    signal?.throwIfAborted();
    const timer=setTimeout(()=>finish(null,Error('PDF object timeout: '+id)),20000);
    const onAbort=()=>finish(null,signal?.reason||Error('Cancelled'));
    function finish(value:T|null,error?:unknown){
      signal?.removeEventListener('abort',onAbort);
      clearTimeout(timer);
      if(value)resolve(value);
      else reject(error||Error('Decoded PDF object unavailable: '+id));
    }
    signal?.addEventListener('abort',onAbort,{once:true});
    try{objects.get(id,(value:T|null)=>finish(value));}
    catch(error){finish(null,error);}
  });
}

function setState(g:Graphics,values:[string,any][]){
  for(const [key,value] of values){
    switch(key){
      case 'LW': g.lineWidth=value; break;
      case 'LC': g.lineCap=value; break;
      case 'LJ': g.lineJoin=value; break;
      case 'ML': g.miter=value; break;
      case 'D': [g.dash,g.dashOffset]=value; break;
      case 'CA': g.strokeAlpha=value; break;
      case 'ca': g.fillAlpha=value; break;
      case 'BM': g.blend=value!=='source-over'&&value!=='normal'; break;
      case 'SMask': g.mask=!!value; break;
    }
  }
}

export async function readGraphics(page:PDFPageProxy, operators:Operators, viewport:Matrix, bounds:Bounds,
  config:Awaited<ReturnType<PDFDocumentProxy['getOptionalContentConfig']>>, signal?:AbortSignal){
  let state:Graphics={
    matrix:viewport,fill:'#000000',stroke:'#000000',fillAlpha:1,strokeAlpha:1,
    lineWidth:1,lineCap:0,lineJoin:0,miter:10,dash:[],dashOffset:0,clips:[],textMode:0,blend:false,mask:false
  };
  let font='', nextClip:CanvasFillRule|undefined, hidden=false, optional=false;
  const graphicsStack: Graphics[] = [];
  const visibility: boolean[] = [];
  const paint:PaintRun[]=[], elements:IndexedElement[]=[];
  const issues=new Set<string>(), warnings=new Set<string>();
  const cache=new WeakMap<PdfImage,string>();
  const groups:boolean[]=[];
  const save=()=>graphicsStack.push({...state,clips:[...state.clips]});
  const restore=()=>{state=graphicsStack.pop()||state;};
  const emit=(index:number,element?:Studio.Element)=>{if(element)elements.push({order:index,element});};
  async function image(id:string,raw:PdfImage|string,index:number,mask=false,g=state){
    if(hidden || groups.includes(true))return;
    try{
      const pixels=typeof raw==='string'?await getObject<PdfImage>(raw.startsWith('g_')?page.commonObjs:page.objs,raw,signal):raw;
      emit(index,imageElement(id,pixels,g,bounds,cache,mask));
      if(g.mask||g.blend)issues.add('Image blend or soft mask approximated');
    }catch(error){signal?.throwIfAborted();issues.add('Image '+id+' requires reference: '+String(error));}
  }
  for(let i=0;i<operators.fnArray.length;i++){
    signal?.throwIfAborted();
    if(i && i%300===0)await new Promise(resolve=>setTimeout(resolve,0));
    const op=operators.fnArray[i];
    const args:Arguments=operators.argsArray[i]||[];
    switch(op){
      case OPS.save:save();break;
      case OPS.restore:restore();break;
      case OPS.transform:state.matrix=compose(state.matrix,args as Matrix);break;
      case OPS.paintFormXObjectBegin:
        save();
        if(args[0])state.matrix=compose(state.matrix,args[0]);
        if(args[1])state.clips.push(rectangleClip(state.matrix,args[1]));
        break;
      case OPS.paintFormXObjectEnd:restore();break;
      case OPS.beginGroup:
        save();
        groups.push(!!args[0]?.smask);
        if(args[0]?.matrix)state.matrix=compose(state.matrix,args[0].matrix);
        if(args[0]?.bbox)state.clips.push(rectangleClip(state.matrix,args[0].bbox));
        if(args[0]?.smask||args[0]?.knockout)issues.add('Transparency group requires visual review');
        break;
      case OPS.endGroup:groups.pop();restore();break;
      case OPS.beginMarkedContent:
      case OPS.beginMarkedContentProps:
        visibility.push(hidden);
        if(args[0]==='OC'&&args[1]){
          optional=true;
          hidden=hidden||!config.isVisible(args[1]);
        }
        break;
      case OPS.endMarkedContent:hidden=visibility.pop()||false;break;
      case OPS.setFillRGBColor:state.fill=args[0];break;
      case OPS.setStrokeRGBColor:state.stroke=args[0];break;
      case OPS.setFillTransparent:state.fillAlpha=0;break;
      case OPS.setStrokeTransparent:state.strokeAlpha=0;break;
      case OPS.setFillColorN:state.fill='pattern';break;
      case OPS.setStrokeColorN:state.stroke='pattern';break;
      case OPS.setLineWidth:state.lineWidth=args[0];break;
      case OPS.setLineCap:state.lineCap=args[0];break;
      case OPS.setLineJoin:state.lineJoin=args[0];break;
      case OPS.setMiterLimit:state.miter=args[0];break;
      case OPS.setDash:[state.dash,state.dashOffset]=args as [number[],number];break;
      case OPS.setGState:setState(state,args[0]);break;
      case OPS.setFont:font=args[0];break;
      case OPS.setTextRenderingMode:state.textMode=args[0];break;
      case OPS.showText:{
        const useStroke=(state.textMode&3)===1;
        paint.push({
          index:i,font,unicode:args[0].map((glyph:{unicode?:string}|number)=>typeof glyph==='number'?'':glyph?.unicode||'').join(''),
          color:useStroke?state.stroke:state.fill,opacity:useStroke?state.strokeAlpha:state.fillAlpha,
          mode:hidden||groups.includes(true)?3:state.textMode,clips:state.clips,
          complex:state.mask||state.blend
        });
        break;
      }
      case OPS.clip:nextClip='nonzero';break;
      case OPS.eoClip:nextClip='evenodd';break;
      case OPS.constructPath:{
        const [paintOp,[commands],minMax]=args;
        try{
          if(commands && minMax){
            if(!hidden&&!groups.includes(true)){
              const element=vectorElement(i,paintOp,commands,minMax,state,bounds,issues,warnings);
              if(element){
                const fillOnly=paintOp===OPS.fill||paintOp===OPS.eoFill;
                // Figma wraps the outline pass in transparency state. The page keeps
                // its transparency warning even when a corresponding text row is restored.
                const outlinePaint=fillOnly&&!element.shape&&!element.vectorOffset&&
                  /^#[0-9a-f]{6}$/i.test(state.fill)&&state.fillAlpha>0?
                  {color:state.fill,opacity:state.fillAlpha}:undefined;
                const eligibleBackdrop=fillOnly&&element.shape==='rectangle'&&element.fillOpacity===1&&
                  !state.blend&&/^#[0-9a-f]{6}$/i.test(state.fill);
                const backdrop=eligibleBackdrop?(state.mask?'masked':'opaque'):undefined;
                elements.push({order:i,element,outlinePaint,backdrop});
              }
            }
            if(nextClip){
              const path=pathData(commands,state.matrix);
              state.clips=[...state.clips,{path:path.d,rectangle:path.rectangle,rule:nextClip,bounds:transformBounds(state.matrix,minMax)}];
            }
          }else if(nextClip)state.clips=[...state.clips,{...rectangleClip(state.matrix,[0,0,0,0]),rule:nextClip}];
        }catch(error){issues.add('Vector '+i+' requires reference: '+String(error));}
        nextClip=undefined;
        break;
      }
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:await image('i'+i,args[0],i);break;
      case OPS.paintImageMaskXObject:await image('i'+i,args[0]?.data&&typeof args[0].data==='string'?args[0].data:args[0],i,true);break;
      case OPS.paintImageXObjectRepeat:{
        const [id,sx,sy,offsets]=args;
        for(let j=0;j<offsets.length;j+=2)await image(`i${i}-${j/2}`,id,i,false,imageWithMatrix(state,[sx,0,0,sy,offsets[j],offsets[j+1]]));
        break;
      }
      case OPS.paintImageMaskXObjectRepeat:{
        const [raw,sx,ky,kx,sy,offsets]=args;
        for(let j=0;j<offsets.length;j+=2)await image(`i${i}-${j/2}`,typeof raw.data==='string'?raw.data:raw,i,true,imageWithMatrix(state,[sx,ky,kx,sy,offsets[j],offsets[j+1]]));
        break;
      }
      case OPS.paintImageMaskXObjectGroup:
        for(const [j,raw] of args[0].entries())await image(`i${i}-${j}`,typeof raw.data==='string'?raw.data:raw,i,true,imageWithMatrix(state,raw.transform));
        break;
      case OPS.paintInlineImageXObjectGroup:
        if(hidden||groups.includes(true))break;
        try{
          atlasImages(args[0],args[1],(tile,matrix,j)=>emit(i,imageElement(`i${i}-${j}`,tile,imageWithMatrix(state,matrix),bounds,cache)));
          if(state.mask||state.blend)issues.add('Image blend or soft mask approximated');
        }catch(error){issues.add('Grouped inline image atlas requires reference: '+String(error));}
        break;
      case OPS.paintSolidColorImageMask:
        if(!hidden&&!groups.includes(true))emit(i,vectorElement(i,OPS.fill,[0,0,0,1,1,0,1,1,1,1,0,1,4],[0,0,1,1],state,bounds,issues,warnings));
        break;
      case OPS.shadingFill:
        if(hidden||groups.includes(true))break;
        try{
          const id=args[0];
          const definition=await getObject(id.startsWith('g_')?page.commonObjs:page.objs,id,signal);
          emit(i,shadingElement('s'+i,definition,state,bounds));
          warnings.add('PDF gradient imported as editable SVG geometry');
        }catch(error){signal?.throwIfAborted();issues.add('PDF shading requires reference: '+String(error));}
        break;
    }
  }
  if(optional) warnings.add('PDF default optional-content visibility applied');
  return {paint,elements,issues,warnings};
}

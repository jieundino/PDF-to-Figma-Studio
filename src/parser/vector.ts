import { OPS } from 'pdfjs-dist';
import { contains, intersect, type Bounds, type Matrix, identity, numbers, point, transformBounds } from './geometry';

export interface Clip {path: string; rule: CanvasFillRule; bounds: Bounds; rectangle: boolean;}
export interface Graphics {
  matrix: Matrix; fill: string; stroke: string; fillAlpha: number; strokeAlpha: number;
  lineWidth: number; lineCap: number; lineJoin: number; miter: number; dash: number[];
  dashOffset: number; clips: Clip[]; textMode: number; blend: boolean; mask: boolean;
}

// DrawOPS and constructPath's argument layout are specific to PDF.js 5.4.624.
export function pathData(data: ArrayLike<number>, m: Matrix) {
  const commands: string[] = [];
  const points: [number, number][] = [];
  const ops: number[] = [];
  for (let i=0; i<data.length;) {
    const op = data[i++];
    const count = [1,1,3,2,0][op];
    if (count === undefined || i+count*2>data.length) throw Error('Unknown DrawOPS path');
    ops.push(op);
    const coordinates: number[] = [];
    for (let j=0; j<count; j++, i+=2) {
      const p = point(m,data[i],data[i+1]);
      if (!p.every(Number.isFinite)) throw Error('Invalid path coordinates');
      points.push(p);
      coordinates.push(...p);
    }
    commands.push(['M','L','C','Q','Z'][op] + numbers(...coordinates));
  }
  const sequence=ops.join().replace(/(?:,4)+$/,',4');
  const rectangle = (sequence === '0,1,1,1,4' || (sequence === '0,1,1,1,1,4' &&
    points[0].every((coordinate,i)=>Math.abs(coordinate-points[4][i])<0.001))) &&
    points.slice(0,4).every(([x,y],i) => {
      const [nx,ny] = points[(i+1)%4];
      return (Math.abs(x-nx)<0.001) !== (Math.abs(y-ny)<0.001);
    });
  const ellipse=sequence==='0,2,2,2,2,4'&&isEllipse(points);
  return {d:commands.join(' '),rectangle,ellipse};
}

function isEllipse(points:[number,number][]){
  const endpoints=[0,3,6,9,12].map(i=>points[i]);
  const center=[(endpoints[0][0]+endpoints[2][0])/2,(endpoints[0][1]+endpoints[2][1])/2];
  const rx=Math.max(...endpoints.map(p=>Math.abs(p[0]-center[0])));
  const ry=Math.max(...endpoints.map(p=>Math.abs(p[1]-center[1])));
  if(rx<0.001||ry<0.001)return false;
  const unit=(p:[number,number])=>[(p[0]-center[0])/rx,(p[1]-center[1])/ry];
  const near=(a:number[],b:number[],tolerance:number)=>a.every((coordinate,i)=>Math.abs(coordinate-b[i])<tolerance);
  const normalized=endpoints.map(unit);
  if(!near(normalized[0],normalized[4],0.001)||!near(normalized[1],normalized[3].map(v=>-v),0.001)||
    !normalized.slice(0,4).every(([x,y])=>Math.abs(Math.abs(x)+Math.abs(y)-1)<0.001&&Math.abs(x*y)<0.001))return false;
  return normalized.slice(0,4).every((a,i)=>{
    const b=normalized[i+1];
    return Math.abs(a[0]*b[0]+a[1]*b[1])<0.001&&
      near(unit(points[i*3+1]),a.map((v,j)=>v+0.5523*b[j]),0.015)&&
      near(unit(points[i*3+2]),b.map((v,j)=>v+0.5523*a[j]),0.015);
  });
}

export function vectorElement(index: number, op: number, data: ArrayLike<number>, box: Bounds,
  g: Graphics, page: Bounds, issues: Set<string>, warnings: Set<string>): Studio.Element | undefined {
  const fill = [OPS.fill,OPS.eoFill,OPS.fillStroke,OPS.eoFillStroke,OPS.closeFillStroke,OPS.closeEOFillStroke].includes(op);
  const stroke = [OPS.stroke,OPS.closeStroke,OPS.fillStroke,OPS.eoFillStroke,OPS.closeFillStroke,OPS.closeEOFillStroke].includes(op);
  if (!fill && !stroke) return;
  const bounds = transformBounds(g.matrix,box);
  const path = pathData(data,g.matrix);
  const [a,b,c,d] = g.matrix;
  const sx=Math.hypot(a,b),sy=Math.hypot(c,d);
  const uniform=Math.abs(sx-sy)<0.001&&Math.abs(a*c+b*d)<0.001;
  const width=Math.max(0.25,g.lineWidth*Math.max(sx,sy));
  const margin=stroke?width*Math.max(2,g.lineJoin===0?Math.min(20,g.miter):2)/2:0;
  const padded: Bounds = [bounds[0]-margin,bounds[1]-margin,bounds[2]+margin,bounds[3]+margin];
  if ([...g.clips.map(c=>c.bounds),page].some(([x,y,r,b])=>padded[2]<=x||padded[0]>=r||padded[3]<=y||padded[1]>=b)) return;
  const activeClips = g.clips.filter(c => !c.rectangle || !contains(c.bounds,padded));
  const rectangular=activeClips.filter(c=>c.rectangle);
  const complex=activeClips.filter(c=>!c.rectangle);
  const visible=rectangular.reduce((area,c)=>intersect(area,c.bounds),padded);
  if(visible[2]<=visible[0]||visible[3]<=visible[1])return;
  if(complex.length)warnings.add('Complex SVG clipping requires visual review in Figma');
  if (g.blend || g.mask) issues.add('Vector blend or soft mask approximated');
  if ((fill && g.fill==='pattern') || (stroke && g.stroke==='pattern')) {
    issues.add('Pattern-painted vector requires reference');
    return;
  }
  const nativeEllipse=path.ellipse&&Math.abs(b)+Math.abs(c)<0.001&&!rectangular.length;
  const nativeStroke=stroke&&uniform&&!g.dash.length&&!activeClips.length&&g.lineJoin===0&&g.miter>=Math.SQRT2;
  if (!complex.length&&(path.rectangle||nativeEllipse)&&(!stroke||nativeStroke)) {
    const [x,y,r,bottom] = stroke?bounds:visible;
    if (r>x && bottom>y) return {
      id:'v'+index,kind:'vector',name:path.rectangle?'PDF rectangle':'PDF ellipse',shape:path.rectangle?'rectangle':'ellipse',
      x,y,w:r-x,h:bottom-y,color:fill?g.fill:undefined,fillOpacity:g.fillAlpha,
      stroke:stroke?g.stroke:undefined,strokeWidth:stroke?width:undefined,strokeOpacity:g.strokeAlpha
    };
  }
  const [x,y,r,bottom] = padded;
  const w = Math.max(0.02,r-x), h = Math.max(0.02,bottom-y);
  const rule = [OPS.eoFill,OPS.eoFillStroke,OPS.closeEOFillStroke].includes(op) ? 'evenodd' : 'nonzero';
  const transformedStroke=stroke&&g.lineWidth>0;
  const localStroke=transformedStroke?g.lineWidth:width;
  const line = stroke ? ` stroke="${g.stroke}" stroke-width="${snapWidth(localStroke)}" stroke-opacity="${g.strokeAlpha}" stroke-linecap="${['butt','round','square'][g.lineCap]||'butt'}" stroke-linejoin="${['miter','round','bevel'][g.lineJoin]||'miter'}" stroke-miterlimit="${Math.max(1,g.miter)}"` : '';
  const dash = stroke && g.dash.length ? ` stroke-dasharray="${numbers(...g.dash)}" stroke-dashoffset="${g.dashOffset}"` : '';
  const definition = complex.map((clip,i)=>`<clipPath id="clip${i}" clipPathUnits="userSpaceOnUse"><path d="${clip.path}" clip-rule="${clip.rule}"/></clipPath>`).join('');
  const svgPath=transformedStroke?pathData(data,identity).d:path.d;
  let body = `<path d="${svgPath}" fill="${fill?g.fill:'none'}" fill-opacity="${g.fillAlpha}" fill-rule="${rule}"${line}${dash}${transformedStroke?` transform="matrix(${numbers(...g.matrix)})"`:''}/>`;
  for(let i=complex.length-1; i>=0; i--) body=`<g clip-path="url(#clip${i})">${body}</g>`;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${numbers(x,y,w,h)}">${definition?'<defs>'+definition+'</defs>':''}${body}</svg>`;
  if(rectangular.length){
    const [vx,vy,vr,vb]=visible;
    return {id:'v'+index,kind:'vector',name:'Clipped PDF path',x:vx,y:vy,w:vr-vx,h:vb-vy,svg,vectorOffset:{x:x-vx,y:y-vy,w,h}};
  }
  return {id:'v'+index,kind:'vector',name:'PDF path',x,y,w,h,svg};
}

const snapWidth = (n: number) => Math.round(n*10000)/10000;

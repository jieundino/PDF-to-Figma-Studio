import { intersect,numbers,type Bounds,type Point,transformBounds } from './geometry';
import type { Graphics } from './vector';

type Shading=['RadialAxial','axial'|'radial',Bounds|null,[number,string][],Point,Point,number|null,number|null];

export function shadingElement(id:string,source:unknown,g:Graphics,page:Bounds):Studio.Element|undefined{
  if(!Array.isArray(source)||source[0]!=='RadialAxial')throw Error('Unsupported PDF mesh or function shading');
  const [,type,box,stops,start,end,r0,r1]=source as Shading;
  if(g.mask||g.blend)throw Error('Shading is combined with a soft mask or blend mode');
  if(![...start,...end].every(Number.isFinite)||!stops.length)throw Error('Invalid gradient definition');
  const bounds=g.clips.map(clip=>clip.bounds).reduce(intersect,box?intersect(page,transformBounds(g.matrix,box)):page);
  const [x,y,r,b]=bounds,w=r-x,h=b-y;
  if(!(w>0&&h>0))return;
  const transform=`gradientUnits="userSpaceOnUse" gradientTransform="matrix(${numbers(...g.matrix)})"`;
  if(type==='radial'&&(r0===null||r1===null||!Number.isFinite(r0)||!Number.isFinite(r1)||r0<0||r1<=r0||
    Math.hypot(start[0]-end[0],start[1]-end[1])+r0>r1))
    throw Error('Unsupported PDF radial circles');
  const kind=type==='radial'?'radialGradient':'linearGradient';
  const coordinates=type==='radial'?
    `fx="${start[0]}" fy="${start[1]}" fr="${r0}" cx="${end[0]}" cy="${end[1]}" r="${r1}"`:
    `x1="${start[0]}" y1="${start[1]}" x2="${end[0]}" y2="${end[1]}"`;
  const colors=stops.map(([offset,color])=>{
    if(!Number.isFinite(offset))throw Error('Invalid PDF gradient offset');
    const transparent=color==='transparent';
    if(!transparent&&!/^#[a-f0-9]{6}$/i.test(color))throw Error('Unsupported PDF gradient color');
    return `<stop offset="${Math.min(1,Math.max(0,offset))}" stop-color="${transparent?'#000000':color}" stop-opacity="${transparent?0:1}"/>`;
  }).join('');
  const complex=g.clips.filter(clip=>!clip.rectangle);
  const definitions=complex.map((clip,i)=>`<clipPath id="sg${i}"><path d="${clip.path}" clip-rule="${clip.rule}"/></clipPath>`).join('');
  let content=`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#pdfGradient)"/>`;
  for(let i=complex.length-1;i>=0;i--)content=`<g clip-path="url(#sg${i})">${content}</g>`;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${numbers(x,y,w,h)}"><defs><${kind} id="pdfGradient" ${transform} ${coordinates}>${colors}</${kind}>${definitions}</defs>${content}</svg>`;
  return {id,kind:'vector',name:'PDF gradient',x,y,w,h,svg,opacity:g.fillAlpha};
}

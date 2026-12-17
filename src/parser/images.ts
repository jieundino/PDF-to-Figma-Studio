import { ImageKind } from 'pdfjs-dist';
import { type Bounds, type Matrix, compose, contains, intersect, transformBounds } from './geometry';
import type { Graphics } from './vector';

export interface PdfImage {
  width:number; height:number; kind?:number; data?:Uint8Array|Uint8ClampedArray;
  bitmap?:ImageBitmap;
}
interface ImageTile {x:number;y:number;w:number;h:number;transform:Matrix;}

export function canvasSized(w: number,h: number) {
  const canvas = document.createElement('canvas');
  canvas.width=Math.max(1,Math.ceil(w)); canvas.height=Math.max(1,Math.ceil(h));
  const context=canvas.getContext('2d');
  if(!context) throw Error('Canvas 2D unavailable');
  return {canvas,context,close(){canvas.width=0;canvas.height=0;}};
}

export function png(canvas: HTMLCanvasElement) {
  const uri=canvas.toDataURL('image/png');
  if(!uri.startsWith('data:image/png;base64,')) throw Error('PNG encoding failed');
  return uri.slice(22);
}

function imageCanvas(image: PdfImage, maskColor?: string) {
  const {width:w,height:h,data,bitmap}=image;
  if(!(w>0 && h>0) || w*h>20_000_000) throw Error('Image exceeds extraction limit');
  const source=canvasSized(w,h);
  try {
    if(bitmap) source.context.drawImage(bitmap,0,0);
    else {
      if(!data) throw Error('PDF.js image pixels unavailable');
      const pixels=source.context.createImageData(w,h);
      if(image.kind===ImageKind.RGBA_32BPP && !maskColor) pixels.data.set(data);
      else {
        const rgb=maskColor ? [1,3,5].map(i=>parseInt(maskColor.slice(i,i+2),16)) : [0,0,0];
        for(let y=0;y<h;y++) for(let x=0;x<w;x++){
          const i=y*w+x,j=i*4;
          if(maskColor || image.kind===ImageKind.GRAYSCALE_1BPP){
            const bit=(data[y*Math.ceil(w/8)+(x>>3)]>>(7-(x&7)))&1;
            pixels.data.set(maskColor?[...rgb,bit?0:255]:[bit*255,bit*255,bit*255,255],j);
          }else if(image.kind===ImageKind.RGB_24BPP){
            pixels.data[j]=data[i*3]; pixels.data[j+1]=data[i*3+1]; pixels.data[j+2]=data[i*3+2]; pixels.data[j+3]=255;
          }else throw Error('Unknown PDF.js image kind: '+image.kind);
        }
      }
      source.context.putImageData(pixels,0,0);
    }
    if(bitmap&&maskColor){
      source.context.globalCompositeOperation='source-in';
      source.context.fillStyle=maskColor;
      source.context.fillRect(0,0,w,h);
    }
    return source;
  }catch(error){source.close();throw error;}
}

export function imageElement(id: string,image: PdfImage,g: Graphics,page: Bounds,
  cache: WeakMap<PdfImage,string>,mask=false): Studio.Element|undefined {
  const oriented = compose(g.matrix,[1,0,0,-1,0,1]);
  const bounds = transformBounds(oriented,[0,0,1,1]);
  const visible = [page,...g.clips.map(c=>c.bounds)].reduce(intersect,bounds);
  const [x,y,r,b]=visible,w=r-x,h=b-y;
  if(w<=0||h<=0) return;
  const simple=oriented[0]>0&&oriented[3]>0&&Math.abs(oriented[1])+Math.abs(oriented[2])<0.001
    && contains(visible,bounds) && g.clips.every(c=>c.rectangle) && !mask;
  const element: Studio.Element = {id,kind:'image',name:mask?'PDF image mask':'PDF image',x,y,w,h,opacity:g.fillAlpha};
  if(simple && cache.has(image)) return {...element,data:cache.get(image)};
  if(mask && g.fill==='pattern') throw Error('Pattern-filled image mask');
  const source=imageCanvas(image,mask?g.fill:undefined);
  try{
    if(simple && Math.max(image.width,image.height)<=2048){
      const data=png(source.canvas);
      cache.set(image,data);
      return {...element,data};
    }
    const resolution=simple ? Math.min(image.width/w,image.height/h) : Math.max(1.5,Math.min(3,image.width/w,image.height/h));
    const scale=Math.min(resolution,2048/Math.max(w,h));
    const target=canvasSized(w*scale,h*scale);
    try{
      const {context:ctx}=target;
      ctx.setTransform(scale,0,0,scale,-x*scale,-y*scale);
      for(const clip of g.clips) ctx.clip(new Path2D(clip.path),clip.rule);
      ctx.transform(...oriented);
      ctx.drawImage(source.canvas,0,0,1,1);
      const data=png(target.canvas);
      if(simple) cache.set(image,data);
      return {...element,data,raster:!simple||undefined};
    }finally{target.close();}
  }finally{source.close();}
}

export function atlasImages(image:PdfImage,tiles:ImageTile[],visit:(tile:PdfImage,transform:Matrix,index:number)=>void){
  const source=imageCanvas(image);
  try{
    for(const [i,tile] of tiles.entries()){
      const data=source.context.getImageData(tile.x,tile.y,tile.w,tile.h);
      visit({width:tile.w,height:tile.h,data:data.data,kind:ImageKind.RGBA_32BPP},tile.transform,i);
    }
  }finally{source.close();}
}

export function imageWithMatrix(graphics:Graphics,matrix: Matrix):Graphics {
  return {...graphics,matrix:compose(graphics.matrix,matrix)};
}

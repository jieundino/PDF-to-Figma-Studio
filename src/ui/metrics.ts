import { canvasSized } from '../parser/images';

function load(data:string):Promise<HTMLImageElement>{
  return new Promise((resolve,reject)=>{
    const image=new Image();
    image.onload=()=>resolve(image);
    image.onerror=()=>reject(Error('PNG 디코딩 실패'));
    image.src='data:image/png;base64,'+data;
  });
}

export async function comparePng(png:string,reference:string){
  const [a,b]=await Promise.all([load(png),load(reference)]);
  const scale=Math.min(1,512/Math.max(b.width,b.height));
  const w=Math.max(1,Math.round(b.width*scale)),h=Math.max(1,Math.round(b.height*scale));
  function read(image:HTMLImageElement){
    const {context,close}=canvasSized(w,h);
    try{
      context.fillStyle='#fff';
      context.fillRect(0,0,w,h);
      context.drawImage(image,0,0,w,w*image.height/image.width);
      return context.getImageData(0,0,w,h).data;
    }finally{close();}
  }
  const x=read(a),y=read(b);
  let total=0,changed=0;
  const tiles=Array.from({length:16},()=>({changed:0,total:0}));
  for(let i=0;i<x.length;i+=4){
    const d=Math.abs(x[i]-y[i])+Math.abs(x[i+1]-y[i+1])+Math.abs(x[i+2]-y[i+2]);
    total+=d;
    const p=i/4,tx=Math.floor(p%w*4/w),ty=Math.floor(Math.floor(p/w)*4/h);
    const tile=tiles[ty*4+tx];
    tile.total++;
    if(d/3>20){changed++;tile.changed++;}
  }
  const regions=tiles.map(({changed,total},index)=>({index,percentage:total?100*changed/total:0}))
    .sort((a,b)=>b.percentage-a.percentage).slice(0,3).filter(t=>t.percentage>=1)
    .map(t=>`${Math.floor(t.index/4)+1}행 ${t.index%4+1}열 ${t.percentage.toFixed(1)}%`);
  return `RGB MAE ${(total/(w*h*3)).toFixed(2)}/255 · 차이 >20 ${(100*changed/(w*h)).toFixed(1)}% · ${w}×${h} · PNG 종횡비 차이 ${(100*Math.abs(a.width/a.height-b.width/b.height)/(b.width/b.height)).toFixed(2)}%${regions.length?' · 차이 집중 구역 (4×4): '+regions.join(', '):''}`;
}

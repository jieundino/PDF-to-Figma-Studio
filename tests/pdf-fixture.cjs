const fs=require('node:fs');
function writePdf(file,objects){
  const data=[Buffer.from('%PDF-1.7\n')];
  let at=data[0].length;
  const offsets=[];
  for(const [index,body] of objects.entries()){
    offsets.push(at);
    const parts=[Buffer.from((index+1)+' 0 obj\n'),...([body].flat()).map(v=>Buffer.isBuffer(v)?v:Buffer.from(v)),Buffer.from('\nendobj\n')];
    at+=parts.reduce((sum,part)=>sum+part.length,0);
    data.push(...parts);
  }
  const xref='xref\n0 '+(offsets.length+1)+'\n0000000000 65535 f \n'+offsets.map(v=>String(v).padStart(10,'0')+' 00000 n \n').join('');
  data.push(Buffer.from(xref+'trailer\n<< /Size '+(offsets.length+1)+' /Root 1 0 R >>\nstartxref\n'+at+'\n%%EOF\n'));
  const fd=fs.openSync(file,'w');
  try{for(const part of data)fs.writeFileSync(fd,part);}finally{fs.closeSync(fd);}
}
function stream(content){
  return ['<< /Length '+Buffer.byteLength(content)+' >>\nstream\n',content,'\nendstream'];
}
function gradient(file){
  writePdf(file,[
    '<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 90] /Resources << /Shading << /G 5 0 R >> >> /Contents 4 0 R >>',
    stream('q 10 20 180 50 re W n /G sh Q'),
    '<< /ShadingType 2 /ColorSpace /DeviceRGB /Coords [10 0 190 0] /Function << /FunctionType 2 /Domain [0 1] /C0 [1 0 0] /C1 [0 0 1] /N 1 >> /Extend [true true] >>'
  ]);
}
function large(file){
  writePdf(file,[
    '<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 90] /Resources << >> /Contents 4 0 R >>',
    stream('0.1 0.3 0.6 rg 20 20 100 40 re f'),stream(Buffer.alloc(33*1024*1024))
  ]);
}
module.exports={gradient,large};

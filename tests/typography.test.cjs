const assert=require('node:assert/strict');
const fs=require('node:fs');
const test=require('node:test');
const vm=require('node:vm');
const {transformSync}=require('esbuild');
const mock=require('./mock.cjs');

const compiled={exports:{}};
vm.runInNewContext(transformSync(fs.readFileSync('src/parser/typography.ts','utf8'),
  {loader:'ts',format:'cjs'}).code,{module:compiled});
const {restoreTypography}=compiled.exports;
const text=(id,body,x,y,style='Regular')=>({id,kind:'text',text:body,x,y,size:20,color:'#3366cc',
  layout:{baseline:[x,y],ascent:.8,descent:.2},font:'Pretendard',style});
const outline=(id,body,x,y)=>({...text(id,body,x,y),font:'FigmaGlyphs'});
const plan=(elements,outlineTextIds=[])=>({w:600,h:400,elements,outlineTextIds,warnings:[]});

test('restores an exact heading or repeated label by position and preserves exported color',()=>{
  const target=plan([outline('a','Title',30,40),outline('b','Title',30,120)],['a','b']);
  const donor=plan([text('c','Title',30,40,'Extra Bold'),text('d','Title',30,120,'Medium')]);
  assert.equal(restoreTypography(target,donor).length,2);
  assert.equal(target.elements[0].style,'Extra Bold');
  assert.equal(target.elements[1].style,'Medium');
  assert.equal(target.elements[0].color,'#3366cc');
});

test('preserves changed text and skips ambiguous matches and regular PDF text',()=>{
  const target=plan([outline('a','Changed',30,40),outline('b','Repeat',30,120),
    outline('c','Regular PDF text',30,220)],['a','b']);
  const donor=plan([text('old','Original',30,40),text('copy1','Repeat',30,120),
    text('copy2','Repeat',31,120),text('c','Regular PDF text',30,220)]);
  assert.equal(restoreTypography(target,donor).length,0);
  assert.ok(target.elements.every(e=>e.font==='FigmaGlyphs'));
});

test('loads installed Pretendard Extra Bold for the restored Figma text layer',async()=>{
  const model=mock();
  const frame=model.f.createFrame();
  const target=plan([{...outline('a','Title',30,40),w:65,h:24}],['a']);
  restoreTypography(target,plan([text('s','Title',30,40,'Extra Bold')]));
  const layer=await model.studio.createLayer(frame,target.elements[0],{scale:1},
    {substitutions:[],warnings:[]},new Map());
  assert.equal(layer.fontName.family,'Pretendard');
  assert.equal(layer.fontName.style,'Extra Bold');
});

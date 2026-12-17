const assert=require('node:assert/strict');
const test=require('node:test');
const mock=require('./mock.cjs');

const options={mode:'both',gap:80,columns:4,retries:0,delay:0,fallback:'',scale:1,validateOnly:false,legacy:false,visual:false};
const label={id:'t6',kind:'text',x:131.95,y:368.55,w:85.69,h:13.72,size:11.5,text:'<VectorKey>',
  font:'Pretendard',style:'Semi Bold',layout:{baseline:[131.95,379.5],ascent:0.952,descent:0.241,center:174.8,boxWidth:104.7}};

test('diagram label is centered and fits its PDF span under a wider substitute font',async()=>{
  const m=mock();
  const create=m.f.createText;
  m.f.createText=()=>{
    const node=create();
    Object.defineProperty(node,'width',{
      get:()=>node.characters.length*(node.fontSize*.78+(node.letterSpacing?.value||0)),set(){}
    });
    return node;
  };
  const result={warnings:[],substitutions:[]};
  const layer=await m.studio.createLayer(m.f.createFrame(),label,options,result,new Map());
  assert.equal(layer.characters,label.text);
  assert.ok(layer.fontSize<label.size);
  assert.ok(layer.fontSize>=0.83*label.size);
  assert.ok(layer.letterSpacing.value<=0);
  assert.ok(layer.width<label.layout.boxWidth);
  assert.equal(layer.x+layer.width/2,label.layout.center);
  assert.equal(layer.y,label.y);
});

test('a narrow font keeps natural tracking and a source-left anchor',async()=>{
  const m=mock();
  const result={warnings:[],substitutions:[]};
  const item={...label,x:20,w:35,text:'DoT',layout:{baseline:[20,16],ascent:0.952,descent:0.241}};
  const layer=await m.studio.createLayer(m.f.createFrame(),item,options,result,new Map());
  assert.equal(layer.letterSpacing.value,0);
  assert.equal(layer.x,20);
});

test('a rectangular clip wraps just the affected editable path',async()=>{
  const m=mock();
  const e={id:'v1',kind:'vector',x:10,y:5,w:50,h:30,
    svg:'<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><path d="M0 0 L80 40"/></svg>',
    vectorOffset:{x:-8,y:-3,w:80,h:40}};
  const result={warnings:[],substitutions:[]};
  const layer=await m.studio.createLayer(m.f.createFrame(),e,options,result,new Map());
  assert.equal(layer.clipsContent,true);
  assert.equal(layer.width,50);
  assert.equal(layer.children[0].x,-8);
  assert.equal(layer.children[0].children[0].type,'VECTOR');
});

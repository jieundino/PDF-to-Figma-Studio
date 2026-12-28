const assert=require('node:assert/strict');
const test=require('node:test');
const mock=require('./mock.cjs');

const options={mode:'editable',gap:40,columns:2,retries:0,delay:0,fallback:'',scale:1,validateOnly:false,legacy:false,visual:false};
const doc='b'.repeat(64);
const plan={number:1,title:'Test',w:120,h:80,hash:'A',warnings:[],unsupported:[],
  identityVersion:'pdfjs-5.4.624-plan-2',
  elements:[{id:'t1',kind:'text',x:8,y:10,w:50,h:12,size:12,text:'Original',font:'Inter'}],
  reference:{id:'ref',kind:'reference',x:0,y:0,w:120,h:80}};
const newPlan={...plan,hash:'B',identityVersion:'pdfjs-5.4.624-plan-3',
  elements:[{...plan.elements[0],x:12,text:'New layout'}]};
const run=(m,p,o=options,inject)=>m.studio.processPage(doc,p,'editable',o,{x:0,y:0},()=>false,()=>{},inject);

test('staged opt-in cross-version upgrade rolls back on failure then replaces the old frame',async()=>{
  const m=mock();
  const old=await run(m,plan);
  const failed=await run(m,newPlan,{...options,upgrade:true},()=>{throw Error('injected');});
  assert.ok(failed.errors.some(e=>e.includes('original frame preserved')));
  assert.equal(m.page.children.length,1);
  assert.equal(m.page.children[0].id,old.frameId);
  const updated=await run(m,newPlan,{...options,upgrade:true});
  assert.equal(updated.status,'COMPLETED');
  assert.notEqual(updated.frameId,old.frameId);
  assert.equal(m.page.children.length,1);
  assert.equal(m.page.children[0].children[0].characters,'New layout');
});

test('cross-version upgrade protects a frame containing a changed user layer',async()=>{
  const m=mock();
  const old=await run(m,plan);
  m.page.children[0].children[0].characters='User edit';
  const result=await run(m,newPlan,{...options,upgrade:true});
  assert.equal(result.status,'PARTIAL');
  assert.equal(result.frameId,old.frameId);
  assert.equal(m.page.children.length,1);
  assert.equal(m.page.children[0].children[0].characters,'User edit');
});

test('v0.4.1 stages an OCR-only revision and keeps a manually edited OCR frame',async()=>{
  const oldPlan={...plan,identityVersion:'pdfjs-5.4.624-plan-3-ocr-1'};
  const revised={...newPlan,identityVersion:'pdfjs-5.4.624-plan-3-ocr-2'};
  for(const edited of [false,true]){
    const m=mock();
    const old=await run(m,oldPlan);
    if(edited)m.page.children[0].children[0].characters='Checked OCR';
    const next=await run(m,revised,{...options,upgrade:true});
    assert.equal(m.page.children.length,1);
    assert.equal(next.frameId===old.frameId,edited);
    assert.equal(m.page.children[0].children[0].characters,edited?'Checked OCR':'New layout');
  }
});

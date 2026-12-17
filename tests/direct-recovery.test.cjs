const assert=require('node:assert/strict');
const test=require('node:test');
const mock=require('./mock.cjs');

const options={mode:'both',gap:80,columns:4,retries:3,delay:0,fallback:'',scale:1,validateOnly:false,legacy:false,visual:false};
const doc='a'.repeat(64);
const ref={id:'reference',kind:'reference',x:0,y:0,w:200,h:100,data:'aGVsbG8='};
const elements=[
  {id:'t1',kind:'text',x:5,y:5,w:60,h:12,text:'한글 Test',font:'Noto Sans KR',size:12},
  {id:'v2',kind:'vector',x:50,y:40,w:15,h:12,shape:'rectangle',color:'#0f7f21'},
  {id:'i3',kind:'image',x:90,y:15,w:20,h:20,data:'aW1hZ2U='}
];
const plan={number:9,title:'Page 9',w:200,h:100,hash:'h',elements,reference:ref,warnings:[],unsupported:[],identityVersion:'pdfjs-5.4.624-plan-1'};
const position={x:0,y:0};
const apply=(m,p=plan,o=options,inject)=>m.studio.processPage(doc,p,'editable',o,position,()=>false,()=>{},inject);

test('staging swaps only after successful structural verification',async()=>{
  const m=mock();
  await apply(m,plan,{...options,retries:0},()=>{throw Error('injected empty');});
  const original=m.page.children[0];
  const failed=await apply(m,plan,{...options,staging:true,retries:0},()=>{throw Error('staged error');});
  assert.equal(failed.status,'FAILED');
  assert.equal(m.page.children[0],original);
  assert.equal(m.page.children.length,1);
  const recovered=await apply(m,plan,{...options,staging:true});
  assert.equal(recovered.status,'COMPLETED');
  assert.notEqual(recovered.frameId,original.id);
  assert.equal(m.page.children.length,1);
});

test('staging preserves existing edits while recovering image and vector layers',async()=>{
  const m=mock();
  await apply(m,plan,{...options,retries:0},id=>{if(id!=='t1')throw Error('injected omission');});
  const original=m.page.children[0];
  const text=original.children[0];
  text.characters='사용자 편집';
  const result=await apply(m,plan,{...options,staging:true},(id,attempt)=>{
    if(id==='v2'&&!attempt)throw Error('transient vector');
  });
  assert.equal(result.status,'COMPLETED');
  assert.equal(result.attempts,1);
  assert.equal(result.frameId,original.id);
  assert.equal(original.children[0],text);
  assert.equal(original.children[0].characters,'사용자 편집');
});

test('direct and v0.1.0 plans have independent identities and preserve prior imports',async()=>{
  const m=mock();
  const legacy={...plan,identityVersion:undefined,hash:'legacy'};
  const old=await apply(m,legacy);
  const direct=await apply(m);
  assert.notEqual(old.frameId,direct.frameId);
  assert.equal((await apply(m)).frameId,direct.frameId);
  assert.equal((await apply(m,legacy)).frameId,old.frameId);
  assert.equal(m.page.children.length,2);
});

test('direct optional legacy adoption accepts only a unique numbered size match',async()=>{
  const m=mock();
  const prior=m.f.createFrame();prior.name='09 · Original title';prior.resize(200,100);
  const first=await apply(m,plan,{...options,legacy:true});
  assert.equal(first.frameId,prior.id);
  const q={...plan,number:10,hash:'h10'};
  for(const title of ['A','B']){
    const f=m.f.createFrame();f.name='10 · '+title;f.resize(200,100);
  }
  assert.equal((await apply(m,q,{...options,legacy:true})).status,'PARTIAL');
  assert.equal(m.page.children.length,3);
});

test('main accepts status probes and never replays a completed request',async()=>{
  const m=mock(),messages=[];
  m.f.ui.postMessage=x=>messages.push(x);
  const channel='f'.repeat(32);
  await m.f.ui.onmessage({type:'hello',revision:2,request:0,job:'bridge',channel});
  assert.equal(messages.at(-1).type,'connected');
  assert.equal(messages.at(-1).channel,channel);
  const begin={type:'begin',request:1,job:'job',channel,documentId:doc,catalog:[plan],modes:['editable'],options};
  await m.f.ui.onmessage(begin);
  assert.equal(messages.at(-1).type,'ready');
  await m.f.ui.onmessage({...begin,request:10});
  assert.equal(messages.at(-1).request,10);
  const request={type:'page',request:2,job:'job',channel,pageId:'9:editable',plan,mode:'editable'};
  const pending=m.f.ui.onmessage(request);
  await m.f.ui.onmessage({type:'pageStatus',request:3,job:'job',channel,pageId:request.pageId});
  assert.equal(messages.find(m=>m.request===3).type,'running');
  await pending;
  await m.f.ui.onmessage({type:'pageStatus',request:4,job:'job',channel,pageId:request.pageId});
  assert.equal(messages.at(-1).type,'done');
  await m.f.ui.onmessage({...request,request:5});
  assert.equal(messages.at(-1).request,5);
  assert.equal(m.page.children.length,1);
});

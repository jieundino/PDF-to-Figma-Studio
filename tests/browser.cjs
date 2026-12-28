const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {createHash}=require('node:crypto');
const {chromium}=require('playwright-core');
const mock=require('./mock.cjs');
const fixture=require('./pdf-fixture.cjs');

const base='https://studio.invalid';
const html=fs.readFileSync(path.join(process.env.STUDIO_TEST_DIST||'dist','ui.html'),'utf8');
const browserPath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
const optionalLocalPdf=process.env.STUDIO_LOCAL_REGRESSION_PDF;

async function harness(browser,blocked=false,relay=false,suppressHello=false,wasmAllowed=true){
  const page=await browser.newPage({viewport:{width:540,height:760},acceptDownloads:true});
  const model=mock();
  const outside=[];
  const exceptions=[];
  const records=[];
  let action;
  let outbound=[];
  let dropAck=false,delayAck=0;
  let probes=0;
  let documentId;
  model.f.ui.postMessage=event=>outbound.push(event);
  const baseProcess=model.studio.processPage;
  model.studio.processPage=(doc,plan,mode,o,position,cancel,progress)=>
    baseProcess(doc,plan,mode,o,position,cancel,progress,action?((id,attempt)=>action(plan,mode,id,attempt)):undefined);
  page.on('pageerror',error=>exceptions.push(String(error)));
  page.on('request',request=>{
    if(![base+'/',base+'/plugin'].includes(request.url())&&!request.url().startsWith('blob:'))outside.push(request.url());
  });
  if(relay)await page.addInitScript(()=>{
    if(window===parent)return;
    window.addEventListener('message',event=>{
      if(event.source!==parent||!event.data?.forwardedPluginMessage)return;
      window.dispatchEvent(new MessageEvent('message',{data:{pluginMessage:event.data.forwardedPluginMessage}}));
    });
  });
  await page.route('**/*',async route=>{
    const url=route.request().url();
    if(url===base+'/')return route.fulfill({
      contentType:'text/html',body:`<iframe sandbox="allow-scripts allow-downloads ${blocked?'':'allow-same-origin'}" title="Studio" src="/plugin" style="width:510px;height:720px;border:0"></iframe>`+
      '<script>addEventListener("message", async e=>{if(e.source!==document.querySelector("iframe").contentWindow||!e.data?.pluginMessage)return;'+
      'const messages=await window.studioDispatch(e.data.pluginMessage);for(const message of messages)e.source.postMessage({'+
      (relay?'forwardedPluginMessage':'pluginMessage')+':message},"*");});</script>'
    });
    if(url===base+'/plugin')return route.fulfill({contentType:'text/html',body:html,headers:{
      'content-security-policy':`default-src 'none'; script-src 'unsafe-inline' ${wasmAllowed?"'wasm-unsafe-eval'":''} blob:; worker-src ${blocked?"'none'":"blob:"}; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:; connect-src 'none'`
    }});
    return route.abort('internetdisconnected');
  });
  await page.exposeFunction('studioDispatch',async message=>{
    if(suppressHello&&message.type==='hello')return [];
    if(message.type==='begin')documentId=message.documentId;
    if(message.type==='pageStatus')probes++;
    await model.f.ui.onmessage(message);
    if(message.type==='page'){
      const result=outbound.find(m=>m.type==='done')?.result;
      records.push({plan:message.plan,mode:message.mode,result});
      if(process.env.STUDIO_TEST_PROGRESS)console.log('p.'+message.plan.number,message.mode,result?.status,result?.actual,message.plan.elements.length,
        message.plan.unsupported.join(' / '));
    }
    let reply=outbound;
    outbound=[];
    if(message.type==='page'&&dropAck){
      dropAck=false;
      reply=reply.filter(m=>m.type!=='done');
    }
    if(message.type==='page'&&delayAck){
      const delay=delayAck;delayAck=0;
      await new Promise(resolve=>setTimeout(resolve,delay));
    }
    if(relay&&message.type==='hello')
      reply.unshift({type:'error',request:message.request,job:message.job,channel:'0'.repeat(32),message:'unrelated reply'});
    return reply;
  });
  await page.goto(base+'/');
  const frame=page.frameLocator('iframe');
  const wait=async(pattern,timeout=35000)=>page.waitForFunction(rx=>{
    const child=window.frames[0];
    return !!child;
  },null,{timeout}).then(()=>waitText(frame.locator('#status'),pattern,timeout));
  return {page,frame,model,records,outside,exceptions,wait,
    inject(callback){action=callback;},loseAck(){dropAck=true;},delayAck(ms){delayAck=ms;},get probes(){return probes;},get documentId(){return documentId;}};
}

async function waitText(locator,pattern,timeout){
  await locator.filter({hasText:pattern}).waitFor({timeout});
  return locator.textContent();
}

async function selectFile(h,file,id='pdf'){
  await h.frame.locator('#'+id).setInputFiles(file);
  await h.wait(/분석 준비 완료/);
}

async function done(h,button='start',timeout=240000){
  await h.frame.locator('#'+button).click();
  try{await h.wait(/처리 종료/,timeout);}
  catch(error){
    console.error('Job stalled:',await h.frame.locator('#status').textContent(),(await h.frame.locator('#log').textContent()).slice(0,1400),h.exceptions);
    throw error;
  }
}

function pngInfo(data){
  const bytes=Buffer.from(data,'base64');
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  return {w:bytes.readUInt32BE(16),h:bytes.readUInt32BE(20),bytes:bytes.length};
}

function counts(plan){
  return plan.elements.reduce((acc,e)=>(acc[e.kind]=(acc[e.kind]||0)+1,acc),{text:0,image:0,vector:0});
}

async function synthetic(browser,blocked){
  const h=await harness(browser,blocked);
  const buffer=fs.readFileSync('fixtures/synthetic-mixed.pdf');
  await h.frame.locator('#drop').evaluate((target,bytes)=>{
    const dataTransfer=new DataTransfer();
    dataTransfer.items.add(new File([Uint8Array.from(bytes)],'example.bin',{type:'application/octet-stream'}));
    target.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer}));
  },Array.from(buffer));
  await h.wait(/분석 준비 완료/);
  assert.match(await h.frame.locator('#meta').textContent(),/5페이지.*PDF\.js 5\.4\.624/);
  await h.frame.locator('.preview img[src]').first().waitFor({timeout:20000});
  const details=await h.frame.locator('#log').textContent();
  assert.equal(details.includes('내장 호환 모드'),blocked,details);
  await h.frame.locator('#mode').selectOption('both');
  await done(h);
  assert.equal(h.records.length,10);
  const editable=h.records.filter(r=>r.mode==='editable');
  const p1=editable[0].plan;
  const string=p1.elements.map(e=>e.text||'').join(' ');
  assert.match(string,/Hello/);assert.match(string,/한글/);assert.match(string,/int main/);
  assert.ok(p1.elements.some(e=>e.kind==='vector'));
  assert.ok(editable[1].plan.elements.some(e=>e.kind==='image'&&pngInfo(e.data).bytes>100));
  assert.equal(editable[2].plan.elements.length,0);
  assert.equal(editable[2].result.status,'COMPLETED');
  assert.deepEqual(editable.slice(3).map(r=>[r.plan.w,r.plan.h]),[[200,300],[240,140]]);
  assert.ok(h.records.filter(r=>r.mode==='reference').every(r=>pngInfo(r.plan.reference.data).bytes>100));
  if(!blocked){
    // Referencing the same PDF in Reference mode reuses Both-mode reference frames.
    await h.frame.locator('#mode').selectOption('reference');
    await h.frame.locator('#range').fill('1-2');await h.frame.locator('#apply').click();
    await done(h);
    assert.equal(h.model.page.children.length,10);
    for(const [fixture,expected] of [['encrypted.pdf',/암호가 필요한 PDF/],['corrupt.pdf',/Invalid PDF|InvalidPDF/]]){
      await h.frame.locator('#pdf').setInputFiles(path.join('fixtures',fixture));
      await h.wait(/파일 읽기 실패/);
      assert.match(await h.frame.locator('#log').textContent(),expected);
    }
    await selectFile(h,'fixtures/encrypted-empty-user-password.pdf');
    assert.match(await h.frame.locator('#meta').textContent(),/암호화됨/);
    await h.frame.locator('#mode').selectOption('editable');
    await selectFile(h,'fixtures/korean-cmap.pdf');await done(h);
    assert.match(h.records.at(-1).plan.elements.map(e=>e.text).join(' '),/한글 가나다/);
    await selectFile(h,'fixtures/scan.pdf');await done(h);
    assert.deepEqual(counts(h.records.at(-1).plan),{text:0,image:1,vector:0});
    await selectFile(h,'fixtures/one-page.pdf');await done(h);
    assert.ok(h.records.at(-1).plan.elements.some(e=>e.kind==='text'&&e.color==='#2e3db8'));
    assert.ok(h.records.at(-1).plan.elements.some(e=>e.shape==='rectangle'));
    // A malformed outbound plan error is isolated to its page by the queue.
    h.inject((p,mode,id,attempt)=>{if(p.number===1&&mode==='editable'&&id.startsWith('t')&&attempt===0)throw Error('transient');});
    await selectFile(h,'fixtures/synthetic-mixed.pdf');await done(h);
    await h.frame.locator('#logs').evaluate(el=>{el.open=true;});
  }
  assert.deepEqual(h.outside,[]);
  assert.deepEqual(h.exceptions,[]);
  console.log('PASS · packaged iframe '+(blocked?'CSP-blocked worker → in-page fallback':'Blob worker')+' · '+h.records.length+' page-mode messages · no external requests');
  await h.page.close();
}

async function recoveryRegression(browser,file,custom=false){
  const h=await harness(browser);
  await selectFile(h,file);
  assert.match(await h.frame.locator('#meta').textContent(),/19페이지/);
  await h.frame.locator('#mode').selectOption('both');
  await h.frame.locator('#recover').uncheck();
  h.inject(p=>{if(p.number>=9)throw Error('regression: empty frame');});
  await done(h);
  assert.equal(h.model.page.children.length,38);
  const first=h.records.slice();
  assert.equal(first.length,38);
  const preserved=h.model.page.children.slice(0,16).map(f=>[f.id,f.children.map(n=>n.id)]);
  for(const r of first){
    if(r.plan.number>=9){assert.equal(r.result.actual,0);assert.equal(r.result.status,'FAILED');}
    else assert.equal(r.result.actual,r.result.expected);
  }
  const emptyIds=new Set(h.model.page.children.slice(16).map(f=>f.id));
  h.inject();
  await h.frame.locator('#recover').check();
  await done(h,'retry');
  const restored=h.records.slice(38);
  assert.equal(restored.length,22);
  for(const r of restored){
    assert.ok(emptyIds.has(r.result.frameId));
    assert.equal(r.result.actual,r.result.expected);
    assert.equal(r.result.status,r.plan.unsupported.length?'PARTIAL':'COMPLETED');
  }
  assert.equal(h.model.page.children.length,38);
  assert.deepEqual(h.model.page.children.slice(0,16).map(f=>[f.id,f.children.map(n=>n.id)]),preserved);
  const p9=restored.find(r=>r.plan.number===9&&r.mode==='editable');
  assert.ok(p9.plan.elements.some(e=>e.kind==='text'&&e.text?.trim()));
  if(!custom)assert.match(p9.plan.elements.map(e=>e.text).join(' '),/Recovery seed 09/);
  const userFrame=h.model.page.children.find(f=>f.id===p9.result.frameId);
  const edited=userFrame.children.find(n=>n.type==='TEXT');
  edited.characters='사용자 직접 편집';
  const missing=userFrame.children.find(n=>n.getPluginData('elementId').startsWith('v'));
  const missingId=missing.getPluginData('elementId');missing.remove();
  await h.frame.locator('#range').fill('9');await h.frame.locator('#apply').click();
  await done(h,'repair');
  assert.equal(edited.characters,'사용자 직접 편집');
  assert.ok(userFrame.children.some(n=>n.getPluginData('elementId')===missingId));
  assert.equal(h.model.page.children.length,38);
  assert.deepEqual(h.outside,[]);
  assert.deepEqual(h.exceptions,[]);
  const plans=first.filter(r=>r.mode==='editable').map(r=>r.plan);
  assert.ok(plans.every(p=>counts(p).text>0&&counts(p).vector>0&&p.elements.some(e=>/[가-힣]/.test(e.text||''))));
  assert.ok(first.filter(r=>r.mode==='reference').every(r=>pngInfo(r.plan.reference.data).bytes>100));
  assert.equal(plans.reduce((sum,p)=>sum+counts(p).image,0),19);
  console.log('PASS · '+(custom?'local':'synthetic')+' 19-page PDF · 38 mock frames · 16 preserved · 22 repaired · user edit retained');
  await h.page.close();
}

async function faultScenarios(browser){
  const h=await harness(browser);
  await selectFile(h,'fixtures/synthetic-mixed.pdf');
  await h.frame.locator('#mode').selectOption('reference');
  await h.frame.locator('#range').fill('1-2');await h.frame.locator('#apply').click();
  await h.frame.locator('body').evaluate(()=>{
    const toDataURL=HTMLCanvasElement.prototype.toDataURL;
    let thrown=false;
    HTMLCanvasElement.prototype.toDataURL=function(...args){
      if(this.width>208&&!thrown){thrown=true;throw Error('injected reference render failure');}
      return toDataURL.apply(this,args);
    };
  });
  await done(h);
  assert.equal(await h.frame.locator('#resultRows tr[data-state=FAILED]').count(),1);
  assert.equal(await h.frame.locator('#resultRows tr[data-state=COMPLETED]').count(),1);
  await done(h,'retry');
  assert.equal(h.model.page.children.length,2);

  await h.frame.locator('#mode').selectOption('editable');
  await h.frame.locator('#range').fill('1');await h.frame.locator('#apply').click();
  await h.frame.locator('body').evaluate(()=>{
    const original=window.setTimeout;
    window.setTimeout=(fn,delay,...args)=>original(fn,delay===180000?100:delay,...args);
  });
  h.loseAck();
  await done(h);
  assert.ok(h.probes>=1);
  assert.equal(h.model.page.children.length,3);

  await h.frame.locator('#range').fill('4-5');await h.frame.locator('#apply').click();
  h.delayAck(1000);
  await h.frame.locator('#start').click();
  await h.frame.locator('#cancel').click();
  await h.wait(/취소 ·/);
  await h.page.reload();
  await selectFile(h,'fixtures/synthetic-mixed.pdf');
  await h.frame.locator('#range').fill('4-5');await h.frame.locator('#apply').click();
  await done(h);
  assert.equal(h.model.page.children.length,5);
  await selectFile(h,'fixtures/legacy-synthetic.json','legacyJson');
  await h.frame.locator('#range').fill('9');await h.frame.locator('#apply').click();
  await done(h);
  assert.equal(h.model.page.children.length,6);
  assert.equal(h.records.at(-1).plan.identityVersion,undefined);
  assert.deepEqual(h.outside,[]);
  assert.deepEqual(h.exceptions,[]);
  console.log('PASS · injected PNG failure isolated · lost ACK probed · cancel and reopen resumed · v0.1 JSON opened');
  await h.page.close();
}

async function forwardedReply(browser){
  const h=await harness(browser,true,true);
  await waitText(h.frame.locator('#connection'),/Figma main 연결됨/,10000);
  await selectFile(h,'fixtures/one-page.pdf');
  await done(h,'start',22000);
  assert.equal(h.records.length,1);
  assert.equal(h.records[0].result.status,'COMPLETED');
  assert.deepEqual(h.outside,[]);
  assert.deepEqual(h.exceptions,[]);
  console.log('PASS · Figma reply forwarded without a source window, including when the Blob worker is blocked');
  await h.page.close();
}

async function disconnectedBridge(browser){
  const h=await harness(browser,true,true,true);
  await selectFile(h,'fixtures/one-page.pdf');
  await h.frame.locator('#start').click();
  await h.wait(/Figma main 연결 응답이 없습니다/,12000);
  assert.equal(await h.frame.locator('#resultRows tr').count(),0);
  assert.equal(h.model.page.children.length,0);
  assert.equal(h.records.length,0);
  console.log('PASS · missing Figma main reply reported before queueing or mutating pages');
  await h.page.close();
}

async function labelFidelity(browser){
  const h=await harness(browser,true,true);
  await selectFile(h,'fixtures/fidelity-6.pdf');
  assert.match(await h.frame.locator('#meta').textContent(),/6페이지/);
  await h.frame.locator('#range').fill('6');
  await h.frame.locator('#apply').click();
  await done(h);
  const record=h.records.at(-1);
  const sample=record.plan.elements.find(e=>e.text?.trim()==='<VectorKey>');
  const {baseline,width,center}=JSON.parse(fs.readFileSync('fixtures/fidelity-geometry.json','utf8'));
  assert.ok(sample);
  assert.ok(Math.abs(sample.layout.baseline[0]-baseline[0])<0.2);
  assert.ok(Math.abs(sample.layout.baseline[1]-baseline[1])<0.2);
  assert.ok(Math.abs(sample.w-width)<0.2,JSON.stringify(sample));
  assert.ok(Math.abs(sample.layout.center-center)<1,'Expected source-centered box label: '+JSON.stringify(sample.layout));
  const layer=h.model.page.children[0].children.find(n=>n.getPluginData('elementId')===sample.id);
  assert.equal(layer.type,'TEXT');
  assert.ok(Math.abs(layer.x+layer.width/2-sample.layout.center)<0.01);
  assert.ok(layer.letterSpacing.value<=0 && layer.width<sample.layout.boxWidth);
  console.log('PASS · synthetic page 6 · source baseline and width · editable label stays within its box in mock Figma');
  await h.page.close();
}

async function advanced(browser){
  const scan='fixtures/ocr-scan.pdf';
  const h=await harness(browser,true,true);
  await selectFile(h,scan);
  await h.frame.locator('summary').filter({hasText:'고급 설정'}).click();
  await h.frame.locator('#ocr').check();
  await done(h);
  const ocr=h.records.at(-1).plan;
  assert.equal(ocr.ocrError,undefined);
  const lines=ocr.elements.filter(e=>e.confidence!==undefined);
  const text=lines.map(e=>e.text).join(' ');
  const korean=text.replace(/[^가-힣]/g,'');
  const truth='한글문서테스트';
  assert.equal(korean.length,truth.length);
  const koreanErrors=[...truth].filter((char,i)=>char!==korean[i]).length;
  assert.ok(koreanErrors<=1,'Korean fixture character mismatch: '+korean);
  assert.match(text,/Offline OCR sample 123/i);
  assert.ok(h.model.page.children[0].children.some(n=>n.type==='TEXT'&&!n.visible));
  assert.deepEqual(h.outside,[]);
  await h.page.close();
  const limited=await harness(browser,true,true,false,false);
  await selectFile(limited,scan);
  await limited.frame.locator('summary').filter({hasText:'고급 설정'}).click();
  await limited.frame.locator('#ocr').check();await done(limited);
  const limitedPlan=limited.records.at(-1).plan;
  assert.match(limitedPlan.ocrError,/로컬 OCR/);
  assert.equal(limitedPlan.elements.filter(e=>e.kind==='image').length,1);
  assert.equal(await limited.frame.locator('#resultRows tr[data-state=PARTIAL]').count(),1);
  assert.deepEqual(limited.outside,[]);
  await limited.page.close();
  console.log('PASS · Korean and English OCR with workers blocked, Korean substitutions '+koreanErrors+'/'+truth.length+' · WASM-blocked fallback keeps the image');

  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-pdf-test-'));
  const largeFile=path.join(dir,'large.pdf'),gradientFile=path.join(dir,'gradient.pdf');
  const other=await harness(browser,true,true);
  try{
    fixture.large(largeFile); fixture.gradient(gradientFile);
    await selectFile(other,largeFile);
    assert.match(await other.frame.locator('#meta').textContent(),/로컬 구간 읽기/);
    await done(other);
    assert.equal(other.documentId,createHash('sha256').update(fs.readFileSync(largeFile)).digest('hex'));
    assert.equal(other.records.at(-1).plan.elements[0].shape,'rectangle');
    await selectFile(other,gradientFile);await done(other);
    const gradient=other.records.at(-1).plan.elements.find(e=>e.name==='PDF gradient');
    assert.ok(gradient,JSON.stringify(other.records.at(-1).plan.unsupported));
    assert.match(gradient.svg,/<linearGradient/);
    assert.ok(Math.abs(gradient.x-10)<0.05&&Math.abs(gradient.w-180)<0.05);
    assert.deepEqual(other.outside,[]);
    console.log('PASS · 33 MiB local range reads and incremental SHA-256 · clipped axial PDF gradient emitted as SVG');
  }finally{
    await other.page.close();
    for(const file of [largeFile,gradientFile])if(fs.existsSync(file))fs.unlinkSync(file);
    fs.rmdirSync(dir);
  }
}

async function internalLinks(browser){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-page-links-'));
  const pdf=path.join(dir,'links.pdf');
  const h=await harness(browser,true,true);
  try{
    fixture.internalLinks(pdf);
    await selectFile(h,pdf);
    await done(h,'importAll');
    assert.equal(h.records.length,2);
    const frame=page=>h.model.page.children.find(node=>node.id===h.records[page-1].result.frameId);
    const hyperlink=(page,text)=>frame(page).children.find(node=>node.characters===text).getRangeHyperlink(0,text.length);
    for(const [source,text,target] of [[1,'Next page',2],[2,'Previous page',1]]){
      const link=hyperlink(source,text);
      assert.equal(link?.type,'NODE');
      assert.equal(link.value,frame(target).id);
    }
    assert.equal(hyperlink(1,'Website').value,'https://example.com/');
    const verified=h.records[1].result.pageLinks;
    assert.deepEqual(Array.from(verified,link=>link.state),['verified','verified']);
    assert.deepEqual(h.outside,[]);
    const separate=await harness(browser,true,true);
    try{
      let discardInternalLinks=true;
      const createText=separate.model.f.createText;
      separate.model.f.createText=()=>{
        const node=createText();
        let hyperlink=node.hyperlink;
        Object.defineProperty(node,'hyperlink',{
          get:()=>hyperlink,
          set:value=>{if(!discardInternalLinks||value?.type!=='NODE')hyperlink=value;}
        });
        const original=node.setRangeHyperlink.bind(node);
        node.setRangeHyperlink=(a,b,target)=>{
          if(!discardInternalLinks||target.type!=='NODE')original(a,b,target);
        };
        return node;
      };
      await selectFile(separate,pdf);
      for(const number of ['1','2']){
        await separate.frame.locator('#range').fill(number);
        await separate.frame.locator('#apply').click();
        await done(separate);
        if(number==='1'){
          assert.equal(separate.records.length,1);
          assert.ok(separate.records[0].result.warnings.some(w=>w.includes('미가져오기')));
        }
      }
      assert.equal(separate.records.length,2);
      const first=separate.model.page.children.find(node=>node.id===separate.records[0].result.frameId);
      const source=first.children.find(node=>node.characters==='Next page');
      assert.equal(source.getRangeHyperlink(0,9),null);
      assert.ok(separate.records[1].result.pageLinks.some(link=>link.source===1&&link.state==='failed'));
      const legacy=JSON.parse(source.getPluginData('pdfPageLinks'));
      legacy[0].bound=separate.records[1].result.frameId;
      source.setPluginData('pdfPageLinks',JSON.stringify(legacy));
      discardInternalLinks=false;
      await done(separate);
      assert.equal(source.getRangeHyperlink(0,9).value,separate.records[1].result.frameId);
      assert.ok(separate.records.at(-1).result.pageLinks.every(link=>link.state==='verified'));
      assert.equal(separate.model.page.children.length,2);
    }finally{await separate.page.close();}
    console.log('PASS · direct forward PDF link and named backward link bind actual mock frame IDs · web link preserved');
  }finally{
    await h.page.close();
    fs.rmSync(dir,{recursive:true,force:true});
  }
}

async function outlinedText(browser){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-outline-'));
  const pdf=path.join(dir,'outlined.pdf');
  const h=await harness(browser,true,true);
  try{
    fixture.outlinedText(pdf);
    await selectFile(h,pdf);
    await done(h);
    const {plan,result}=h.records.at(-1);
    const find=text=>plan.elements.find(e=>e.text===text);
    assert.equal(find('AAA').color,'#3366cc');
    assert.equal(find('AAA').hiddenText,undefined);
    assert.equal(find('AA').hiddenText,true);
    assert.equal(find('B').hiddenText,undefined);
    assert.equal(plan.elements.filter(e=>e.kind==='vector').length,1);
    assert.equal(plan.elements.find(e=>e.kind==='vector').shape,'rectangle');
    assert.equal(result.actual,result.expected);
    const frame=h.model.page.children.find(node=>node.id===result.frameId);
    assert.equal(frame.children.find(node=>node.characters==='AA').visible,false);
    console.log('PASS · Figma-style Type 3 text uses matched outline color · unmatched text hidden · decoration and painted Type 3 preserved');
  }finally{
    await h.page.close();
    fs.rmSync(dir,{recursive:true,force:true});
  }
}

async function pageBackground(browser){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-background-'));
  const pdf=path.join(dir,'background.pdf');
  const h=await harness(browser,true,true);
  try{
    fixture.pageBackground(pdf);
    await selectFile(h,pdf);
    await done(h,'importAll');
    const [color,white]=h.records;
    assert.equal(color.plan.background,'#3366cc');
    assert.equal(white.plan.background,'#ffffff');
    assert.equal(color.plan.elements.length,2);
    assert.equal(color.plan.elements[1].w,200);
    assert.equal(white.plan.elements.length,1);
    assert.equal(white.plan.elements[0].fillOpacity,.5);
    const colorFrame=h.model.page.children.find(node=>node.id===color.result.frameId);
    assert.equal(colorFrame.fills[0].color.b,.8);
    colorFrame.fills=[{type:'SOLID',color:{r:1,g:0,b:0}}];
    await done(h,'importAll');
    assert.equal(colorFrame.fills[0].color.r,1);
    assert.equal(h.model.page.children.length,2);
    console.log('PASS · colored and white frame backgrounds collapsed · overlays and manually changed frame fill preserved');
  }finally{
    await h.page.close();
    fs.rmSync(dir,{recursive:true,force:true});
  }
}

function edits(expected, actual) {
  const a=Array.from(expected), b=Array.from(actual);
  const cost=Array.from({length:a.length+1},(_,i)=>[i]);
  cost[0]=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)
    cost[i][j]=Math.min(cost[i-1][j]+1,cost[i][j-1]+1,cost[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
  let i=a.length,j=b.length,insertedSpaces=0,missingSpaces=0;
  while(i||j){
    if(i&&j&&a[i-1]===b[j-1]){i--;j--;}
    else if(j&&cost[i][j]===cost[i][j-1]+1){if(b[--j]===' ')insertedSpaces++;}
    else if(i&&cost[i][j]===cost[i-1][j]+1){if(a[--i]===' ')missingSpaces++;}
    else {if(a[--i]===' ')missingSpaces++;if(b[--j]===' ')insertedSpaces++;}
  }
  return {errors:cost[a.length][b.length],length:a.length,insertedSpaces,missingSpaces};
}

async function ocrBenchmark(browser,destination) {
  const cases=[
    ['ocr-desktop-scan.pdf', [null,['한글 스캔 테스트','문서를 불러옵니다.','텍스트를 수정합니다.','OCR TEST 2026']]],
    ['ocr-fidelity.pdf', JSON.parse(fs.readFileSync('fixtures/ocr-fidelity-truth.json','utf8'))]
  ];
  const evidence=[];
  for(const [pdf,truth] of cases){
    const h=await harness(browser,true,true);
    try{
      await selectFile(h,'fixtures/'+pdf);
      await h.frame.locator('summary').filter({hasText:'고급 설정'}).click();
      await h.frame.locator('#ocr').check();
      const start=performance.now();
      await done(h,'importAll');
      const wallMs=Math.round(performance.now()-start);
      assert.equal(h.records.length,truth.length);
      const gettingReport=h.page.waitForEvent('download');
      await h.frame.locator('#json').click();
      const report=JSON.parse(fs.readFileSync(await (await gettingReport).path(),'utf8'));
      for(const record of h.records){
        const {plan,result}=record;
        assert.equal(plan.ocrError,undefined);
        assert.equal(result.actual,result.expected);
        const frame=h.model.page.children.find(node=>node.id===result.frameId);
        const lines=plan.elements.filter(e=>e.confidence!==undefined).map(e=>{
          const node=frame.children.find(n=>n.getPluginData('elementId')===e.id);
          assert.equal(node.characters,e.text);
          assert.equal(node.visible,false);
          return {native:e.ocrLayout?.rawText,raw:e.ocrLayout?.tsvText??e.text,plan:e.text,characters:node.characters,confidence:e.confidence,
            box:[e.x,e.y,e.w,e.h],node:[node.x,node.y,node.width,node.height],
            size:node.fontSize,font:node.fontName,spacing:node.letterSpacing.value,review:e.ocrLayout?.reviewSpacing};
        });
        assert.ok(lines.length);
        assert.equal(plan.elements.filter(e=>e.kind==='image').length,1);
        const expected=truth[plan.number-1], actual=lines.map(line=>line.characters);
        const score=expected&&{withSpaces:edits(expected.join('\n'),actual.join('\n')),
          withoutSpaces:edits(expected.join('\n').replace(/ /g,''),actual.join('\n').replace(/ /g,'')),
          exactLines:expected.filter((line,i)=>line===actual[i]).length,totalLines:expected.length};
        evidence.push({pdf,page:plan.number,lines,score,expectedLayers:result.expected,actualLayers:result.actual,
          analysisMs:report.results.find(r=>r.page===plan.number&&r.mode===record.mode)?.analysisMs,
          mainMs:result.ms,documentWallMs:wallMs,geometryWarnings:result.warnings.filter(w=>w.startsWith('Geometry deviation'))});
      }
      assert.deepEqual(h.outside,[]);
    }finally{await h.page.close();}
  }
  fs.writeFileSync(destination,JSON.stringify({browser:browser.version(),evidence},null,2));
}

(async()=>{
  const browser=await chromium.launch({executablePath:browserPath,headless:true,
    args:['--js-flags=--liftoff-only --no-wasm-tier-up --wasm-num-compilation-tasks=1']});
  try{
    console.log('Chromium '+browser.version());
    if(process.env.STUDIO_BACKGROUNDS_ONLY)return await pageBackground(browser);
    if(process.env.STUDIO_LOCAL_OUTLINE_PDF){
      const h=await harness(browser,true,true);
      try{
        await selectFile(h,process.env.STUDIO_LOCAL_OUTLINE_PDF);
        if(process.env.STUDIO_LOCAL_TYPOGRAPHY_PDF){
          await h.frame.locator('summary').filter({hasText:'고급 설정'}).click();
          await h.frame.locator('#typographyPdf').setInputFiles(process.env.STUDIO_LOCAL_TYPOGRAPHY_PDF);
          await h.wait(/원본 PDF 글꼴 복원 준비 완료/);
        }
        await done(h,'importAll');
        const evidence=h.records.map(({plan,result})=>({
          page:plan.number,actual:result.actual,expected:plan.elements.length,
          text:plan.elements.filter(e=>e.kind==='text').length,
          hidden:plan.elements.filter(e=>e.hiddenText).length,
          vectors:plan.elements.filter(e=>e.kind==='vector').length,
          background:plan.background,
          typography:plan.warnings.find(w=>w.startsWith('원본 PDF 글꼴·굵기 복원')),
          styles:[...new Set(plan.elements.filter(e=>e.font==='Pretendard').map(e=>e.style))],
          outline:plan.warnings.find(w=>w.startsWith('Type 3 윤곽선'))
        }));
        assert.deepEqual(h.outside,[]);
        assert.ok(evidence.every(row=>row.actual===row.expected));
        if(process.env.STUDIO_LOCAL_TYPOGRAPHY_PDF){
          assert.ok(evidence.some(row=>row.styles.includes('Extra Bold')));
          assert.ok(evidence.some(row=>row.styles.includes('Medium')));
        }
        console.log(JSON.stringify(evidence));
      }finally{await h.page.close();}
      return;
    }
    await pageBackground(browser);
    await outlinedText(browser);
    if(process.env.STUDIO_OUTLINES_ONLY)return;
    await internalLinks(browser);
    if(process.env.STUDIO_LINKS_ONLY)return;
    if(process.env.STUDIO_OCR_BENCHMARK)return await ocrBenchmark(browser,process.env.STUDIO_OCR_BENCHMARK);
    await advanced(browser);
    if(process.env.STUDIO_ADVANCED_ONLY)return;
    await labelFidelity(browser);
    if(process.env.STUDIO_FIDELITY_ONLY)return;
    if(process.env.STUDIO_RELAY_ONLY){await forwardedReply(browser);await disconnectedBridge(browser);return;}
    await synthetic(browser,false);
    await synthetic(browser,true);
    await faultScenarios(browser);
    await forwardedReply(browser);
    await disconnectedBridge(browser);
    await recoveryRegression(browser,'fixtures/recovery-19.pdf');
    if(optionalLocalPdf)await recoveryRegression(browser,optionalLocalPdf,true);
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

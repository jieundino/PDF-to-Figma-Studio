const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');
const {transformSync} = require('esbuild');
const mock = require('./mock.cjs');

const testModule = {exports:{}};
vm.runInNewContext(transformSync(fs.readFileSync('src/parser/ocr-spacing.ts','utf8'),
  {loader:'ts',format:'cjs'}).code,{module:testModule});
const {koreanSpacing} = testModule.exports;
const words = (line,score=95) => line.split(' ').map(text=>({text,score}));

test('reconciles Korean TSV boundaries with native spaces and preserves actual word breaks',()=>{
  const value=koreanSpacing(words('새 문 서 를 열 수 있 습니다.'),'새 문서를 열 수 있습니다.');
  assert.equal(value.text,'새 문서를 열 수 있습니다.');
  assert.equal(value.removed,3);
  assert.equal(value.review,false);
});

test('keeps the TSV result for low confidence, changed characters, or missing native alignment',()=>{
  for(const [line,score,native] of [
    ['가 나 다',54,'가나다'],
    ['가 나 다',94,'가나마'],
    ['가 나 다',94,undefined],
    ['가나 다 라',94,'가 나다라']
  ]){
    const result=koreanSpacing(words(line,score),native);
    assert.equal(result.text,line);
    assert.equal(result.review,true);
  }
  const mixed='한 글 PDF 2.1 (OCR) #';
  assert.equal(koreanSpacing(words(mixed),'한글 PDF 2.1 (OCR) #').text,mixed);
});

test('OCR layout uses the measured font width and retains a hidden editable node',async()=>{
  const model=mock();
  const frame=model.f.createFrame();
  const element={id:'ocr-1',kind:'text',text:'OCR TEST 2026',x:24,y:18,w:105,h:15,size:16.2,
    confidence:96,font:'Noto Sans KR',ocrLayout:{rawText:'OCR TEST 2026',tsvText:'OCR TEST 2026',spacesRemoved:0,reviewSpacing:false}};
  for(const scale of [1,2]){
    const visual=await model.studio.createLayer(frame,element,{scale},{substitutions:[],warnings:[]},new Map());
    assert.equal(visual.characters,element.text);
    assert.equal(visual.visible,false);
    assert.equal(visual.x,24*scale);
    assert.equal(visual.y,18*scale);
    assert.equal(visual.lineHeight.value,15*scale);
    assert.ok(Math.abs(visual.width-105*scale)<.01);
  }
});

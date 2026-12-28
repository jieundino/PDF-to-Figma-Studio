// Run against a locally rendered synthetic PNG to inspect native engine output.
const fs = require('node:fs');
const path = require('node:path');
const {gunzipSync} = require('node:zlib');
const init = require('tesseract.js-core/tesseract-core-lstm.js');

(async () => {
  const wasmBinary = fs.readFileSync(require.resolve('tesseract.js-core/tesseract-core-lstm.wasm'));
  const core = await init({wasmBinary});
  for (const name of ['kor', 'eng']) {
    const root = path.dirname(require.resolve('@tesseract.js-data/' + name + '/package.json'));
    core.FS.writeFile('/' + name + '.traineddata', gunzipSync(fs.readFileSync(path.join(root, '4.0.0_best_int', name + '.traineddata.gz'))));
  }
  const [image, destination, dpi = '220', languages = 'kor+eng'] = process.argv.slice(2);
  core.FS.writeFile('/input', fs.readFileSync(image));
  const api = new core.TessBaseAPI();
  try {
    if (api.Init(null, languages, 1) !== 0) throw Error('OCR initialization failed');
    const defaultPsm = api.GetPageSegMode();
    api.SetVariable('user_defined_dpi', dpi);
    api.SetVariable('hocr_char_boxes', '1');
    const evidence = [];
    for (const psm of [...new Set([defaultPsm, 3, 6, 11])]) {
      const start = performance.now();
      api.SetPageSegMode(psm);
      if (api.SetImageFile(1, 0) !== 0 || api.Recognize(null) !== 0) throw Error('Recognition failed');
      evidence.push({psm, ms: Math.round(performance.now() - start),
        text: api.GetUTF8Text(), tsv: api.GetTSVText(0), hocr: api.GetHOCRText(0)});
      api.Clear();
    }
    fs.writeFileSync(destination, JSON.stringify({defaultPsm, dpi, languages, evidence}, null, 2));
  } finally { api.End(); core.destroy(api); }
})().catch(error => { console.error(error); process.exitCode = 1; });

const fs = require('node:fs/promises');
const path = require('node:path');
const esbuild = require('esbuild');
const pdfRoot = path.dirname(require.resolve('pdfjs-dist/package.json'));
const worker = path.join(pdfRoot, 'legacy/build/pdf.worker.mjs');
const settings = { bundle: true, write: false, target: 'chrome110', minify: true, legalComments: 'none', logLevel: 'warning' };

async function assets(entries) {
  const pairs = [];
  for (const [folder, accepts] of Object.entries(entries)) {
    for (const name of (await fs.readdir(path.join(pdfRoot, folder))).sort()) {
      if (!accepts.test(name)) continue;
      const data = await fs.readFile(path.join(pdfRoot, folder, name));
      pairs.push([folder + '/' + name, data.toString('base64')]);
    }
  }
  return Object.fromEntries(pairs);
}

function replaceOnce(source, pattern, value) {
  if ((source.match(pattern) || []).length !== 1) throw Error('PDF.js adapter signature changed: ' + pattern);
  return source.replace(pattern, () => value);
}

async function build() {
  const readBase64=async file=>(await fs.readFile(file)).toString('base64');
  const coreRoot=path.dirname(require.resolve('tesseract.js-core/package.json'));
  const ocrAssets={wasm:await readBase64(path.join(coreRoot,'tesseract-core-lstm.wasm'))};
  for(const language of ['kor','eng']){
    const modelRoot=path.dirname(require.resolve('@tesseract.js-data/'+language+'/package.json'));
    ocrAssets[language]=await readBase64(path.join(modelRoot,'4.0.0_best_int',language+'.traineddata.gz'));
  }
  const localWorkerAssets = await assets({ wasm: /qcms_bg\.wasm$/, iccs: /\.icc$/ });
  const workerBuild = await esbuild.build({
    ...settings, entryPoints: [worker], format: 'iife', globalName: 'pdfWorkerExports',
    plugins: [{
      name: 'bundled-pdf-decoders',
      setup(b) {
        b.onLoad({ filter: /pdf\.worker\.mjs$/ }, async () => {
          let contents = await fs.readFile(worker, 'utf8');
          contents = replaceOnce(contents, /function fetchSync\(url\) \{[\s\S]*?\n\}/g,
            'function fetchSync(url) { const data = studioAssets[url.replace(/^studio:\\/\\//, "")]; if (!data) throw Error("Unbundled PDF resource: " + url); return Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer; }');
          contents = replaceOnce(contents, /const mod = await import\(\s*\/\*webpackIgnore: true\*\/\s*\/\*@vite-ignore\*\/\s*path\);\s*instance = mod\.default\(\);/g,
            'instance = studioOpenJpeg();');
          const intro = 'import studioOpenJpeg from "../../wasm/openjpeg_nowasm_fallback.js";\n' +
            'const studioAssets = ' + JSON.stringify(localWorkerAssets) + ';\n';
          return { contents: intro + contents, loader: 'js', resolveDir: path.dirname(worker) };
        });
      }
    }]
  });
  const uiBuild = await esbuild.build({
    ...settings, entryPoints: ['src/ui/app.ts'], format: 'iife', loader: { '.mjs': 'js' },
    external: ['fs','path'],
    define: {
      STUDIO_OCR_ASSETS:JSON.stringify(ocrAssets),
      STUDIO_PDF_ASSETS: JSON.stringify(await assets({
        cmaps: /\.bcmap$/, standard_fonts: /\.(pfb|ttf)$/, wasm: /^(openjpeg|jbig2)\.wasm$/
      }))
    },
    alias: { 'pdfjs-dist': path.join(pdfRoot, 'legacy/build/pdf.mjs') }
  });
  const scripts = 'globalThis.studioWorkerBundle = function() {\n' +
    workerBuild.outputFiles[0].text + '\nreturn pdfWorkerExports;\n};\n' + uiBuild.outputFiles[0].text;
  const html = (await fs.readFile('src/ui/index.html', 'utf8'))
    .replace('/*VERSION*/', require('./package.json').version)
    .replace('/*APP*/', () => scripts.replace(/<\/script/gi, '<\\/script'));
  const manifest = JSON.parse(await fs.readFile('manifest.json', 'utf8'));
  manifest.main = 'code.js';
  manifest.ui = 'ui.html';
  await fs.mkdir('dist/licenses', { recursive: true });
  await fs.writeFile('dist/ui.html', html);
  await fs.writeFile('dist/manifest.json', JSON.stringify(manifest, null, 2) + '\n');
  await fs.copyFile(path.join(pdfRoot, 'LICENSE'), 'dist/licenses/LICENSE_PDFJS');
  for (const folder of ['cmaps', 'standard_fonts', 'iccs', 'wasm']) {
    for (const name of await fs.readdir(path.join(pdfRoot, folder))) {
      if (name.startsWith('LICENSE')) await fs.copyFile(path.join(pdfRoot, folder, name), 'dist/licenses/' + folder + '_' + name);
    }
  }
  await fs.copyFile('node_modules/@noble/hashes/LICENSE', 'dist/licenses/LICENSE_NOBLE_HASHES');
  await fs.copyFile(path.join(coreRoot,'LICENSE'),'dist/licenses/LICENSE_TESSERACT_CORE');
  await fs.copyFile('docs/TESSERACT_DATA_NOTICE.txt','dist/licenses/TESSERACT_DATA_NOTICE.txt');
  await fs.cp('licenses/ocr-upstream', 'dist/licenses/ocr-upstream', { recursive: true });
}

build().catch(error => { console.error(error); process.exitCode = 1; });

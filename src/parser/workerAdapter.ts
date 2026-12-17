import { PDFWorker } from 'pdfjs-dist';

declare const STUDIO_PDF_ASSETS: Record<string, string>;
declare function studioWorkerBundle(): { WorkerMessageHandler: unknown };

function bundledBytes(path: string): Uint8Array<ArrayBuffer> {
  const encoded = STUDIO_PDF_ASSETS[path];
  if (!encoded) throw Error('Unbundled PDF resource: ' + path);
  return Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
}

export const offlineResources = {
  useWorkerFetch: false,
  useWasm: true,
  cMapUrl: 'studio://cmaps/',
  cMapPacked: true,
  standardFontDataUrl: 'studio://standard_fonts/',
  wasmUrl: 'studio://wasm/',
  iccUrl: 'studio://iccs/',
  CMapReaderFactory: class {
    async fetch({ name }: {name: string}) {
      return { cMapData: bundledBytes('cmaps/' + name + '.bcmap'), isCompressed: true };
    }
  },
  StandardFontDataFactory: class {
    async fetch({ filename }: {filename: string}) { return bundledBytes('standard_fonts/' + filename); }
  },
  WasmFactory: class {
    async fetch({ filename }: {filename: string}) { return bundledBytes('wasm/' + filename); }
  }
};

async function blobWorker(): Promise<Worker> {
  const code = '(' + studioWorkerBundle.toString() + ')(); self.postMessage({studioWorkerReady:true});';
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  let worker: Worker | undefined;
  try {
    worker = new Worker(url, { type: 'module', name: 'PDF to Figma Studio' });
    const port = worker;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => finish(Error('Blob worker initialization timed out')), 4000);
      const onMessage = (event: MessageEvent) => { if (event.data?.studioWorkerReady) finish(); };
      const onError = (event: ErrorEvent) => finish(Error(event.message || 'Blob worker blocked'));
      function finish(error?: Error) {
        clearTimeout(timer);
        port.removeEventListener('message', onMessage);
        port.removeEventListener('error', onError);
        if (error) reject(error);
        else resolve();
      }
      port.addEventListener('message', onMessage);
      port.addEventListener('error', onError);
    });
    return worker;
  } catch (error) {
    worker?.terminate();
    throw error;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function openWorker() {
  let port: Worker | undefined;
  let fallbackReason: string | undefined;
  let worker: PDFWorker;
  try {
    port = await blobWorker();
    worker = PDFWorker.create({ port });
  } catch (error) {
    port?.terminate();
    port = undefined;
    fallbackReason = String(error);
    const context = globalThis as typeof globalThis & { pdfjsWorker?: ReturnType<typeof studioWorkerBundle> };
    context.pdfjsWorker ??= studioWorkerBundle();
    worker = PDFWorker.create({});
  }
  return {
    worker, strategy: port ? 'blob' : 'fake', fallbackReason,
    close() { worker.destroy(); port?.terminate(); }
  };
}

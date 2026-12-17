import { PDFDataRangeTransport } from 'pdfjs-dist';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';

const chunkSize=1024*1024;
export const rangeThreshold=32*chunkSize;

export async function digestFile(file:File,signal?:AbortSignal){
  const hash=sha256.create();
  for(let offset=0;offset<file.size;offset+=chunkSize){
    signal?.throwIfAborted();
    hash.update(new Uint8Array(await file.slice(offset,offset+chunkSize).arrayBuffer()));
  }
  signal?.throwIfAborted();
  return bytesToHex(hash.digest());
}

export class LocalRanges extends PDFDataRangeTransport{
  private stopped=false;
  failure?:unknown;
  onFailure?:()=>void;

  constructor(private readonly file:File){super(file.size,null,true,file.name);}

  override requestDataRange(begin:number,end:number){
    if(this.stopped)return;
    void this.file.slice(begin,end).arrayBuffer().then(buffer=>{
      if(this.stopped)return;
      if(buffer.byteLength!==end-begin)throw Error('Incomplete PDF byte range');
      this.onDataRange(begin,new Uint8Array(buffer));
    }).catch(error=>{
      if(this.stopped)return;
      this.failure=error;this.onFailure?.();
    });
  }

  override abort(){this.stopped=true;}
}

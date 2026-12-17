type Command = Studio.Request extends infer R ? R extends Studio.Envelope ? Omit<R,'request'|'channel'> : never : never;
type Control = Pick<Extract<Studio.Request,{type:'cancel'}>,'type'|'job'>
  | Pick<Extract<Studio.Request,{type:'focus'}>,'type'|'id'>;
type Reply = Studio.Response['type'];
type Pending={job:string;types:Reply[];pageId?:string;resolve:(m:Studio.Response)=>void;reject:(error:Error)=>void;timer:number;};

export class Timeout extends Error {}

export class PluginClient {
  private request=0;
  private channel=Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('');
  private pending=new Map<number,Pending>();
  progress?:(m:Extract<Studio.Response,{type:'progress'}>)=>void;

  constructor(){
    window.onmessage=event=>{
      const m=event.data?.pluginMessage as Studio.Response|undefined;
      // Figma's relay need not expose its parent WindowProxy. Correlate replies by the per-UI channel instead.
      if(!m||m.channel!==this.channel)return;
      const p=this.pending.get(m.request);
      if(!p||m.job!==p.job)return;
      if(m.type==='progress'){
        if(p.pageId===m.pageId&&p.types.includes('done'))this.progress?.(m);
        return;
      }
      if(m.type!=='error'&&(!p.types.includes(m.type)||(p.pageId&&(!('pageId' in m)||m.pageId!==p.pageId))))return;
      clearTimeout(p.timer);
      this.pending.delete(m.request);
      if(m.type==='error')p.reject(Error(m.message));
      else p.resolve(m);
    };
  }

  send(message:Control){this.post({...message,channel:this.channel});}
  private post(message:Studio.Request){parent.postMessage({pluginMessage:message},'*');}

  private rpc(command:Command,timeout:number,types:Reply[]):Promise<Studio.Response>{
    return new Promise((resolve,reject)=>{
      const request=++this.request;
      const timer=window.setTimeout(()=>{
        this.pending.delete(request);
        reject(new Timeout('Figma 응답 대기 시간 초과'));
      },timeout);
      this.pending.set(request,{job:command.job,types,pageId:'pageId' in command?command.pageId:undefined,resolve,reject,timer});
      try{this.post({...command,request,channel:this.channel});}
      catch(error){
        clearTimeout(timer);this.pending.delete(request);reject(error);
      }
    });
  }

  async connect(){
    for(const timeout of [2000,5000]){
      try{
        const res=await this.rpc({type:'hello',job:'bridge',revision:2},timeout,['connected']);
        if(res.type==='connected'&&res.revision===2)return;
        throw Error('플러그인 UI와 Figma main의 연결 버전이 다릅니다.');
      }catch(error){if(!(error instanceof Timeout))throw error;}
    }
    throw new Timeout('Figma main 연결 응답이 없습니다. 설치한 플러그인 버전과 Figma 개발 콘솔을 확인하세요.');
  }

  async begin(message:Extract<Command,{type:'begin'}>){
    try{await this.rpc(message,15000,['ready']);}
    catch(error){
      if(error instanceof Timeout)throw new Timeout('Figma main은 연결됐지만 가져오기 시작 응답이 없습니다.');
      throw error;
    }
  }

  async page(message:Extract<Command,{type:'page'}>,onWait:()=>void,timeout=180000){
    try{
      const res=await this.rpc(message,timeout,['done']);
      if(res.type==='done'&&res.pageId===message.pageId)return res;
      throw Error('페이지 응답 오류');
    }catch(error){
      if(!(error instanceof Timeout))throw error;
      onWait();
      for(let i=0;i<12;i++){
        try{
          const res=await this.rpc({type:'pageStatus',job:message.job,pageId:message.pageId},5000,['done','running','unknown']);
          if(res.type==='done'&&res.pageId===message.pageId)return res;
          if(res.type==='unknown')break;
          await new Promise(resolve=>setTimeout(resolve,2000));
        }catch(probeError){
          if(!(probeError instanceof Timeout))throw probeError;
        }
      }
      throw new Timeout('이 페이지의 완료 상태를 확인하지 못했습니다. 재개 시 프레임과 누락 레이어를 먼저 확인합니다.');
    }
  }
}

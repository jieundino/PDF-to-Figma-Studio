import type { SourceDocument } from '../parser/document';

export class Previews {
  private entries=new Map<Element,{page:number;img:HTMLImageElement;note:HTMLElement}>();
  private queue=new Set<Element>();
  private loaded=new Set<Element>();
  private nearby=new Set<Element>();
  private observer:IntersectionObserver|undefined;
  private active:Promise<void>|undefined;
  private abort?:AbortController;
  private paused=false;

  constructor(root:HTMLElement,private readonly doc:SourceDocument){
    this.observer=new IntersectionObserver(entries=>{
      for(const item of entries){
        if(item.isIntersecting){
          this.nearby.add(item.target);
          if(!this.loaded.delete(item.target))this.queue.add(item.target);
          else this.loaded.add(item.target);
        }else{
          this.queue.delete(item.target);this.nearby.delete(item.target);
        }
      }
      this.trim();
      this.step();
    },{root,rootMargin:'60px'});
  }

  private trim(){
    for(const key of this.loaded){
      if(this.loaded.size<=24)break;
      if(this.nearby.has(key))continue;
      const entry=this.entries.get(key);
      if(entry){entry.img.removeAttribute('src');entry.img.hidden=true;}
      this.loaded.delete(key);
    }
  }

  add(card:HTMLElement,page:number,img:HTMLImageElement,note:HTMLElement){
    this.entries.set(card,{page,img,note});
    this.observer?.observe(card);
  }

  private step(){
    if(this.active||this.paused)return;
    const key=this.queue.values().next().value;
    if(!key)return;
    this.queue.delete(key);
    const entry=this.entries.get(key);
    if(!entry)return;
    const controller=new AbortController();
    this.abort=controller;
    this.active=this.doc.thumbnail(entry.page,controller.signal).then(data=>{
      if(data){
        entry.img.src='data:image/png;base64,'+data;entry.img.hidden=false;
        this.loaded.add(key);this.trim();
      }else{
        entry.note.textContent='미리보기 없음';
        this.observer?.unobserve(key);
      }
    }).catch(error=>{
      if(controller.signal.aborted){if(this.nearby.has(key))this.queue.add(key);return;}
      entry.note.textContent='미리보기 실패';
      entry.note.title=String(error);
      this.observer?.unobserve(key);
    }).finally(()=>{
      this.active=undefined;
      this.abort=undefined;
      this.step();
    });
  }

  async suspend(){this.paused=true;await this.active;}
  async close(){this.entries.clear();this.queue.clear();this.loaded.clear();this.nearby.clear();this.observer?.disconnect();this.abort?.abort();await this.suspend();}
  resume(){this.paused=false;this.step();}
}

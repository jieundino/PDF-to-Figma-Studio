namespace Studio {
 export interface OcrLayout {rawText?:string;tsvText:string;spacesRemoved:number;reviewSpacing:boolean;}
 export type LinkRange={start:number;end:number}&({url:string}|{page:number});
 export interface PageLinkResult {source:number;target:number;layerId:string;state:'verified'|'pending'|'ambiguous'|'protected'|'failed';reason?:string;}
 export type Kind='text'|'image'|'vector'|'reference';
 export type Status='PENDING'|'PARSING'|'IMPORTING'|'VALIDATING'|'COMPLETED'|'PARTIAL'|'FAILED'|'RETRYING'|'CANCELLED';
 export type Mode='editable'|'reference';
 export interface TextLayout {baseline:[number,number];ascent:number;descent:number;center?:number;boxWidth?:number;}
 export interface Element {id:string;kind:Kind;x:number;y:number;w:number;h:number;name?:string;text?:string;font?:string;style?:string;size?:number;color?:string;angle?:number;opacity?:number;data?:string;svg?:string;url?:string;linkRanges?:LinkRange[];shape?:'rectangle'|'ellipse';stroke?:string;strokeWidth?:number;fillOpacity?:number;strokeOpacity?:number;raster?:boolean;layout?:TextLayout;vectorOffset?:{x:number;y:number;w:number;h:number};confidence?:number;ocrLayout?:OcrLayout;hiddenText?:boolean;}
 export interface Plan {background?:string;outlineTextIds?:string[];number:number;title:string;w:number;h:number;hash:string;elements:Element[];reference:Element;warnings:string[];unsupported:string[];links?:unknown[];identityVersion?:string;referenceError?:string;ocrError?:string;}
 export interface DocumentPlan {schema:1;documentId:string;filename:string;bytes:number;pages:Plan[];engine:string;}
 export interface Options {mode:Mode|'both';gap:number;columns:number;retries:number;delay:number;fallback:string;scale:number;validateOnly:boolean;legacy:boolean;visual:boolean;recover?:boolean;staging?:boolean;koreanFont?:string;monoFont?:string;ocr?:boolean;upgrade?:boolean;}
 export interface Result {page:number;mode:string;status:Status;frameId?:string;expected:number;actual:number;missing:string[];warnings:string[];errors:string[];substitutions:string[];attempts:number;ms:number;visual?:string;pageLinks?:PageLinkResult[];actualByKind?:Partial<Record<Kind,number>>;}
 export const KEY='pdf-studio-v1';
 export function identity(doc:string,p:Plan,mode:string){return JSON.stringify(p.identityVersion?[1,doc,p.number,mode,p.identityVersion]:[1,doc,p.number,mode]);}
 export function checkPlan(p:Plan){if(!p||!Number.isInteger(p.number)||!(p.w>0&&p.h>0&&p.w<=100000&&p.h<=100000)||!Array.isArray(p.elements)||!p.reference||typeof p.hash!=='string')throw Error('Invalid page plan');const ids=new Set<string>();for(const e of [...p.elements,p.reference]){if(!e.id||ids.has(e.id)||!['text','image','vector','reference'].includes(e.kind)||![e.x,e.y,e.w,e.h].every(Number.isFinite)||e.w<0||e.h<0)throw Error('Invalid element: '+e.id);ids.add(e.id);}}
 export const pause=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
}

namespace Studio {
 export interface CatalogPage {number:number;title:string;w:number;h:number;rotation?:number;}
 export interface Envelope {request:number;job:string;channel:string;}
 export interface Hello extends Envelope {type:'hello';revision:2;}
 export interface Begin extends Envelope {
   type:'begin'; documentId:string; catalog:CatalogPage[]; modes:Mode[]; options:Options;
 }
 export interface PageRequest extends Envelope {type:'page'; plan:Plan; mode:Mode; pageId:string;}
 export interface PageStatus extends Envelope {type:'pageStatus'; pageId:string;}
 export type Request = Hello | Begin | PageRequest | PageStatus
   | {type:'cancel';job:string;channel:string} | {type:'focus';id:string;channel:string};
 export type Response = (Envelope & {type:'connected';revision:2})
   | (Envelope & {type:'ready'})
   | (Envelope & {type:'error';message:string})
   | (Envelope & {type:'progress';result:Result;pageId:string})
   | (Envelope & {type:'done';result:Result;png?:string;pageId:string})
   | (Envelope & {type:'running'|'unknown';pageId:string});
}

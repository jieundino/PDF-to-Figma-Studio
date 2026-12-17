#!/usr/bin/env python3
"""Offline PDF → Studio plan. Python 3.10+, PyMuPDF 1.26.7. No remote calls."""
import argparse, base64, hashlib, json, math, re, sys, zipfile
from pathlib import Path
from collections import Counter
import fitz

def b64(b): return base64.b64encode(b).decode('ascii')
def digest(b): return hashlib.sha256(b).hexdigest()
def canonical(obj): return json.dumps(obj,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()
def color(c):
    if isinstance(c,int): return f'#{c&0xffffff:06x}'
    if not c: return 'none'
    if len(c)==1: c=c*3
    if len(c)==4: c=tuple((1-c[i])*(1-c[3]) for i in range(3))
    return '#'+''.join(f'{max(0,min(255,round(x*255))):02x}' for x in c[:3])
def geometry(r): return dict(x=r.x0,y=r.y0,w=max(0,r.width),h=max(0,r.height))
def finish_page(number,title,w,h,elements,reference,warnings,unsupported,links):
    for i,e in enumerate(elements): e['id']=f'e{i+1:05d}'
    p=dict(number=number,title=title,w=w,h=h,elements=elements,reference=dict(id='reference',kind='reference',x=0,y=0,w=w,h=h,data=reference,name='PDF original — locked reference'),warnings=sorted(set(warnings)),unsupported=sorted(set(unsupported)),links=links)
    p['hash']=digest(canonical(p)); return p

def render(p,scale):
    # Limit raster dimensions to reduce memory / Figma image downscaling.
    s=min(scale,3800/max(p.rect.width,p.rect.height)); return b64(p.get_pixmap(matrix=fitz.Matrix(s,s),alpha=False).tobytes('png'))

def svg_path(d,m):
    def pt(p):
        p=fitz.Point(p)*m; return f'{p.x:.5f} {p.y:.5f}'
    parts=[]; last=None
    for a in d['items']:
        k=a[0]
        if k in ('l','c'):
            if last!=a[1]: parts.append('M '+pt(a[1]))
            parts.append(('L ' if k=='l' else 'C ')+' '.join(pt(x) for x in a[2:]));last=a[-1]
        elif k=='re':
            r=a[1];points=[r.tl,r.tr,r.br,r.bl] if a[2]>0 else [r.tl,r.bl,r.br,r.tr];parts.append('M '+' L '.join(pt(x) for x in points)+' Z');last=None
        elif k=='qu':
            q=a[1];parts.append('M '+' L '.join(pt(x) for x in [q.ul,q.ur,q.lr,q.ll])+' Z');last=None
        else: raise ValueError('unsupported path operator '+k)
    if d.get('closePath'):parts.append('Z')
    if not parts: raise ValueError('empty path')
    stroke=color(d.get('color'));fill=color(d.get('fill'));sw=d.get('width') or 0
    r=fitz.Rect(d['rect'])*m;pad=max(.1,sw*2 if stroke!='none' else .1);r=fitz.Rect(r.x0-pad,r.y0-pad,r.x1+pad,r.y1+pad)
    dash='';ds=d.get('dashes') or '';match=re.match(r'\[([^]]*)\]\s*([\d.\-]+)',ds)
    if match and match[1].strip(): dash=f' stroke-dasharray="{match[1]}" stroke-dashoffset="{match[2]}"'
    cap=['butt','round','square'][min(2,max(d.get('lineCap') or [0]))];join=['miter','round','bevel'][min(2,int(d.get('lineJoin') or 0))]
    svg=f'<svg xmlns="http://www.w3.org/2000/svg" width="{r.width}" height="{r.height}" viewBox="{r.x0} {r.y0} {r.width} {r.height}"><path d="{" ".join(parts)}" fill="{fill}" fill-opacity="{d.get("fill_opacity") or (0 if d.get("fill_opacity")==0 else 1)}" fill-rule="{"evenodd" if d.get("even_odd") else "nonzero"}" stroke="{stroke}" stroke-width="{sw}" stroke-opacity="{d.get("stroke_opacity") or (0 if d.get("stroke_opacity")==0 else 1)}" stroke-linecap="{cap}" stroke-linejoin="{join}"{dash}/></svg>'
    return dict(kind='vector',svg=svg,**geometry(r))

def parse_page(p,scale):
    m=p.rotation_matrix; warnings=[]; unsupported=[]; queue=[]; links=[]; rect=p.rect
    traces=p.get_texttrace(); drawings=p.get_drawings(); byseq={d['seqno']:d for d in drawings}; glyphs=set(); hidden=[]
    for t in traces:
        if t['type']==3:
            hidden.append(t)
            # Chromium/Skia Type3 PDFs sometimes emit a glyph path directly before an invisible glyph.
            # Only suppress it when its geometry matches and there is one recoverable character.
            d=byseq.get(t['seqno']-1)
            if d and 'T3' in t['font'] and len(t['chars'])==1:
                r=fitz.Rect(d['rect']);b=fitz.Rect(t['bbox']);b=fitz.Rect(b.x0-2,b.y0-2,b.x1+2,b.y1+2)
                if b.contains(r) and r.width<=t['size']*1.6 and r.height<=t['size']*1.6:glyphs.add(d['seqno'])
    if glyphs:warnings.append('Type3 outline/text association is heuristic; compare original reference')
    # Track text and images against display-list order.
    bboxlog=p.get_bboxlog(); image_seq=[i for i,(k,_) in enumerate(bboxlog) if k=='fill-image']; used_images=set()
    for d in drawings:
        if d['seqno'] in glyphs:continue
        try:queue.append((d['seqno'],svg_path(d,m)))
        except Exception as e:unsupported.append('Path '+str(d['seqno'])+': '+str(e))
    for typ,b in bboxlog:
        if typ=='fill-shade':unsupported.append('Shading/gradient not represented')
    for d in p.get_drawings(extended=True):
        if d['type']=='group' and (d.get('opacity',1)!=1 or d.get('blendmode','Normal')!='Normal'):unsupported.append('Transparency group/blend mode not reproduced')
        if d['type']=='clip':
            s=d.get('scissor');r=fitz.Rect(s) if s else None
            # Ignore ordinary page-sized clipping. Local clipping is conservatively flagged.
            if r and (r.width < p.cropbox.width-2 or r.height < p.cropbox.height-2):unsupported.append('Local clip/mask not reproduced exactly')
    rawlinks=p.get_links()
    for l in rawlinks:
        links.append({'box':list(fitz.Rect(l['from'])), 'url':l.get('uri'), 'page':l.get('page',-1)+1 if 'page' in l else None,'kind':l['kind']})
    linked=set()
    for b in p.get_text('dict',flags=fitz.TEXTFLAGS_DICT)['blocks']:
        if b['type']==1:
            try:
                pix=fitz.Pixmap(b['image']);mask=b.get('mask');
                if mask:pix=fitz.Pixmap(pix,fitz.Pixmap(mask))
                if pix.colorspace and pix.colorspace.n>3:pix=fitz.Pixmap(fitz.csRGB,pix)
                orig=fitz.Rect(b['bbox']);r=orig*m
                seq=min((i for i in image_seq if i not in used_images),key=lambda i:sum(abs(x-y) for x,y in zip(bboxlog[i][1],orig)),default=10**8);used_images.add(seq)
                a,bb,c,d,_,_=b['transform'];angle=math.degrees(math.atan2(bb,a))+p.rotation
                if abs(angle%360)>0.01 or abs(c)>0.01 or d<0:unsupported.append('Rotated/sheared image approximation: '+str(seq))
                queue.append((seq,dict(kind='image',data=b64(pix.tobytes('png')),**geometry(r))))
            except Exception as e:unsupported.append('Image decode: '+str(e))
            continue
        if b['type']!=0:continue
        for line in b['lines']:
            spans=line['spans']; groups=[]
            for s in spans:
                if not s['text']:continue
                invisible=s.get('alpha',255)==0
                sr=fitz.Rect(s['bbox']);
                near=[t for t in hidden if t['seqno']-1 in glyphs and sr.intersects(fitz.Rect(t['bbox']))] if invisible else []
                if invisible and not near:continue # invisible OCR or non-painting text is not editable by default
                col=color(s['color']);seq_candidates=[t['seqno'] for t in traces if sr.intersects(fitz.Rect(t['bbox'])) and (t['type']!=3 or t in near)]
                if near:col=color(byseq[near[0]['seqno']-1].get('fill'))
                style=('Bold' if s['flags']&16 else 'Regular')+(' Italic' if s['flags']&2 else '')
                if 'T3' in s['font'] and near:style='Regular';warnings.append('Type3 original font family/weight unavailable')
                f=s['font'];key=(f,style,round(s['size'],2),col)
                if groups and (s['text'].isspace() or groups[-1][0]==key):
                    g=groups[-1];g[1]+=s['text'];g[2]|=sr;g[3].extend(seq_candidates)
                else:groups.append([key,s['text'],sr,seq_candidates,s])
            for (font,style,size,col),text,r,seqs,s in groups:
                if not text.strip():continue
                angle=-math.degrees(math.atan2(line['dir'][1],line['dir'][0]))-p.rotation
                if abs(angle)>0.01:unsupported.append('Rotated/vertical text anchor approximation')
                rr=r*m; e=dict(kind='text',text=text,font=font,style=style,size=size,color=col,angle=angle,**geometry(rr));
                if s.get('alpha',255)>0:e['opacity']=s.get('alpha',255)/255
                for i,l in enumerate(rawlinks):
                    inter=r&fitz.Rect(l['from']);
                    if inter.width*inter.height>=.5*r.width*r.height and l.get('uri') and re.match(r'https?://',l['uri']):e['url']=l['uri'];linked.add(i);break
                queue.append((min(seqs,default=10**8),e))
    for i,l in enumerate(links):
        if i not in linked:unsupported.append('Unrestored link annotation '+str(i+1))
    if len(used_images)<len(image_seq):unsupported.append('Some image display commands did not yield image blocks')
    if hidden and not glyphs:warnings.append('Invisible text ignored; OCR not enabled')
    if p.first_annot:unsupported.append('Non-link annotations may not be editable')
    elements=[e for _,e in sorted(queue,key=lambda q:q[0])];
    if not elements and bboxlog:unsupported.append('Visible content may not have been represented; use REF')
    return finish_page(p.number+1,f'Page {p.number+1}',rect.width,rect.height,elements,render(p,scale),warnings,unsupported,links)

def legacy_page(p,actual,scale):
    # An explicitly selected migration adapter for v1 data; NOT the generic parser.
    queue=[];warnings=['Legacy reconstruction: original font names inferred; layer order and text metrics approximate'];unsupported=[]
    for v in p['shapes']:queue.append((v.get('seq',0),dict(kind='vector',x=v['x'],y=v['y'],w=v['w'],h=v['h'],svg=v['svg'])))
    for im in p['images']:queue.append((10**7,dict(kind='image',**{k:im[k] for k in ('x','y','w','h','data','name')})))
    for l in p['lines']:
        ranges=[]
        for k in l['links']:
            target=p['links'][k['id']]
            if target.get('url'):ranges.append(dict(start=k['start'],end=k['end'],url=target['url']))
            else:unsupported.append('Internal page link not restored')
        if l.get('runs'):warnings.append('Mixed text run colors not reproduced by legacy adapter')
        font={'sans':'Pretendard','nanum':'NanumBarunGothic','mono':'DejaVu Sans Mono'}.get(l['family'],l['family']);
        queue.append((10**8,dict(kind='text',text=l['text'],x=l['x'],y=l['baseline']-l['size']*.92,w=l['w'],h=l['size']*1.18,size=l['size'],font=font,style='Bold' if l['bold'] else 'Regular',color=l['color'],linkRanges=ranges)))
    return finish_page(p['number'],p['title'],p['w'],p['h'],[e for _,e in sorted(queue,key=lambda q:q[0])],render(actual,scale),warnings,unsupported,p['links'])

def convert(path,out,scale=1.5,password=None,legacy=None):
    raw=path.read_bytes();doc=fitz.open(stream=raw,filetype='pdf');
    try:
        if doc.needs_pass and not (password and doc.authenticate(password)):raise ValueError('PDF password required or invalid')
        if legacy:
            with zipfile.ZipFile(legacy) as z:old=json.loads(z.read('portfolio_data.json'))
            if len(old['pages'])!=len(doc):raise ValueError('Legacy page count mismatch')
            for oldp,p in zip(old['pages'],doc):
                if oldp['number']!=p.number+1 or abs(oldp['w']-p.rect.width)>1 or abs(oldp['h']-p.rect.height)>1:raise ValueError('Legacy dimensions mismatch; choose matching source')
                # text evidence is a guard, not cryptographic verification of legacy provenance
                normal=lambda s:re.sub(r'\s+','',s)
                actual=normal(p.get_text());sample=normal(oldp['lines'][0]['text']) if oldp['lines'] else ''
                if sample and sample not in actual:raise ValueError('Legacy text mismatch page '+str(p.number+1))
        pages=[]
        for i,p in enumerate(doc):
            try:plan=legacy_page(old['pages'][i],p,scale) if legacy else parse_page(p,scale)
            except Exception as exc:
                plan=finish_page(i+1,f'Page {i+1}',p.rect.width,p.rect.height,[],render(p,scale),[],['Page parse failed: '+str(exc)],[])
            pages.append(plan);print(f'p.{i+1}: {dict(Counter(e["kind"] for e in plan["elements"]))} · {len(plan["unsupported"])} unsupported',file=sys.stderr)
        result=dict(schema=1,documentId=digest(raw),filename=path.name,bytes=len(raw),engine='legacy-v1-adapter' if legacy else 'PyMuPDF '+fitz.VersionBind,pages=pages)
        out.write_bytes(canonical(result));return result
    finally:doc.close()

def main():
    ap=argparse.ArgumentParser();ap.add_argument('pdf',type=Path);ap.add_argument('-o','--output',type=Path,required=True);ap.add_argument('--reference-scale',type=float,default=1.5);ap.add_argument('--password-prompt',action='store_true');ap.add_argument('--legacy-zip',type=Path,help='Explicit migration only: user confirms matching original PDF');a=ap.parse_args()
    if not .2<=a.reference_scale<=4:ap.error('reference scale must be 0.2–4')
    import getpass
    try:convert(a.pdf,a.output,a.reference_scale,getpass.getpass('PDF password: ') if a.password_prompt else None,a.legacy_zip)
    except Exception as e:print('ERROR: '+str(e),file=sys.stderr);return 1
    return 0
if __name__=='__main__':sys.exit(main())

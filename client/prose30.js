// Recover paragraph breaks from physical baselines. Keep stored row IDs, PDF
// glyphs and user edits intact; uncertain spans retain the extractor's text.
const prose30=(()=>{
 let changed,labels,headings,byline,affiliations,unwrapped
 const flat=scholar.flat
 const end=/[.!?。！？][”"'’）)\]]*$/
 const hard=/^(?:(?:abstract|introduction|summary|references|bibliography|literature cited|methods|results|discussion|keywords?|conclusions?|acknowledg(?:e)?ments?)\s*(?:$|[:：])|table\s+\d|(?:extended data )?fig(?:ure)?\.?\s*\d+\s*[|.:])/i
 function baselines(pg){
   const out=[]
   for(const src of pg.lines){
     const prev=out.at(-1)
     // PDF.js marks an end of line even inside a line after a superscript.
     if(prev&&Math.abs(prev.y-src.y)<1.3&&src.x>=prev.x&&src.x-prev.edge<Math.max(5,src.h*.85)){
       prev.raw+=(src.x-prev.edge>1.2&&!/^[,.;:)]/.test(src.raw)?' ':'')+src.raw
       prev.end=src.end;prev.edge=Math.max(prev.edge,src.edge)
     }else out.push({...src})
   }
   const cols=[]
   for(const l of out){
     if(l.h<7||l.h>14||l.raw.length<32||l.edge-l.x<pg.width*.24||l.bold||l.raw.split(/\s+/).length<5)continue
     let col=cols.find(c=>Math.abs(c.x-l.x)<2&&Math.abs(c.h-l.h)<.26)
     if(!col){col={x:l.x,h:l.h,right:0,count:0};cols.push(col)}
     col.count++;col.right=Math.max(l.edge,col.right)
   }
   for(const l of out){
     const c=cols.filter(c=>c.count>=4&&Math.abs(c.h-l.h)<.28&&l.x>=c.x-2&&l.x-c.x<2.2*l.h)
       .sort((a,b)=>b.count-a.count)[0]
     // An inline heading starts in bold, then returns to the body font
     // on the same baseline. It is the first line of its paragraph.
     if(c&&(!l.bold||l.raw.length>39&&l.edge>c.right-l.h*2&&/[.:]\s+\p{Lu}/u.test(l.raw))){
       l.col=c;l.indent=l.bold||l.x>c.x+l.h*.53
     }
   }
   return out
 }
 function runs(lines){
   const groups=[]
   for(const l of lines){
     const g=groups.at(-1),prev=g?.at(-1)
     // A year wrapped after an author name (often "et al.") is part
     // of a parenthetical citation, not a numbered list or a new paragraph.
     const citation=/^(?:18|19|20)\d{2}[a-z]?[),;]/.test(l.raw)&&
       prev&&/(?:\([^()]*|\bet al\.)$/i.test(prev.raw)
     if(l.col&&prev?.col===l.col&&!l.indent&&prev.end===l.start&&
        prev.y-l.y>l.h*.73&&prev.y-l.y<=l.h*1.68&&
        (citation||!(end.test(prev.raw)&&prev.col.right-prev.edge>2.6*l.h)&&
        !/^(?:[•▪●]|\d+[.)]\s)/.test(l.raw))&&!hard.test(l.raw)){
       g.push(l)
     }else groups.push([l])
   }
   return groups
 }
 const join=s=>s.replace(/\s+/g,' ').replace(/\s+([,.;:!?。、，；：)）])/g,'$1').replace(/([(\[（])\s+/g,'$1').replace(/([a-z][-‐])\s+(?=[a-z])/g,'$1').trim()
 function page(pg,items,p,isChapter,words){
   const lines=baselines(pg),groups=runs(lines)
   const map=[]
   for(const {i,r} of items){
     let at=scholar.offset(r)
     if(at==null)continue
     for(const part of readable.uncut(r).split(/\n+/)){
       const text=part.trim()
       if(!text)continue
       const pos=pg.z.indexOf(flat(text),at)
       if(pos<0||pos+flat(text).length>scholar.offset(r)+flat(r.e).length)continue
       map.push({i,text,start:pos,end:pos+flat(text).length})
       at=pos+flat(text).length
     }
   }
   if(!map.length)return
   const first=map[0].start,last=map.at(-1).end
   const valid=g=>g[0].col&&g.length>=2&&g.at(-1).end-g[0].start>=75
   // Untitled lead abstracts commonly sit beside publication dates in a
   // wide column above the two narrower body columns. Require both cues.
   const lead=p===1&&groups.find(g=>{
     const a=g[0],b=g.at(-1)
     return valid(g)&&g.length>=5&&a.col.right-a.col.x>pg.width*.51&&a.x>pg.width*.19&&
       !hard.test(a.raw)&&end.test(b.raw)&&a.start<1000&&a.start>0&&
       lines.some(l=>l.start<a.start&&l.h>a.h*1.5)&&
       lines.some(l=>l.start===b.end&&l.y<b.y-1.6*a.h&&l.col&&l.x<a.x-50&&l.h<a.h*.98)
   })
   const edits=[]
   let introAt,authorText,affiliationText
   if(lead){
     const a=lead[0],b=lead.at(-1)
     const authors=lines.filter(l=>l.start<a.start&&l.h<a.h&&l.x>=a.x-5&&l.y>a.y&&l.y<a.y+100)
     if(authors.length&&authors.length<=8&&authors.some(l=>l.bold||/✉/.test(l.raw))){
       authorText=authors.map(l=>l.raw).join(' ').replace(/\s+([,;])/g,'$1')
       edits.push({start:0,end:a.start,meta:true})
     }
     introAt=b.end
     const meta=lines.find(l=>l.start>introAt&&l.x<a.x-30&&l.y>a.y-80&&/^https?:\/\/doi\.org\//i.test(l.raw))
     if(meta&&authorText){
       const tail=lines.filter(l=>l.start>=meta.start&&l.y<120&&l.h<=7.5)
       if(tail.some(l=>/@|institute|university|department/i.test(l.raw))&&
         !lines.some(l=>l.start>=meta.start&&l.col&&l.raw.length>55)){
         affiliationText=join(tail.map(l=>l.raw).join(' '))
         edits.push({start:meta.start,end:pg.z.length,meta:true})
       }
     }
   }
   for(const [idx,g] of groups.entries()){
     const a=g[0],b=g.at(-1),next=groups[idx+1]?.[0]
     if(b.end<=first||a.start>=last)continue
     // Only standalone typographic headings qualify. Body substrings do not.
     const head=g.length===1&&a.raw.length>=3&&a.raw.length<145&&
       (isChapter(a.raw)&&(a.bold||a.h>=pg.body)||
       a.bold&&next?.col&&a.h>=next.h*1.02&&Math.abs(a.x-next.col.x)<4&&a.y>next.y&&
       !/^[,.;:)]|[.!?。]$/.test(a.raw)&&!hard.test(a.raw))
     if(!head&&!valid(g))continue
     if(/^(?:table\s+\d|(?:extended data )?fig(?:ure)?\.?\s*\d+\s*[|.:]|\[\d+\]|\d+\.\s)/i.test(a.raw))continue
     if(edits.some(e=>a.start<e.end&&b.end>e.start))continue
     if(b.end-a.start>3800)continue
     // Remove a physical wrap when printed elsewhere without the hyphen
     // or split before a bound suffix. Preserve explicit hyphenated terms.
     const wraps=new Set()
     for(let j=1;j<g.length;j++){
       const left=g[j-1].raw.match(/([a-z]{2,})-$/)?.[1],right=g[j].raw.match(/^([a-z]{2,})\b/)?.[1]
       if(left&&right&&(words.has(left+right)||left.length>=3&&
          /^(?:ance|ances|ence|ences|blies|tion|tions|tional|cally|ically|isms|ogy|ing|ably|ibility)$/.test(right)))
         wraps.add(g[j-1].end-a.start-1)
     }
     edits.push({start:a.start,end:b.end,head,wraps,lead:g===lead,intro:a.start===introAt})
   }
   if(!edits.length)return
   // Span matching uses whitespace-free glyph offsets. Never bridge a gap
   // created by an excluded figure, reference, table or missing source row.
   const accepted=[]
   for(const e of edits.sort((a,b)=>a.start-b.start)){
     const hits=map.filter(m=>m.end>e.start&&m.start<e.end)
     if(!hits.length)continue
     if(!e.meta&&(hits[0].start>e.start||hits.at(-1).end<e.end||
       hits.some((m,k)=>k&&m.start!==hits[k-1].end)||
       hits.some(m=>plates29.caption(m.i))))continue
     accepted.push(e)
   }
   if(!accepted.length||lead&&!accepted.some(e=>e.lead))return
   const out=new Map(),owner=new Map()
   for(const m of map){
     const boundaries=[m.start,m.end]
     for(const e of accepted)for(const n of [e.start,e.end])if(n>m.start&&n<m.end)boundaries.push(n)
     const split=[...new Set(boundaries)].sort((a,b)=>a-b)
     const indices=[...m.text.matchAll(/\S/g)].map(x=>x.index)
     for(let k=1;k<split.length;k++){
       const left=split[k-1],right=split[k]
       const text=m.text.slice(indices[left-m.start],indices[right-m.start]??m.text.length).trim()
       const edit=accepted.find(e=>e.start<=left&&e.end>=right)
       if(edit?.meta)continue
       if(edit&&owner.has(edit)){
         const u=owner.get(edit);u.text+=' '+text;u.last=m.i
       }else{
         const u={text,i:m.i,last:m.i,edit}
         if(edit)owner.set(edit,u)
         out.set(left,u)
       }
     }
   }
   const result=new Map(items.map(({i})=>[i,[]]))
   const arr=[...out.values()]
   for(const [k,u] of arr.entries()){
     if(u.edit){
       u.text=join(u.text)
       if(u.edit.wraps.size){
         let n=0
         u.text=u.text.replace(/\S/g,(ch,i,s)=>{
           if(!u.edit.wraps.has(n++)||ch!=='-')return ch
           const left=s.slice(0,i).match(/[a-z]+$/)?.[0],right=s.slice(i+1).match(/^[a-z]+/)?.[0]
           if(!left||!right)return ch
           unwrapped.add(left+'-'+right)
           return ''
         })
       }
     }
     // Prefer the row the paragraph started in. Only advance if it
     // already holds earlier text. Keep a leading heading with its body.
     if(u.last>u.i){
       const prev=arr[k-1]
       if(prev?.edit?.head&&prev.i===u.i){
         if(arr[k-2]?.i===u.i)prev.i=++u.i
       }else if(prev?.i===u.i||u.edit?.intro)u.i++
     }
   }
   const textOf=a=>a.map(u=>u.text).join('\n\n')
   if(arr.some((u,k)=>k&&arr[k-1].i>u.i))return
   for(const u of arr)result.get(u.i).push(u)
   if([...result.values()].some(a=>textOf(a).length>4200))return
   for(const {i,r} of items){
     if(flat(readable.uncut(r))!==flat(map.filter(m=>m.i===i).map(m=>m.text).join('')))return
   }
   if(authorText){byline=authorText;affiliations=affiliationText||''}
   for(const [i,units] of result){
     const r=rows[i],str=textOf(units)
     if(str!==readable.uncut(r))changed.set(r,str)
     for(const u of units){
       if(u.edit?.head)headings.add(u.text)
       if(u.edit?.lead)labels.set(r,['Abstract','要旨'])
       if(u.edit?.intro)labels.set(r,['Introduction','序論'])
     }
   }
 }
 function scan(isChapter){
   changed=new WeakMap();labels=new WeakMap();headings=new Set();unwrapped=new Set();byline=affiliations=''
   if(!custom)return
   const pages=new Map()
   for(const [i,r] of rows.entries()){
     if(!pages.has(r.p))pages.set(r.p,[])
     pages.get(r.p).push({i,r})
   }
   const words=new Set()
   for(const p of pages.keys())for(const l of scholar.get(p)?.lines||[]){
     for(const m of l.raw.matchAll(/\b[a-z]{5,}\b/g))words.add(m[0])
   }
   for(const [p,items] of pages){
     // Bibliographic entries use hanging indents, not paragraph indents.
     if(items.some(({r})=>biblio.starts(readable.uncut(r))))break
     const pg=scholar.get(p)
     if(pg)page(pg,items,p,isChapter,words)
   }
 }
 const metadata=()=>(byline?'<div class="authors">'+esc(byline)+'</div>'+(affiliations?'<details class="tiny"><summary>著者の所属・連絡先</summary>'+esc(affiliations)+'</details>':''):'')+plates29.metadata()
 function same(a,b){
   if(flat(a)===flat(b))return true
   const restored=a.replace(/[a-z]+-\s*[a-z]+/g,s=>unwrapped.has(flat(s))?flat(s).replace('-',''):s)
   return flat(restored)===flat(b)
 }
 return {scan,metadata,same,source:r=>changed.get(r)??readable.uncut(r),changed:r=>changed.has(r),label:r=>labels.get(r),heading:s=>headings.has(s)}
})()

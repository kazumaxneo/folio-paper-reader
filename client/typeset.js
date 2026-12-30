// Heading detection uses the original wording and PDF font sizes. No model calls.
const typeset=(()=>{
 const heads=[
 ['要旨','abstract|summary|要旨|抄録|概要|要約'],['序論','introduction|序論|緒言|はじめに|導入'],
 ['背景','background|背景'],['研究の要点','key points|highlights|研究の要点|主なポイント|キーポイント'],
 ['材料と方法','materials? (?:and|&) methods?|materials? and methodology|材料(?:と|および|及び|・)方法|実験材料と方法|材料と手法'],
 ['方法','methods?|methodology|experimental procedures|experimental methods|方法|実験方法|研究方法|手法'],
 ['結果と考察','results? (?:and|&) discussion|結果(?:と|および|及び|・)考察|結果と議論'],
 ['結果','results?|findings|結果|研究結果'],['考察','discussion|考察|議論|ディスカッション'],
 ['結論','conclusions?|concluding remarks|結論|まとめ'],
 ['データの利用','data availability(?: statement)?|availability of data and materials|データの利用(?:可能性)?|データの入手方法'],
 ['謝辞','acknowledg(?:e)?ments?|謝辞'],['研究資金','funding|資金提供|研究資金'],['著者の貢献','author contributions?|著者の貢献'],
 ['申告事項','declarations|申告事項|申告'],['補足情報','supplementary (?:information|materials?)|補足情報|補足資料'],
 ['利益相反','conflicts? of interest|competing interests?|利益相反'],
 ['免責事項','disclaimer|publisher[’\x27]s note|免責事項'],['巻末の図説明','figure legends?|figure captions?|図説明'],['その他の情報','additional information|code availability|ethics declarations']
 ].map(([ja,pattern])=>({ja,re:new RegExp('^((?:\\d{1,2}(?:\\.\\d+)*[.)]?\\s*)?(?:'+pattern+'))(?:\\s*[:：]\\s*|\\s+|$)','i')}))
 const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[\s‐‑–—-]/g,'')
 let subheads=[],title='',blocks=new Map(),toc=[]
 async function inspect(signal){
   scholar.reset();tables.reset();plates29.reset()
   subheads=[];title='';blocks=new Map();toc=[]
   if(!custom)return
   try{
     const doc=await originals.open()
     const candidates=[]
     for(let p=1;p<=Math.min(doc.numPages,120);p++){
       signal?.throwIfAborted()
       const pg=await doc.getPage(p),items=(await pg.getTextContent()).items
       try{const ops=await pg.getOperatorList();scholar.collect(p,pg,items);tables.inspect(p,pg,items);plates29.inspect(p,pg,items,ops)}catch{}
       const totals=new Map()
       for(const i of items){
         const h=Math.round(i.height*2)/2
         if(h>=6&&h<=14)totals.set(h,(totals.get(h)||0)+i.str.trim().length)
       }
       const body=[...totals].sort((a,b)=>b[1]-a[1])[0]?.[0]||10
       let words='',big=''
       for(const i of items){
         const h=i.height
         if(!i.str.trim())continue
         if(p===1&&h>body*1.32&&h>=13&&!/^(?:Open Access|Letter|Review|Article)$/i.test(i.str.trim())&&/[a-zA-Z\u3041-\u9faf]/.test(i.str))big+=i.str.trim()+' '
         if(h>body*1.055&&h<=body*1.45&&h>8.9)words+=i.str
         else if(words){candidates.push(words);words=''}
       }
       if(words)candidates.push(words)
       if(big.trim().length>=20&&big.length<410)title=big.trim().replace(/\s+/g,' ')
     }
     subheads=candidates.map(norm).filter(s=>s.length>=4&&s.length<=560)
   }catch{}
   scholar.finish();plates29.finish()
   title=title.replace(/^(?:Research Article|Article)\s+(?=[A-Z])/,'')
   if(!title||(!/^(?:[a-z\d_.-]+|論文)$/i.test(custom.title)&&custom.title.length>25))title=custom.title
 }
 function clean(r,s){
   if(!custom||!s)return s
   const out=[]
   for(const part of s.split(/\n+/)){
     let line=part.trim()
     if(readable.tidy()&&/^Content courtesy of Springer Nature, terms of use apply\. Rights reserved\.?$/i.test(line))continue
     if(!line)continue
     if(new RegExp("^(?:"+r.p+"\\s*\\|.{1,93}|.{1,93}\\|\\s*"+r.p+")$").test(line))continue
     if(/^(?:key\s*words?|index terms|キーワード|索引語)(?:\s|[:：]|$)/i.test(line)){
       const keep=line.match(/\s+((?:Introduction|Background|Materials and methods|序論|はじめに)\s+.+)$/i)
       line=keep?keep[1]:''
     }
     if(/^(?:downloaded from |view online\b|click here\b|check for updates\b|advertisement$|open in (?:a )?new tab|back to top$|download (?:pdf|figure)\b|https?:\/\/(?:www\.)?(?:springer\.com|link\.springer\.com|nature\.com|researchgate\.net)\/\S+\s*$)/i.test(line))line=''
     if(/^.{1,78}\(\d{4}\)\s*\d+:\s*\d+\s*Page\s*\d+\s*of\s*\d+(\s+\d+)?$/i.test(line))line=''
     if(r.p===1&&(/^(?:original (?:paper|article)|research(?: article)?|brief communication|nature (?:microbiology|biotechnology|communications|ecology & evolution)|article https?:\/\/doi\.org\/\S+|communicated by .+|received[: ].+|https?:\/\/doi\.org\/\S+.*|.{2,65}\(\d{4}\)\s*\d+:\d+\s+https?:\/\/doi\.org\/\S+|advance access publication:.*)$/i.test(line)||norm(line)===norm(title)))line=''
     if(line)out.push(line)
   }
   return out.join('\n\n')
 }
 function scan(){
   blocks=new Map();toc=[]
   if(!custom)return
   prose30.scan(line=>heads.some(h=>h.re.exec(line)?.[0]===line))
   let seenAbstract=false
   const abstractRow=rows.findIndex(r=>r.p<=2&&/(^|\n)\s*(?:abstract|要旨|抄録)(?:\s|[:：]|$)/i.test(r.e))
   for(const [i,r] of rows.entries()){
     const original=prose30.source(r)
       let source=clean(r,original)
       if(plates29.caption(i))source=source.replace(/^F\s*I\s*G\s+\.\s*(?=\d)/i,'FIG. ')
     if(i<abstractRow&&r.p===1&&!/\b(?:introduction|background|results|discussion)\b/i.test(source)&&(/(?:\S+@\S+|department|corresponding author|university|institute|affiliation|open access article|©)/i.test(original)||!source.trim()))source=''
     const pieces=[]
     for(let line of source.split(/\n+/).filter(Boolean)){
       if(seenAbstract&&r.p===1&&line.length<55&&/^[A-Z][a-z-]+ [A-Z][a-z-]+\d{1,2}\*?$/.test(line))continue
       const match=heads.find(x=>x.re.test(line))
       if(match){
         const m=line.match(match.re),rest=line.slice(m[0].length).trim()
         const inline=['要旨','背景','謝辞','著者の貢献','研究資金','補足情報','データの利用','利益相反'].includes(match.ja)
         const printed=scholar.locate(r,line)
         if(!rest||printed?.bold&&norm(printed.raw)===norm(m[1])||inline&&/^[A-Z\d\u3040-\u9fff]/.test(rest)||['材料と方法','結果と考察','結果','考察','序論'].includes(match.ja)&&/^[A-Z]/.test(rest)&&norm(rest).length>=5&&subheads.some(t=>t.includes(norm(rest)))){
           if(match.ja==='要旨')seenAbstract=true
           const key='part-'+i+'-'+pieces.length
           pieces.push({major:true,label:match.ja,raw:m[1],key})
           if(!rest)continue
           line=rest
         }
       }
       const needle=norm(line)
       const minor=prose30.heading(line)||!/^[,.;:!?、。，；：)）]/.test(line)&&line.length<154&&!/[.!。;；]$/.test(line)&&!/^Fig|^Table|^References/i.test(line)&&
        (needle.length>=5&&subheads.some(t=>t===needle)||/^\d{1,2}\.\d+(?:\.\d+)*\s+[^\d]/.test(line))
       pieces.push({raw:line,minor,key:'part-'+i+'-'+pieces.length})
     }
     blocks.set(r,{pieces,source:pieces.map(x=>x.raw).join('\n\n')})
   }
 }
 const source=r=>blocks.get(r)?.source??readable.uncut(r)
 // Some publishers print a wider lead in a larger font without a heading.
 // Only label existing rows when we can locate both edges of that column.
 function implicitLead(){
   const pg=scholar.get(1)
   if(!pg||rows.some(r=>r.p<=2&&(prose30.label(r)?.[1]==='要旨'||blocks.get(r)?.pieces.some(x=>x.label==='要旨'))))return
   const spans=rows.flatMap((r,i)=>{
     if(r.p!==1)return []
     const s=readable.text(r)
     const line=scholar.locate(r,s)
     return line&&s.length>150?[{i,line,s}]:[]
   })
   for(const [k,{i,line:a,s}] of spans.entries()){
     if(a.x<pg.width*.19||a.start>1400||s.length<250||a.raw.length<35)continue
     const b=spans.slice(k+1).find(item=>item.line.h<a.h*.98&&item.line.x<a.x-45)
     if(!b||b.i-i>5||b.line.y>=a.y||b.line.start<=a.start)continue
     const lines=pg.lines.filter(l=>l.start>=a.start&&l.start<b.line.start)
     if(lines.length<5||!pg.lines.some(l=>l.start<a.start&&l.h>a.h*1.5)||
        lines.filter(l=>Math.abs(l.x-a.x)<3&&l.edge-l.x>pg.width*.46&&Math.abs(l.h-a.h)<.4).length<4||
        !/[.!?。]$/.test(lines.at(-1).raw)||lines.at(-1).y-b.line.y<a.h*1.4)continue
     return {begin:i,next:b.i}
   }
 }
 function index(){
   flow28.scan(blocks)
   const implicit=custom&&implicitLead()
   let inAbstract=false,structured=false,abstractContent=false
   toc=[]
   for(const [i,r] of rows.entries()){
     if(!custom)break
     const s=readable.text(r)
     const b=blocks.get(r)
     if(!b)continue
     // Keep text on either side of a bibliography, even at an intra-block boundary.
     const available=b.pieces.slice()
     b.lines=s.split(/\n+/).filter(Boolean).map(raw=>{
       const k=available.findIndex(x=>x.raw===raw)
       return k<0?{raw}:available.splice(k,1)[0]
     })
     const lead=prose30.label(r)||(implicit?.begin===i?['Abstract','要旨']:implicit?.next===i?['Introduction','序論']:null)
     if(lead&&s&&b.lines[0]?.label!==lead[1])b.lead={raw:lead[0],label:lead[1],key:'lead-'+i,major:true}
     for(const line of [b.lead,...b.lines].filter(Boolean)){
       if(r.p>2)inAbstract=false
       if(line.major){
         if(line.label==='要旨'){inAbstract=true;structured=abstractContent=false}
         else if(inAbstract&&line.label==='背景'&&!abstractContent){structured=true;line.abstractPart=true}
         else if(inAbstract&&structured&&['方法','材料と方法','結果','結論','考察'].includes(line.label))line.abstractPart=true
         else inAbstract=false
       }else if(inAbstract)abstractContent=true
     }
     if(b.lead)toc.push({...b.lead,i,p:r.p})
     for(const x of b.lines)if(x.major&&!x.abstractPart)toc.push({...x,i,p:r.p})
     if(biblio.part(r)&&!toc.some(t=>t.label==='参考文献'))toc.push({i,p:r.p,label:'参考文献',key:'bib-'+i})
   }
 }
 function prose(r,text=readable.text(r)){
   const headings=blocks.get(r)?.lines?.filter(x=>x.major)
   if(!headings?.length)return text
   return text.split(/\n+/).filter(t=>!headings.some(x=>x.raw.trim()===t.trim())).join('\n\n').trim()
 }
 // Earlier translations sometimes prefixed the first paragraph with both
 // forms of the same heading. Remove only a standalone duplicate.
 function redundantTitle(text,h){
   const spec=heads.find(v=>v.ja===h.label)
   if(!spec)return false
   const parts=text.replace(/[(（【\[]/g,' ').replace(/[)）】\]]/g,'').trim()
   const match=parts.match(spec.re)
   if(!match)return false
   const rest=parts.slice(match[0].length).trim()
   return !rest||rest.replace(spec.re,'').trim()===''
 }
 function heading(x,s,src){
   const main=x.major&&!x.abstractPart,tag=main?'h3':'h4'
   const name=x.major?x.raw:s
   return '<'+tag+' class="paperHeading '+(main?'chapterHeading':'minorHeading')+'" data-part="'+x.key+'">'+scholar.inline(name)+'</'+tag+'>'
 }
 function lines(r,j,sourceLang,mark=heading,b=blocks.get(r)){
   const pieces=b?.lines||[]
   // A PDF extraction row can straddle headings. Keep the unselected
   // sections in their original positions, including their action anchors.
   const parts=r.sectionParts
   if(j&&parts?.length&&b===blocks.get(r)&&mark===heading&&
      parts.map(c=>c.text).join('\n\n')===pieces.map(x=>x.raw.trim()).join('\n\n')){
     let offset=0
     return parts.map(c=>{
       const start=offset
       offset+=c.text.split(/\n+/).length
       return lines(r,c.j,!c.j||sourceLang,mark,{lead:start?null:b.lead,lines:pieces.slice(start,offset)})
     }).join('')
   }
   const lead=b?.lead?mark(b.lead,b.lead.raw,!j||sourceLang):''
   const raw=readable.text(r)
   if(!j)return !pieces.length?'<p>'+scholar.inline(raw)+'</p>':lead+pieces.map(x=>x.major||x.minor?mark(x,x.raw,true):'<p'+(x.key?' data-part="'+x.key+'"':'')+'>'+scholar.inline(x.raw)+'</p>').join('')
   const a=j.trim().split(/\n+/).map(s=>s.trim().replace(/^#{1,4}\s*|^\*\*|\*\*$/g,'')).filter(s=>s&&!/^(?:key\s*words?|キーワード|索引語)(?:\s|[:：]|$)/i.test(s)&&!/^.{1,65}\(\d{4}\)\s*\d+:\d+\s*Page\s*\d+\s*of\s*\d+/i.test(s)),matches=new Map(),insert=new Map()
   if(b?.lead&&a.length){
     while(a.length&&redundantTitle(a[0],b.lead))a.shift()
   }
   const H=pieces.filter(t=>t.major||t.minor)
   const fuse=lines=>{
     const cjk=!r.to||r.to==='ja'||r.to==='zh'
     return lines.reduce((left,right)=>{
       const space=left&&(!cjk||/[a-z\d]$/i.test(left)&&/^[a-z\d]/i.test(right))
       return left+(space?' ':'')+right
     },'').replace(/\s+([，、。；,.])/g,'$1')
   }
   if(!r.edited&&pieces.length===1&&!H.length&&a.length)return lead+'<p>'+scholar.inline(fuse(a))+'</p>'
   for(const x of H){
     const k=pieces.indexOf(x)
     let pos=-1
     if(x.major){
       const spec=heads.find(h=>h.ja===x.label)
       pos=a.findIndex((s,i)=>!matches.has(i)&&(spec.re.test(s)||redundantTitle(s,x)))
       if(pos>=0){
         const rest=redundantTitle(a[pos],x)?'':a[pos].replace(spec.re,'').trim()
         if(rest){insert.set(pos,[...(insert.get(pos)||[]),x]);a[pos]=rest;continue}
       }
     }
     if(pos<0&&x.minor&&pieces.length===a.length&&a[k]?.length<150&&!/[。！？]$/.test(a[k]))pos=k
     if(pos<0&&x.minor&&a.length>1){
       const q=k===0?0:k===pieces.length-1?a.length-1:Math.round(k*(a.length-1)/Math.max(1,pieces.length-1))
       if(!matches.has(q)&&a[q].length<105&&!/[。！？.]$/.test(a[q]))pos=q
     }
     if(pos>=0&&!matches.has(pos))matches.set(pos,x)
     else if(x.major){
       const q=k===0?0:k>=pieces.length-1?a.length:Math.round(k*a.length/pieces.length)
       insert.set(q,[...(insert.get(q)||[]),x])
     }
   }
   // With one original paragraph and a heading, only the heading may
   // introduce a break. Keep manual edits exactly as the reader wrote them.
   if(!r.edited&&pieces.length===2&&H.length===1&&H[0]===pieces[0]&&
      (matches.has(0)||insert.has(0))){
     const h=H[0],body=fuse(matches.has(0)?a.slice(1):a)
     return lead+mark(h,matches.has(0)?a[0]:h.raw,sourceLang)+(body?'<p>'+scholar.inline(body)+'</p>':'')
   }
   return lead+[...a,''].map((s,k)=>(insert.get(k)||[]).map(x=>mark(x,x.raw,sourceLang)).join('')+(matches.has(k)?mark(matches.get(k),s,sourceLang):s?'<p>'+scholar.inline(s)+'</p>':'')).join('')
 }
 function body(r,i){
   const showing=readable.display(r),ready=imp.translated(r)&&showing.j
   const src=mode!==0,dst=mode!==2
   const field=(isSrc,content)=>'<div class="tx formatted" lang="'+(isSrc?imp.sourceLang():r.to||'ja')+'">'+content+'</div>'
   const original=()=>field(true,lines(r,'',true)+flow28.citeFor(r))
   const translated=()=>field(false,lines(r,showing.j,r.to!=='ja'&&!!r.to)+flow28.citeFor(r))
   return (src?original():'')+(dst?(ready?translated():mode===0?original():field(false,'未翻訳')):'')
 }
 function bullets(r,list){
   const pieces=blocks.get(r)?.lines||[]
   if(!blocks.get(r)?.lead&&!pieces.some(x=>x.major||x.minor))return list
   const marks=[],out=[]
   const translated=mode!==2&&imp.translated(r)
   lines(r,translated?list.map(l=>l.text).join(''):'',!!r.to&&r.to!=='ja',(x,s,src)=>{
     marks.push({x,s,html:heading(x,s,src)})
     return ''
   })
   // Keep a mid-paragraph heading between its neighbours, never above the previous section.
   for(const item of list){
     for(const raw of item.text.split(/\n+/)){
       const value=raw.trim().replace(/^#{1,4}\s*|^\*\*|\*\*$/g,'')
       if(!value)continue
       const k=marks.findIndex(m=>m.s===value||m.x.major&&heads.find(h=>h.ja===m.x.label).re.test(value))
       if(k<0){out.push({...item,text:raw});continue}
       const m=marks.splice(k,1)[0]
       out.push({heading:m.html})
       if(m.x.major&&value!==m.s){
         const rest=value.replace(heads.find(h=>h.ja===m.x.label).re,'')
         if(rest)out.push({...item,text:rest})
       }
     }
   }
   if(marks[0]&&(marks[0].x===pieces[0]||marks[0].x===blocks.get(r)?.lead))out.unshift({heading:marks[0].html})
   return out
 }
 function jumpPart(key,i){
   const u=$('u'+i)
   moveTo(u?.querySelector('[data-part="'+key+'"]')||u?.querySelector('[data-biblio]')||u)
 }
 const titleHTML=()=>scholar.inline(title||custom.title)
 const menu=()=>toc.length?'<div class="chapterList">'+toc.map(t=>'<button onclick="typeset.jumpPart(\''+t.key+'\','+t.i+')">'+esc(t.label)+'<span>'+t.p+'</span></button>').join('')+'</div>':''
 return {prose,sectionBlock:r=>blocks.get(r),documentTitle:()=>title||custom?.title||"",inspect,scan,source,index,body,bullets,jumpPart,menu,titleHTML}
})()

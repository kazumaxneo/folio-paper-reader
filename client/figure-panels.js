// The viewer works from the paper's own pixels and saved text. Geometry is in
// CSS-independent PDF units, including the margins removed by originals.trim.
const figurePanels=(()=>{
 const lower=s=>s.toLowerCase()
 function markers(items,frame,crop,font){
   const out=[]
   for(const it of items){
     const m=it.str?.trim().match(/^(?:\(([A-Za-z])\)|([A-Za-z])[.)]?)$/)
     if(!m||it.height<5)continue
     const [px,py]=frame.convertToViewportPoint(...it.transform.slice(4))
     const x=px-crop.x,y=py-crop.y,h=it.height
     if(x<0||x>crop.w||y<0||y>crop.h)continue
     out.push({letter:m[1]||m[2],x,y,h,bold:/bold|heavy|black|[-+]blk|boldmt/i.test(font(it.fontName)||'')})
   }
   return out
 }
 // Require consecutive distinct letters, comparable type and spatially separated
 // anchors. A standalone 'A' in a legend is not a panel boundary.
 function positions(img,parts){
   if(!img?.markers?.length||img.whole)return []
   const {w:W,h:H,markers}=img
   for(const strong of [true,false]){
     const pool=markers.filter(m=>!strong||m.bold)
     for(const a of pool.filter(m=>lower(m.letter)==='a')){
       const group=pool.filter(m=>Math.abs(m.h-a.h)<a.h*.22&&/[A-Z]/.test(m.letter)===/[A-Z]/.test(a.letter))
       const seq=[]
       for(const key of 'abcdefghijklmnopqrstuvwxyz'){
         const all=group.filter(m=>lower(m.letter)===key)
         if(all.length!==1||(!strong&&!parts.has(key)))break
         seq.push(all[0])
       }
       if(seq.length<2||a.x>W*.37||a.y>H*.35)continue
       if(seq.some(m=>seq.some(b=>m!==b&&Math.abs(b.y-m.y)<m.h*2&&Math.abs(b.x-m.x)<m.h*3)))continue
       const rightOf=m=>Math.min(W,...seq.filter(b=>b.x>m.x+2*m.h&&Math.abs(b.y-m.y)<2*m.h).map(b=>b.x-2))
       const result=seq.map(m=>{
         const near=m.h*2,right=rightOf(m)
         // The next row can span both columns, even if its letter is to the left.
         const below=Math.min(H,...seq.filter(b=>b.y>m.y+near&&b.x<right&&rightOf(b)>m.x)
           .map(b=>b.y-b.h*1.14))
         const x=m.x<W*.12?0:Math.max(0,m.x-5),y=m.y<H*.1?0:Math.max(0,m.y-m.h*1.4)
         return {key:lower(m.letter),label:m.letter,rect:[x,y,right-x,below-y]}
       })
       if(result.every(m=>m.rect[2]>W*.09&&m.rect[3]>H*.04))return result
     }
   }
   return []
 }
 const tidy=s=>String(s||'').replace(/[\s\u200b]+/g,' ').replace(/\s+([,.;、。，)）])/g,'$1').replace(/([(（])\s+/g,'$1').trim()
 const strip=s=>tidy(s).replace(/^(?:(?:extended data|拡張データ)\s*)?(?:fig(?:ure)?\.?\s*|図\s*)\d+(?!\d)\s*[.|｜:：．–—-]?\s*/i,'')
 function split(s){
   // Only accept ordered caption markers at a clause boundary. Ranges like
   // “a–d, ...” share a caption rather than inventing four explanations.
   const byKey=new Map(),tokens=[]
   const pattern=/(?:^|[.!?。！？;；]\s*)\s*(?:[（(]\s*([a-z])\s*[)）]|([a-z])(?:\s*[–—−-]\s*([a-z]))?\s*[,，、:：])\s*/gi
   let expected=97
   for(const m of s.matchAll(pattern)){
     const start=lower(m[1]||m[2]).charCodeAt(0),end=m[3]?lower(m[3]).charCodeAt(0):start
     if(start!==expected||end<start||end-start>15)continue
     // "b, c, ..." attributes the same text to both panels.
     let last=end,body=m.index+m[0].length
     for(const extra of s.slice(body).matchAll(/([a-z])\s*[,，、:：]\s*/giy)){
       if(lower(extra[1]).charCodeAt(0)!==last+1)break
       body+=extra[0].length;last++
     }
     tokens.push({start,end:last,at:m.index+(m.index?1:0),body,upper:/[A-Z]/.test(m[1]||m[2])})
     expected=last+1
   }
   if(expected<99)return byKey
   tokens.forEach((t,i)=>{
     const text=s.slice(t.body,tokens[i+1]?.at).trim()
     if(!text)return
     const name=k=>String.fromCharCode(k-(t.upper?32:0))
     for(let k=t.start;k<=t.end;k++)byKey.set(String.fromCharCode(k),{text,label:name(k),range:t.start===t.end?'':name(t.start)+'–'+name(t.end)})
   })
   return byKey
 }
 function captions(f){
   if(f.embedded!=null)return {en:strip(f.e),ja:strip(f.j),from:'en',to:'ja'}
   const last=plates29.captionEnd(f.i)
   const source=rows.slice(f.i,(last??f.i)+1).filter(r=>readable.text(r).trim())
   const first=source[0]
   const from=first?.from||imp.sourceLang(),to=first?.to||'ja'
   // A fallback caption can be only a slice of a row containing several
   // figures or surrounding body text. Don't borrow that whole row's translation.
   const safe=last!=null||first&&scholar.flat(readable.text(first))===scholar.flat(f.body)
   const translated=safe&&source.length&&source.every(r=>imp.translated(r)&&readable.display(r).j?.trim())
   const ja=translated?strip(source.map(r=>readable.display(r).j).join(' ')):''
   return {en:strip(f.body),ja,from,to}
 }
 function captionTitle(s,f,lang){
   const m=s.match(/^(.{5,160}?)(?:[。！？]|[.!?](?=\s+[A-Z(]| [a-z](?:\s*[-–]\s*[a-z])?\s*[,，]))\s*(?=\S)/u)
   if(m&&!/\b(?:Fig|Figs|e\.g|i\.e|et al|sp|vs|ref)$/i.test(m[1])){
     return {title:m[1],body:s.slice(m[0].length)}
   }
   return {title:lang==='ja'?f.title:'Figure '+f.n,body:s}
 }
 function create(f,img){
   const {en,ja,from,to}=captions(f)
   const original=split(en),translated=split(ja)
   const anchors=positions(img,original)
   const panels=anchors.length?anchors:Array.from(original,([key,{label}])=>({key,label}))
   const cards=[{label:'全体',original:captionTitle(en,f,from),translated:ja?captionTitle(ja,f,to):null}]
   for(const {key,label,rect} of panels){
     const entry=(map,text,lang)=>{
       const part=map.get(key),name=lang==='ja'?'パネル ':'Panel '
       return {title:name+(part?.range||label),body:part?.text||text,full:!part,range:part?.range}
     }
     cards.push({label,rect,original:entry(original,en,from),translated:ja?entry(translated,ja,to):null})
   }
   return {cards,from,to}
 }
 return {markers,create}
})()

// A PDF figure can mix raster images, drawn paths and separately placed glyphs.
// Keep display masks in the original item coordinate system, never in translated text.
const plates29=(()=>{
 let pages,spans,caps,publication
 const clean=scholar.flat
 function reset(){pages=new Map();spans=new WeakMap();caps=[];publication=''}
 reset()
 // Small caps may be separate PDF text runs ("F", "IG", ". 1.").
 // Recognize them only at the start of a line, with a nearby number and
 // delimiter. A mention in running text must never mask the preceding page.
 function smallCaps(words,j,width){
   const w=words[j],prev=words[j-1]
   if(!/^F(?:I|IG)?$/.test(w.s)||w.x>width*.22||
      prev&&Math.abs(prev.y-w.y)<1.5&&prev.x<w.x&&prev.x+prev.w>w.x-2*w.h)return ''
   let prefix=w.s
   for(let k=j+1;k<Math.min(j+6,words.length);k++){
     const a=words[k-1],b=words[k],gap=b.x-a.x-a.w
     if(Math.abs(b.y-w.y)>1.5||gap< -2||gap>w.h*.85)break
     prefix+=b.s.replace(/\s/g,'')
     if(/^FIG\.?\d{1,3}[.:|]/.test(prefix))return prefix
   }
   return ''
 }
 function inspect(p,pg,items,ops){
   const vp=pg.getViewport({scale:1})
   const words=[],anchors=[]
   let start=0,paths=0
   for(const fn of ops.fnArray)if(fn===pdfjs.OPS.constructPath)paths++
   for(const it of items){
     const s=it.str?.trim()
     if(!s)continue
     const [x,y]=vp.convertToViewportPoint(...it.transform.slice(4))
     const h=it.height||9,end=start+clean(s).length
     const font=pg.commonObjs.has(it.fontName)?pg.commonObjs.get(it.fontName).name:''
     words.push({s,x,y,h,w:it.width,start,end,font});start=end
   }
   const map=rows.map((r,i)=>({r,i,at:scholar.offset(r)})).filter(e=>e.r.p===p&&e.at!=null)
   for(const [j,w] of words.entries()){
     const compact=smallCaps(words,j,vp.width)
     if(!compact&&!/^(?:extended\b|fig(?:ure)?\b|図)/i.test(w.s))continue
     const sample=compact||words.slice(j,j+6).map(x=>x.s).join(' ')
     const m=sample.match(/^(?:(Extended\s+Data)\s+)?(?:Fig(?:ure)?\s*\.?|図)\s*(\d{1,3})(?=\s|[.:|：])\s*([|:：.]?)/i)
     if(!m||!compact&&m[3]!=='|'&&!/bold|heavy|black/i.test(w.font||'')||w.x>vp.width*.7)continue
     const owner=map.findLast(x=>x.at<=w.start)
     if(!owner)continue
     const ext=!!m[1],n=Number(m[2]),code=(ext?'ext':'main')+n
     if(anchors.some(c=>c.code===code))continue
     anchors.push({code,ext,n,i:owner.i,p,w,compact:!!compact&&m[3]!=='|',bar:m[3]==='|',stub:/see (?:next|previous|following) page for (?:caption|legend)/i.test(w.s)})
   }
   const boxes=originals.imageBoxes(ops,vp)
   pages.set(p,{p,map,words,anchors,width:vp.width,height:vp.height,boxes,paths,top:0,bottom:vp.height})
 }
 function hide(pg,words){
   let j=0
   for(const {r,at} of pg.map){
     const end=at+clean(r.e).length
     while(j<words.length&&words[j].end<=at)j++
     for(let k=j;k<words.length&&words[k].start<end;k++){
       const w=words[k]
       if(!spans.has(r))spans.set(r,[])
       spans.get(r).push([w.start-at,w.end-at])
     }
   }
 }
 function margins(){
   const reps=new Map(),folios=new Map()
   for(const pg of pages.values())for(const w of pg.words){
     if(w.y>pg.height*.055&&w.y<pg.height*.95)continue
     if(w.y>pg.height*.96&&/^\d{1,6}$/.test(w.s)&&(w.x<pg.width*.18||w.x>pg.width*.8)){
       w.folio=Number(w.s)-pg.p
       if(!folios.has(w.folio))folios.set(w.folio,new Set())
       folios.get(w.folio).add(pg.p)
     }
     if(w.s.length<6||/^(?:extended data )?fig/i.test(w.s))continue
     // A journal can alternate left/right headers and move the identical
     // DOI a point up or down. Preserve the digits when matching that DOI.
     const k=/^(?:doi:\s*|https?:\/\/doi\.org\/)10\.\d{4,9}\//i.test(w.s)
       ?clean(w.s):Math.round(w.y)+'-'+clean(w.s).replace(/\d+/g,'#')
     w.margin=k
     if(!reps.has(k))reps.set(k,new Set())
     reps.get(k).add(pg.p)
   }
   for(const pg of pages.values()){
     const edges=pg.words.filter(w=>w.margin&&reps.get(w.margin)?.size>=3)
     if(!edges.length)continue
     const selected=pg.words.filter(w=>folios.get(w.folio)?.size>=3||edges.some(e=>Math.abs(e.y-w.y)<2.5))
     // A first-page licence can sit between the two halves of a sentence
     // in the content stream. Keep it with the publication metadata.
     if(pg.p===1&&selected.some(w=>/^doi:\s*10\./i.test(w.s))){
       const tail=pg.words.filter(w=>w.y>pg.height*.9&&!selected.includes(w))
       const note=tail.map(w=>w.s).join(' ')
       if(/^[©ß]?\s*The Author\(s\) \d{4}\. Published by /i.test(note)&&
          /Creative Commons .*properly cited\.\s*(Open Access)?$/i.test(note)&&
          tail.every(w=>w.h<9||w.s==='Open Access')){
         publication=selected.map(w=>w.s).join(' ')+'\n'+note.replace(/^ß /,'© ').replace(/creativecommons\. org/,'creativecommons.org')
         hide(pg,tail)
         hide(pg,pg.words.filter(w=>w.x>pg.width*.95&&w.h>14&&/^(?:Letter|Article|Review)$/i.test(w.s)))
       }
     }
     // readable.inspect handles explicit page counts together with the
     // associated publisher's mark, which can be on the opposite margin.
     if(!pg.map.some(({r})=>/^(?:\d{1,6}\s*)?Page\s*\d+\s*of\s*\d+\b/im.test(r.e)))hide(pg,selected)
     for(const w of selected){
       if(w.y<pg.height*.055)pg.top=Math.max(pg.top,w.y+Math.min(w.h,7))
       else pg.bottom=Math.min(pg.bottom,w.y-w.h-8)
     }
   }
 }
 // A substantial band must be backed by graphic marks. A text-only caption
 // is never sufficient evidence for displaying an entire page as a figure.
 function band(pg,c){
   if(!pg||tables.page(pg.p).length)return
   const bottom=c?c.w.y-c.w.h-1:pg.bottom
   let top=pg.top
   if(bottom-top<55||pg.paths<22&&!pg.boxes.length)return
   const prose=pg.words.filter(w=>w.y>top+2&&w.y<bottom&&w.s.length>=38&&w.h>=(c?c.w.h*.97:7.4)&&w.s.split(/\s+/).length>=6)
   if(prose.length>1)top=Math.max(...prose.map(w=>w.y))+5
   if(bottom-top<65)return
   const images=pg.boxes.filter(b=>b.y>=top-6&&b.b<=bottom+7)
   const labels=pg.words.filter(w=>w.y>top&&w.y<=bottom+1&&w.s.length<48)
   if(!c&&prose.length>1)return
   if(!c&&labels.length<10&&!images.length&&pg.paths<150)return
   if(!c&&pg.anchors.length)return
   if(c?.compact&&images.length===1&&!labels.length&&!prose.length){
     const img=images[0]
     if(img.r-img.x>=pg.width*.3&&img.b-img.y>=65&&bottom-img.b<30)
       return {...img,band:true,p:pg.p}
   }
   if(c?.compact&&(labels.length<10||pg.paths<40||prose.length))return
   if(c&&!c.bar&&(!labels.length||pg.paths<40))return
   if(pg.paths<22&&!images.length)return
   return {x:0,y:top+1,r:pg.width,b:bottom,band:true,p:pg.p}
 }
 function finish(){
   margins()
   const known=new Map()
   for(const pg of pages.values()){
     if(pg.anchors.length!==1)continue
     const c=pg.anchors[0]
     if(c.stub){
       const rect=band(pg,c)
       if(rect){known.set(c.code,rect);hide(pg,[c.w])}
       continue
     }
     const adjacent=!c.compact&&(c.bar||!pg.boxes.length)
     const rect=known.get(c.code)||band(pg,c)||(adjacent&&c.w.y>pg.height*.65&&band(pages.get(c.p+1)))||(adjacent&&c.w.y<pg.height*.17&&band(pages.get(c.p-1)))
     if(!rect)continue
     const graphic=pages.get(rect.p)
     if(caps.some(c=>c.pic===graphic.p))continue
     const region=graphic.words.filter(w=>w.y>rect.y-1&&w.y<rect.b+1)
     hide(graphic,region)
     const end=pg.words.find(w=>w.start>c.w.end&&w.y>c.w.y+8&&w.h>c.w.h*1.12&&w.s.length>=16)?.start??Infinity
     const parts=pg.words.filter(w=>w.start>=c.w.start&&w.start<end&&w.y>=c.w.y-4&&w.y<pg.bottom)
     const last=pg.map.findLast(e=>e.at<=(parts.at(-1)?.start??c.w.start))?.i??c.i
     const graphicIndex=rect.p===c.p?last:graphic.map[0]?.i
     if(graphicIndex==null)continue
     const body=parts.map(w=>w.s).join(' ').slice(0,5500)
     caps.push({...c,pic:rect.p,rect,graphicIndex,last,body:c.compact?body.replace(/^F\s*I\s*G\s*\.?\s*(?=\d)/,'Fig. '):body})
   }
 }
 function link(){
   for(const c of caps){
     const label=(c.ext?'拡張データ図 ':'図')+c.n
     const key=c.ext?'extended'+c.n:'u'+c.i+'f'+c.n
     const f={n:c.n,key,p:c.pic,captionPage:c.p,i:c.i,title:label,body:c.body,rect:c.rect,ext:c.ext}
     if(!customFigs.has(c.graphicIndex))customFigs.set(c.graphicIndex,[])
     customFigs.get(c.graphicIndex).push(f);artSlots.set(key,f)
   }
   return new Set(caps.filter(c=>!c.ext).map(c=>c.n))
 }
 function tag(i){
   const c=caps.find(c=>c.i===i&&c.pic!==c.p)
   if(!c)return ''
   const id=c.ext?'extended'+c.n:'u'+c.i+'f'+c.n
   return '<button class="plateJump" onclick="moveTo($(&quot;cap'+id+'&quot;),false)">@images@ '+(c.ext?'拡張データ図 ':'図')+c.n+' の原図へ　p. '+c.pic+' @arrow-up-right@</button>'
 }
 function classFor(i){
   const c=caps.find(c=>i>=c.i&&i<=c.last)
   if(!c||!readable.text(rows[i]))return ''
   const first=!rows.slice(c.i,i).some(r=>readable.text(r))
   const last=!rows.slice(i+1,c.last+1).some(r=>readable.text(r))
   return 'figureText'+(first?' figureStart':'')+(last?' figureEnd':'')
 }
 const metadata=()=>publication?'<details class="tiny"><summary>掲載誌・ライセンス</summary>'+esc(publication).replace('\n','<br>')+'</details>':''
 return {reset,inspect,finish,link,tag,classFor,metadata,captionEnd:i=>caps.find(c=>c.i===i)?.last,mask:r=>spans.get(r),has:r=>spans.has(r),caption:i=>caps.some(c=>i>=c.i&&i<=c.last)}
})()

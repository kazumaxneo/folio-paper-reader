// Render the source PDF locally. Only send confirmed figure crops via sendResearchArt.
const originals=(()=>{
 let current,observer
 const all=()=>[...customFigs.values()].flat()
 function reset(){
   observer?.disconnect()
   if(current){
     current.stop=true
     for(const u of current.urls)URL.revokeObjectURL(u)
     current.doc?.then(d=>d.destroy()).catch(()=>{})
   }
   current=custom?{book:custom,pages:new Map(),urls:[],queue:Promise.resolve()}:null
 }
 function open(){
   if(!current)return
   pdfDoc??=openDoc(current.book.bytes)
   return current.doc=pdfDoc
 }
 const bounds=(m,a,b,c,d)=>{
   const pts=[[a,b],[a,d],[c,b],[c,d]]
   pts.forEach(p=>pdfjs.Util.applyTransform(p,m))
   const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1])
   return {x:Math.min(...xs),y:Math.min(...ys),r:Math.max(...xs),b:Math.max(...ys)}
 }
 const area=a=>(a.r-a.x)*(a.b-a.y)
 const union=(a,c)=>({x:Math.min(a.x,c.x),y:Math.min(a.y,c.y),r:Math.max(a.r,c.r),b:Math.max(a.b,c.b)})
 function imageBoxes(ops,vp){
   const O=pdfjs.OPS,out=[],stack=[]
   let matrix=vp.transform
   for(let i=0;i<ops.fnArray.length;i++){
     const op=ops.fnArray[i],a=ops.argsArray[i]
     if([O.save,O.beginGroup,O.paintFormXObjectBegin].includes(op)){
       stack.push(matrix)
       if(op===O.paintFormXObjectBegin&&a[0])matrix=pdfjs.Util.transform(matrix,a[0])
     }else if([O.restore,O.endGroup,O.paintFormXObjectEnd].includes(op))matrix=stack.pop()||vp.transform
     else if(op===O.transform)matrix=pdfjs.Util.transform(matrix,a)
     else if([O.paintImageXObject,O.paintInlineImageXObject,O.paintImageMaskXObject].includes(op)){
       const rect=bounds(matrix,0,0,1,1)
       rect.x=Math.max(0,rect.x);rect.y=Math.max(0,rect.y)
       rect.r=Math.min(vp.width,rect.r);rect.b=Math.min(vp.height,rect.b)
       if(rect.r-rect.x>=35&&rect.b-rect.y>=26&&area(rect)>vp.width*vp.height*.005)out.push(rect)
     }
   }
   return out
 }
 function match(fs,items,boxes,vp){
   const whole={x:0,y:0,r:vp.width,b:vp.height,whole:true}
   const anchors=[]
   items.forEach((it,i)=>{
     if(!/^\s*(?:fig(?:ure)?s?\.?|図)\s*/i.test(it.str))return
     const m=items.slice(i,i+6).map(x=>x.str).join('').match(/^\s*(?:fig(?:ure)?\.?|図)\s*(\d{1,3})\b/i)
     if(!m)return
     const point=it.transform.slice(4)
     pdfjs.Util.applyTransform(point,vp.transform)
     const [x,y]=point
     anchors.push({x,y,n:Number(m[1])})
   })
   const found=new Map()
   if(!fs.length){
     const big=boxes.filter(b=>area(b)>vp.width*vp.height*.06&&b.r-b.x>vp.width*.24&&b.b-b.y>vp.height*.12)
     if(big.length)found.set('page',big.reduce(union))
     return found
   }
   if(fs.length===1&&boxes.length){
     found.set(fs[0].key,boxes.reduce(union))
     return found
   }
   const candidates=[]
   for(const f of fs)for(const rect of boxes)for(const c of anchors){
     if(c.n!==f.n)continue
     const under=Math.abs(c.y-rect.b-10)+Math.max(0,rect.x-c.x,c.x-rect.r)*1.6
     const side=Math.abs(c.y-rect.y-6)+Math.max(0,c.x-rect.x)*1.5+Math.max(0,rect.x-c.x)*.12
     candidates.push({rect,k:f.key,d:Math.min(under,side)})
   }
   const taken=new Set()
   for(const {k,rect,d} of candidates.sort((a,b)=>a.d-b.d)){
     if(found.has(k)||taken.has(rect)||d>vp.height*.28)continue
     found.set(k,rect);taken.add(rect)
   }
   for(const f of fs)if(!found.has(f.key)||boxes.length>fs.length)found.set(f.key,whole)
   return found
 }
 function trim(canvas){
   // Trim white margins only after compositing vector strokes, glyphs and images.
   const {width:w,height:h}=canvas
   const data=canvas.getContext('2d').getImageData(0,0,w,h).data
   let l=w,t=h,r=0,b=0
   for(let y=0;y<h;y++){
     let left=w,right=0,count=0
     for(let x=0,j=y*w*4;x<w;x++,j+=4){
       if(data[j]>246&&data[j+1]>246&&data[j+2]>246)continue
       left=Math.min(left,x);right=x;count++
     }
     if(count<2||count>w*.78&&(y<10||y>h-10))continue
     l=Math.min(left,l);r=Math.max(right,r);t=Math.min(y,t);b=y
   }
   if(r-l<50||b-t<50)return {output:canvas,dx:0,dy:0}
   const out=document.createElement('canvas'),pad=14
   out.width=r-l+1+pad*2;out.height=b-t+1+pad*2
   const ctx=out.getContext('2d')
   ctx.fillStyle='white';ctx.fillRect(0,0,out.width,out.height)
   ctx.drawImage(canvas,l,t,r-l+1,b-t+1,pad,pad,r-l+1,b-t+1)
   return {output:out,dx:l-pad,dy:t-pad}
 }
 async function extract(state,n){
   const doc=await state.doc
   if(state.stop)return new Map()
   const pdf=await doc.getPage(n),vp=pdf.getViewport({scale:1})
   const list=all().filter(f=>f.p===n)
   const pgFont=key=>pdf.commonObjs.has(key)?pdf.commonObjs.get(key)?.name:''
   const items=(await pdf.getTextContent()).items
   const rects=match(list,items,imageBoxes(await pdf.getOperatorList(),vp),vp)
   if(list.some(f=>f.rect)){
     for(const f of list)if(f.rect)rects.set(f.key,f.rect)
   }
   for(const t of tables.page(n))rects.set(t.key,t.rect)
   const result=new Map()
   if(!rects.size||state.stop)return result
   for(const [k,box] of rects){
     if(state.stop)break
     const pad=box.whole||box.band?0:2
     const x=Math.max(0,box.x-pad),y=Math.max(0,box.y-pad)
     const frame=box.rotation==null?vp:pdf.getViewport({scale:1,rotation:box.rotation})
     const w=Math.min(frame.width,box.r+pad)-x,h=Math.min(frame.height,box.b+pad)-y
     const scale=Math.min(5.5,(box.band?2450:1800)/Math.max(w,h)),c=document.createElement('canvas')
     c.width=Math.ceil(w*scale);c.height=Math.ceil(h*scale)
     const viewport=pdf.getViewport({scale,rotation:frame.rotation,offsetX:-x*scale,offsetY:-y*scale})
     await pdf.render({canvasContext:c.getContext('2d'),viewport,background:'#fff'}).promise
     const {output,dx,dy}=box.band?trim(c):{output:c,dx:0,dy:0}
     const blob=await new Promise(ok=>output.toBlob(ok,'image/png'))
     const width=output.width/scale,height=output.height/scale
     c.width=c.height=0;output.width=output.height=0
     if(!blob||state.stop)break
     const src=URL.createObjectURL(blob)
     state.urls.push(src)
     const crop={x:x+dx/scale,y:y+dy/scale,w:width,h:height,pageHeight:frame.height}
     const markers=box.whole||!list.some(f=>f.key===k)?[]:figurePanels.markers(items,frame,crop,pgFont)
     result.set(k,{src,whole:!!box.whole,w:width,h:height,crop,markers})
   }
   return result
 }
 function get(n){
   const state=current
   if(!state||state.book!==custom)return Promise.resolve(new Map())
   if(!state.pages.has(n)){
     open()
     const done=state.queue.then(()=>extract(state,n))
     state.pages.set(n,done)
     state.queue=done.catch(()=>{})
   }
   return state.pages.get(n)
 }
 function placeholder(f){
   return '<div class="pdfSource'+(f.table?' pdfTable':'')+'" data-pdf-original="'+f.key+'" data-p="'+f.p+'"><div class="sourceWait">原図を読み込み中…</div></div>'
 }
 function mount(){
   observer?.disconnect()
   if(!custom)return
   observer=new IntersectionObserver(entries=>{
     for(const {target:el,isIntersecting} of entries){
       if(!isIntersecting)continue
       observer.unobserve(el)
       fill(el)
     }
   },{rootMargin:'700px 0px'})
   for(const s of page.querySelectorAll('section[data-k]')){
     const n=rows[sections[+s.dataset.k].start].p
     if(!s.querySelector('.pdfSource')&&s.querySelector('.unit:not(:empty):not(:has(.citationText))')){
       s.insertAdjacentHTML('beforeend','<div class="pdfSource uncaptioned" data-pdf-original="page" data-p="'+n+'"></div>')
     }
   }
   for(const el of page.querySelectorAll('[data-pdf-original]:not([data-ready])'))observer.observe(el)
 }
 async function fill(el){
   const k=el.dataset.pdfOriginal,n=+el.dataset.p
   try{
     const image=(await get(n)).get(k)
     if(!el.isConnected)return
     if(!image){if(tables.lookup(k))throw Error('table');return}
     const table=tables.lookup(k),name=table?.title||artSlots.get(k)?.title||'原図'
     const open='sourcePage('+n+')'
     const img='<button class="pdfFigure" onclick="'+open+'" title="元のPDFを開く"><img alt="'+esc(name)+'　PDF p. '+n+'" src="'+image.src+'" width="'+Math.round(image.w*3)+'" height="'+Math.round(image.h*3)+'"></button>'
     el.innerHTML='<div class="originalLabel"><b>@image@ '+esc(name)+'　'+(image.whole?'原文ページ':'原図')+'</b><button onclick="'+open+'">PDF　p. '+n+' @arrow-up-right@</button></div>'+magnifier.shell(img)
     if(table){el.querySelector('.originalLabel b').textContent=name+'　原表';el.querySelector('.originalLabel b').insertAdjacentHTML('afterend','<button class="paperColor" aria-pressed="false" onclick="tables.invert(this)">原色で表示</button>')}
     const f=artSlots.get(k)
     if(f?.n&&!table)el.querySelector('.originalLabel b').insertAdjacentHTML('afterend',figureReader.button(k,f.title))
     if(f?.captionPage&&f.captionPage!==n)el.querySelector('.originalLabel b').insertAdjacentHTML('afterend','<button onclick="jump('+f.i+')">説明文 p. '+f.captionPage+'</button>')
     el.dataset.ready='yes'
   }catch{
     if(k!=='page'&&el.isConnected)el.innerHTML='<button class="smallAction" onclick="sourcePage('+n+')">原図を PDF で確認　p. '+n+' ↗</button>'
   }
 }
 return {reset,open,mount,get,placeholder,fill,imageBoxes,suspend:()=>observer?.disconnect()}
})()

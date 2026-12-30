// Alternate reader tabs. Keep the article mounted so a background job can
// still update it without changing the active view or duplicating controls.
const sheets=(()=>{
 const host=$('sheetView'),header=document.querySelector('main>header')
 let view=0,reader=null
 function close(){
   if(!view)return
   view=0;reader?.dispose();reader=null
   host.replaceChildren();host.hidden=true;page.hidden=false
   modeButtons();originals.mount()
 }
 function show(which){
   cancelTop('complete')
   if(view)close()
   view=which;page.hidden=true;host.hidden=false
   originals.suspend();modeButtons()
   document.body.classList.remove('open')
   window.scrollTo({top:0,behavior:'instant'})
   if(view===4)reader=continuousPDF()
   else atlas.open(which)
   progress()
 }
 function progress(){
   if(!view)return
   const pane=$('pdfScroll')
   const fraction=pane?pane.scrollTop/Math.max(1,pane.scrollHeight-pane.clientHeight):
     scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight)
   const amount=Math.max(0,Math.min(1,fraction)),pct=Math.round(100*amount)
   $('readingEdge').style.setProperty('--read',amount)
   $('progress').style.width=pct+'%';$('pct').textContent=pct+'%'
   if(pane)reader?.position()
   else $('pageAt').textContent=view===6?'補足図生成':'論文要約の可視化'
 }
 function continuousPDF(){
   const total=custom?.count||22
   host.innerHTML='<div class="pdfReader"><div class="pdfTools" role="toolbar" aria-label="原文PDF">'+
     '<b>@file-text@ 原文PDF</b><div><button id="pdfBack" title="前のページ">@chevron-left@</button>'+
     '<input id="pdfNumber" type="number" aria-label="ページ番号" min="1" value="1" max="'+total+'"> / '+total+
     '<button id="pdfNext" title="次のページ">@chevron-right@</button></div>'+
     '<div><button id="pdfOut" title="縮小">@minus@</button><button id="pdfFit" title="幅に合わせる">幅に合わせる</button><button id="pdfIn" title="拡大">@plus@</button></div>'+
     '<button id="pdfText" title="同じページの本文へ">本文へ @arrow-right@</button></div>'+
     '<div id="pdfScroll" tabindex="0" role="region" aria-label="PDF 全ページ"><div id="pdfStack"></div></div></div>'
   const box=$('pdfScroll'),stack=$('pdfStack'),number=$('pdfNumber'),fit=$('pdfFit')
   let zoom=1,doc,shown=1,w=0,dead=false,tick=0
   const pages=[],near=new Set()
   for(let i=1;i<=total;i++){
     const el=document.createElement('div')
     el.className='pdfLeaf';el.dataset.n=i
     el.setAttribute('aria-label','原文PDF '+i+' ページ')
     el.innerHTML='<small>p. '+i+'</small>'
     stack.append(el);pages.push(el)
   }
   const size=()=>host.style.setProperty('--barHeight',header.offsetHeight+'px')
   function position(){
     if(dead||!box.clientHeight)return
     let n=shown
     const y=box.scrollTop+box.clientHeight*.38
     while(n>1&&pages[n-1].offsetTop>y)n--
     while(n<total&&pages[n].offsetTop<=y)n++
     if(box.scrollTop>0&&box.scrollHeight-box.clientHeight-box.scrollTop<=2)n=total
     if(document.activeElement!==number)number.value=n
     $('pdfBack').disabled=n<=1;$('pdfNext').disabled=n>=total
     $('pageAt').textContent=n+' / '+total+' ページ'
     shown=n
     const i=rows.findIndex(r=>r.p===n)
     if(i>=0){
       active=i;current=Math.max(0,sections.findLastIndex(s=>s.start<=i))
       navMark()
     }
   }
   function jump(n){
     if(dead)return
     const i=Math.min(total,Math.max(1,Math.floor(Number(n))||1))
     document.body.classList.remove('open')
     number.value=i
     box.scrollTop=Math.max(0,pages[i-1].offsetTop-12)
     progress()
   }
   function release(el){
     el.task?.cancel();el.layer?.cancel();el.task=el.layer=null
     el.token=null
     el.querySelectorAll('canvas,.selectText').forEach(x=>x.remove())
   }
   async function paint(el){
     if(dead||!w||!doc||el.token||!near.has(el))return
     const token=el.token={}
     const current=()=>!dead&&el.token===token
     try{
       const pdf=await doc.getPage(+el.dataset.n)
       if(!current())return
       const base=pdf.getViewport({scale:1})
       el.style.aspectRatio=base.width+'/'+base.height
       const css=el.clientWidth/base.width
       const scale=Math.min(4200/Math.max(base.width,base.height),css*Math.max(devicePixelRatio,1.65))
       const vp=pdf.getViewport({scale}),canvas=document.createElement('canvas')
       canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height)
       canvas.setAttribute('aria-hidden','true')
       const job=el.task=pdf.render({canvasContext:canvas.getContext('2d'),viewport:vp})
       await job.promise
       if(!current())return
       el.task=null;el.append(canvas)
       // A missing text layer must not hide an image-only or scanned page.
       const text=document.createElement('div')
       text.className='selectText';text.style.setProperty('--total-scale-factor',css)
       el.append(text)
       const layer=el.layer=new pdfjs.TextLayer({textContentSource:pdf.streamTextContent(),container:text,viewport:pdf.getViewport({scale:css})})
       await layer.render()
       if(current())el.layer=null
     }catch(e){
       if(!current()||el.querySelector('canvas'))return
       const b=document.createElement('button')
       b.className='smallAction';b.textContent='p. '+el.dataset.n+' を再読込'
       b.onclick=()=>{b.remove();release(el);paint(el)}
       el.querySelector('small').replaceChildren(b)
     }
   }
   const watch=new IntersectionObserver(entries=>{
     for(const {target:el,isIntersecting} of entries){
       if(isIntersecting){near.add(el);paint(el)}
       else {near.delete(el);release(el)}
     }
   },{root:box,rootMargin:'650px 0px'})
   function resize(){
     if(dead)return
     size()
     const next=Math.max(80,Math.round((box.clientWidth-32)*zoom))
     if(next===w)return
     const el=pages[shown-1],anchor=(box.scrollTop-el.offsetTop)/Math.max(1,el.offsetHeight)
     const before=w;w=next
     stack.style.setProperty('--pageWidth',w+'px')
     if(before)box.scrollTop=el.offsetTop+anchor*el.offsetHeight
     box.scrollLeft=Math.max(0,(box.scrollWidth-box.clientWidth)/2)
     for(const leaf of near){release(leaf);paint(leaf)}
     progress()
   }
   const resizeWatch=new ResizeObserver(resize)
   resizeWatch.observe(header);resizeWatch.observe(box)
   function scaleTo(x){
     zoom=Math.max(.5,Math.min(3,x))
     fit.textContent=zoom===1?'幅に合わせる':Math.round(zoom*100)+'%'
     $('pdfOut').disabled=zoom<=.5;$('pdfIn').disabled=zoom>=3
     resize()
   }
   $('pdfIn').onclick=()=>scaleTo(zoom+.25)
   $('pdfOut').onclick=()=>scaleTo(zoom-.25)
   fit.onclick=()=>scaleTo(1)
   $('pdfText').onclick=()=>fromPDF(shown)
   $('pdfNext').onclick=()=>jump(shown+1)
   $('pdfBack').onclick=()=>jump(shown-1)
   number.onchange=()=>jump(number.value)
   number.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();jump(number.value);box.focus({preventScroll:true})}}
   box.onscroll=()=>{if(!tick)tick=requestAnimationFrame(()=>{tick=0;progress()})}
   resize()
   for(const el of pages)watch.observe(el)
   ;(async()=>{
     try{
       pdfDoc??=custom?originals.open():openDoc(bytesOf(basePDF))
       const current=await pdfDoc,first=await current.getPage(1)
       if(dead)return
       doc=current
       const base=first.getViewport({scale:1})
       stack.style.setProperty('--ratio',base.width+'/'+base.height)
       for(const el of near)paint(el)
     }catch(e){
       if(!dead){pdfDoc=null;stack.textContent='PDFを開けませんでした。';watch.disconnect()}
     }
   })()
   return {jump,position,dispose(){
     dead=true;watch.disconnect();resizeWatch.disconnect();cancelAnimationFrame(tick)
     for(const el of near)release(el)
     near.clear()
   }}
 }
 return {current:()=>view,show,close,progress,jump:n=>reader?.jump(n)}
})()

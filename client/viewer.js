const bytesOf=base=>Uint8Array.fromBase64?Uint8Array.fromBase64(base):Uint8Array.from(atob(base),c=>c.charCodeAt(0))
function asset(base,type='image/png'){return URL.createObjectURL(new Blob([bytesOf(base)],{type}))}
let pdfjs,viewerNo=0
async function openDoc(bytes){
if(!pdfjs){
pdfjs=await import(asset(pdfModule,'text/javascript'))
pdfjs.GlobalWorkerOptions.workerSrc=asset(pdfWorker,'text/javascript')
}
return pdfjs.getDocument({data:bytes.slice(),useSystemFonts:true,isEvalSupported:false}).promise
}
function sourcePage(n=1,zoom=1){
const total=custom?.count||22
n=Math.min(total,Math.max(1,Math.floor(n)||1))
const token=++viewerNo
popup('原文PDF',`<div class="dialogrow"><button class="square" onclick="sourcePage(${n-1},${zoom})" title="前のページ" ${n===1?'disabled':''}>@chevron-left@</button><input aria-label="ページ" type="number" min="1" max="${total}" value="${n}" onchange="sourcePage(+this.value,${zoom})"> / ${total}<button class="square" title="次のページ" onclick="sourcePage(${n+1},${zoom})" ${n===total?'disabled':''}>@chevron-right@</button><span class="vline"></span><button class="square" title="縮小" onclick="sourcePage(${n},${zoom-.25})" ${zoom<=.5?'disabled':''}>@minus@</button> ${zoom*100}% <button class="square" title="拡大" onclick="sourcePage(${n},${zoom+.25})" ${zoom>=3?'disabled':''}>@plus@</button><button class="smallAction" onclick="fromPDF(${n})">本文へ @arrow-right@</button></div><div class="viewArea" id="pdfView">PDFを読み込み中…</div>`,true)
let area=$('pdfView')
;(async()=>{
try{
pdfDoc??=openDoc(custom?.bytes||bytesOf(basePDF))
let doc=await pdfDoc,p=await doc.getPage(n)
if(token!==viewerNo||!area.isConnected)return
let size=p.getViewport({scale:1}),width=Math.min(1020,area.clientWidth-8)*zoom,scale=Math.min(3800/Math.max(size.width,size.height),width/size.width*Math.max(devicePixelRatio,1.75))
let vp=p.getViewport({scale}),canvas=document.createElement('canvas')
canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height);canvas.style.width=width+'px'
area.replaceChildren(canvas)
await p.render({canvasContext:canvas.getContext('2d'),viewport:vp}).promise
canvas.dataset.loaded='yes'
}catch(e){area.textContent='PDFを開けませんでした。'+e.message;pdfDoc=null}
})()
}
function gallery(){return customGallery()}
function showOriginals(list,tabs=''){
 const currentBook=custom
 popup('図表一覧',tabs+'<div class="thumbHint">@mouse-pointer-2@ 図や表を選ぶと、本文の掲載箇所へ移動します。</div><div class="sourceGrid"></div>',true)
 const grid=content.querySelector('.sourceGrid')
 const observer=new IntersectionObserver(entries=>{
   for(const {target,isIntersecting} of entries){
     if(!isIntersecting)continue
     observer.unobserve(target)
     load(target,list[+target.dataset.index])
   }
 },{root:modal,rootMargin:'200px'})
 async function load(tile,f){
   try{
     const art=f.src?f:(await originals.get(f.p)).get(f.key)
     if(!art)throw Error('no crop')
     if(!tile.isConnected||currentBook!==custom)return
     const img=new Image()
     img.alt=f.title+'　原文PDF p. '+f.p;img.src=art.src;img.decoding='async'
     tile.querySelector('.thumbFrame').replaceChildren(img)
     if(art.whole)tile.querySelector('.thumbNo').textContent='原文ページ　p. '+f.p
   }catch{
     tile.querySelector('.thumbFrame').innerHTML='@file-image@<small>本文で原文を確認</small>'
   }
 }
 list.forEach((f,i)=>{
   const table=f.table||tables.lookup(f.key)
   const tile=document.createElement('div')
   tile.className='sourceTile';tile.dataset.index=i
   tile.innerHTML='<button class="thumbGo" aria-label="'+esc(f.title)+'の掲載箇所へ　p. '+f.p+'"><span class="thumbFrame"><small>読み込み中…</small></span><span class="thumbLaunch">@arrow-up-right@ 本文へ</span></button><div class="thumbFoot"><b>'+esc(f.title)+'</b><span class="thumbNo">p. '+f.p+'</span>'+(table?'':figureReader.button(f.key,f.title))+'</div>'
   tile.querySelector('.thumbGo').onclick=()=>{
     if(currentBook!==custom)return
     const dest=$(currentBook?'cap'+f.key:'fig'+f.embedded)
     if(!dest)return sourcePage(f.p)
     moveTo(dest)
     dest.tabIndex=-1
     dest.focus({preventScroll:true})
   }
   grid.append(tile)
   observer.observe(tile)
 })
 const watch=new MutationObserver(()=>{if(!grid.isConnected){observer.disconnect();watch.disconnect()}})
 watch.observe(content,{childList:true})
}
function fromPDF(n){
 const i=rows.findIndex(r=>r.p===n||r.p<n&&r.end>=n)
 if(i>=0)return jump(i)
 const f=[...[...customFigs.values()].flat(),...tables.list()].find(f=>f.p===n)
 const dest=f&&$('cap'+f.key)
 if(dest)return moveTo(dest)
 modal.close()
 sheets.show(4)
 sheets.jump(n)
}

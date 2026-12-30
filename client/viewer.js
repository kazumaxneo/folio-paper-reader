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
if(custom.demo)return jump(rows.findIndex(r=>r.p===n))
const total=custom.count
n=Math.min(total,Math.max(1,Math.floor(n)||1))
const token=++viewerNo
popup('原文PDF',`<div class="dialogrow"><button class="square" onclick="sourcePage(${n-1},${zoom})" title="前のページ" ${n===1?'disabled':''}>@chevron-left@</button><input aria-label="ページ" type="number" min="1" max="${total}" value="${n}" onchange="sourcePage(+this.value,${zoom})"> / ${total}<button class="square" title="次のページ" onclick="sourcePage(${n+1},${zoom})" ${n===total?'disabled':''}>@chevron-right@</button><span class="vline"></span><button class="square" title="縮小" onclick="sourcePage(${n},${zoom-.25})" ${zoom<=.5?'disabled':''}>@minus@</button> ${zoom*100}% <button class="square" title="拡大" onclick="sourcePage(${n},${zoom+.25})" ${zoom>=3?'disabled':''}>@plus@</button><button class="smallAction" onclick="fromPDF(${n})">本文へ @arrow-right@</button></div><div class="viewArea" id="pdfView">PDFを読み込み中…</div>`,true)
let area=$('pdfView')
;(async()=>{
try{
pdfDoc??=openDoc(custom.bytes)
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
function fromPDF(n){const i=rows.findIndex(r=>r.p===n||r.p<n&&r.end>=n);if(i>=0)jump(i)}

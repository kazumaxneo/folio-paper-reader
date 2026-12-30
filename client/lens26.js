const magnifier=(()=>{
 let plate
 function shell(inner,extra=''){
   return '<div class="lensBox">'+inner+extra+'<button type="button" class="useLens" title="拡大鏡" aria-label="拡大鏡" aria-pressed="false" onclick="magnifier.toggle(this)">@scan-search@</button><span class="detailLens" hidden></span></div>'
 }
 function toggle(btn){
   const box=btn.parentElement,on=btn.getAttribute('aria-pressed')!=='true'
   btn.setAttribute('aria-pressed',String(on));box.classList.toggle('studying',on)
   box.querySelector('.detailLens').hidden=!on
   if(on)move(box)
 }
 function move(box,e){
   const img=box.querySelector('img'),lens=box.querySelector('.detailLens')
   if(!img.naturalWidth)return
   const r=img.getBoundingClientRect(),out=box.getBoundingClientRect()
   const scale=Math.min(r.width/img.naturalWidth,r.height/img.naturalHeight)
   const w=img.naturalWidth*scale,h=img.naturalHeight*scale
   const dx=r.x+(r.width-w)*.5,dy=r.y+(r.height-h)*.5
   const x=e?e.clientX-dx:w*.5,y=e?e.clientY-dy:h*.5
   if(x<0||x>w||y<0||y>h){lens.hidden=true;return}
   lens.hidden=false
   const z=2.45
   Object.assign(lens.style,{left:(dx-out.x+x)+'px',top:(dy-out.y+y)+'px',backgroundImage:'url("'+img.src+'")',backgroundSize:(w*z)+'px '+(h*z)+'px',backgroundPosition:(lens.clientWidth/2-x*z)+'px '+(lens.clientHeight/2-y*z)+'px'})
 }
 for(const ev of ['pointermove','pointerdown','click'])document.addEventListener(ev,e=>{
   const root=e.target.closest('.lensBox.studying')
   if(!root||e.target.closest('.useLens,.diagramPoint,.pinDot'))return
   if(ev==='click'){e.preventDefault();e.stopPropagation()}
   move(root,e)
 },true)
 document.addEventListener('pointerout',e=>{
   const root=e.target.closest('.lensBox.studying')
   if(root&&!root.contains(e.relatedTarget))root.querySelector('.detailLens').hidden=true
 })
 return {toggle,shell}
})()

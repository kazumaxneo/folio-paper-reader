// Lumen interaction layer. All percentages are supplied by the actual job trackers.
const lumen=(()=>{
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 const night=()=>[2,5,9,10,11].includes(+document.body.dataset.d)
 const modes=$('modes')
 function align(){
   const selected=modes.querySelector('[aria-pressed=true]')
   if(!selected||!selected.offsetWidth)return
   modes.style.setProperty('--pill-x',selected.offsetLeft+'px')
   modes.style.setProperty('--pill-w',selected.offsetWidth+'px')
   modes.style.setProperty('--pill-y',selected.offsetTop+'px')
   modes.style.setProperty('--pill-h',selected.offsetHeight+'px')
   modes.classList.add('positioned')
 }
 function sync(){
   const label=night()?'昼の配色に切り替え':'夜の配色に切り替え'
   const btn=$('changeLight')
   if(btn){btn.title=label;btn.setAttribute('aria-label',label);btn.innerHTML=night()?'@sun@':'@moon@'}
 }
 function ripple(target,action){
   if(reduced.matches||!document.startViewTransition||document.hidden||modal.open)return action()
   const rect=target.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2
   const radius=Math.hypot(Math.max(innerWidth-x,x),Math.max(innerHeight-y,y))
   const transition=document.startViewTransition(action)
   transition.ready.then(()=>document.documentElement.animate({clipPath:['circle(0px at '+x+'px '+y+'px)','circle('+radius+'px at '+x+'px '+y+'px)']},{duration:560,easing:'cubic-bezier(.34,0,.18,1)',pseudoElement:'::view-transition-new(root)'})).catch(()=>{})
 }
 function init(){
   const btn=document.createElement('button')
   btn.className='square';btn.id='changeLight'
   $('designOpen').after(btn)
   btn.onclick=()=>ripple(btn,()=>{
     const isNight=night()
     store(isNight?'folio.night':'folio.day',+document.body.dataset.d)
     const other=get(isNight?'folio.day':'folio.night',isNight?0:2)
     pref.auto=false;pref.d=looks[other]?other:(isNight?0:2);apply()
   })
   for(const dot of document.querySelectorAll('[data-quick-design]')){
     dot.onclick=()=>ripple(dot,()=>setLook(+dot.dataset.quickDesign))
   }
   sync()
   new ResizeObserver(align).observe(modes)
   new MutationObserver(align).observe(modes,{childList:true})
   new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['data-d']})
   document.fonts?.ready.then(align)
   const rail=document.createElement('div');rail.className='readingRail';rail.setAttribute('aria-hidden','true')
   const toolbar=document.querySelector('main header')
   toolbar.append(rail)
   const sizeHeader=()=>toolbar.parentElement.style.setProperty('--barHeight',toolbar.offsetHeight+'px')
   new ResizeObserver(sizeHeader).observe(toolbar)
   sizeHeader()
   // Page height changes when the PDF plates and translations finish loading.
   new ResizeObserver(()=>requestAnimationFrame(progress)).observe(page)
   const fill=()=>rail.style.transform='scaleX('+(parseFloat($('progress').style.width||0)/100)+')'
   new MutationObserver(fill).observe($('progress'),{attributes:true,attributeFilter:['style']})
   const AI=document.querySelector('#desk')
   for(const panel of [$('libraryPane'),AI]){
     new MutationObserver(()=>{
       if(!panel.hidden&&!reduced.matches&&!document.body.dataset.resizing)panel.animate([{opacity:.3,translate:(panel===AI?'14px':'-14px')+' 0'},{opacity:1,translate:'0 0'}],{duration:260,easing:'cubic-bezier(.2,.8,.2,1)'})
     }).observe(panel,{attributes:true,attributeFilter:['hidden']})
   }
 }
 function turn(){
   if(reduced.matches)return
   page.animate([{opacity:.74,translate:'0 4px'},{opacity:1,translate:'0 0'}],{duration:245,easing:'cubic-bezier(.18,.8,.3,1)'})
 }
 return {init,turn}
})()

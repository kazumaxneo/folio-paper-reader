// A second native dialog lets readers return to the same spot, including an
// open gallery or atlas, without re-rendering the document or interrupting jobs.
const figureReader=(()=>{
 let active=null,lightOverride
 const reduced=matchMedia('(prefers-reduced-motion:reduce)')
 const names={ja:'日本語',en:'EN',zh:'中文',ko:'한국어',fr:'FR',de:'DE',es:'ES',pt:'PT',it:'IT',und:'原文'}
 const button=(key,title)=>'<button class="figureEntry" aria-label="'+esc(title+'を詳しく見る')+'" onclick="figureReader.open(\''+key+'\')">@gallery-horizontal@ 図を読む</button>'
 function list(){
   return [...customFigs.values()].flat().sort((a,b)=>a.p-b.p||a.i-b.i)
 }
 function open(key){
   const figures=list(),book=custom
   let index=figures.findIndex(f=>f.key===key)
   if(index<0||active?.dialog.open)return
   const dialog=document.createElement('dialog'),host=document.createElement('div')
   dialog.id='figureReader';dialog.setAttribute('aria-label','図を読む')
   const root=host.attachShadow({mode:'open'})
   root.innerHTML=figureLayout
   const $=id=>root.getElementById(id)
   const el=s=>root.querySelector(s)
   const current=()=>figures[index]
   const screen=el('.screen'),art=$('art'),paper=$('paper'),copy=$('copy'),tabs=$('panels')
   dialog.append(host);document.body.append(dialog)
   let img,model,part=0,language=mode===2?'original':'translated',touch,swiped=0,seq=0
   function theme(light){
     screen.classList.toggle('light',light)
     $('theme').setAttribute('aria-label',light?'暗い配色に切り替え':'明るい配色に切り替え')
     dialog.style.background=light?'#f9f6ed':'#10171d'
   }
   theme(lightOverride??![2,5,9,10,11].includes(Number(document.body.dataset.d)))
   $('theme').onclick=()=>theme(lightOverride=!screen.classList.contains('light'))
   $('dismiss').onclick=()=>dialog.close()
   dialog.onclose=()=>{if(active?.dialog===dialog)active=null;seq++;dialog.remove()}
   $('pdf').onclick=()=>{
     const p=current().p
     dialog.close()
     sourcePage(p)
   }
   function focus(rect){
     if(!img)return
     const {w:W,h:H}=img,[x,y,w,h]=rect||[0,0,W,H]
     // Spread wide panels on a portrait page across the available column.
     // The bitmap retains its original aspect ratio throughout the transition.
     const V=rect?Math.max(W,Math.min(1.36,w/h)*H):W
     el('.stack').style.setProperty('--ratio',V/H)
     const scale=rect?Math.min(V/(w+6),H/(h+6)):1
     const dx=(V-w*scale)/2-x*scale,dy=(H-h*scale)/2-y*scale
     art.style.transform='translate('+100*dx/W+'%,'+100*dy/H+'%) scale('+scale+')'
     const box=$('focus')
     box.classList.remove('on')
     box.style.inset=[(H-h*scale)/H*50,(V-w*scale)/V*50].map(v=>'max(0px, calc('+v+'% - 4px))').join(' ')
     if(rect){void box.offsetWidth;box.classList.add('on')}
     paper.onpointerleave()
   }
   function render(n,animate=true){
     if(!model)return
     const {cards,guide,from,to}=model,count=cards.length
     const changed=part!==(n+count)%count
     part=(n+count)%count
     const card=cards[part],translated=!!card.translated&&language==='translated'
     const info=translated?card.translated:card.original,lang=translated?to:from
     copy.lang=lang
     copy.classList.toggle('long',!guide&&(info.body.length>220||info.title.length>42))
     $('eyebrow').textContent=part?'PANEL '+card.label.toUpperCase():'OVERVIEW'
     $('title').textContent=guide&&!part?info.title.replace('から読む、','から読む\n'):info.title
     $('legend').innerHTML=scholar.inline(info.body)
     $('kind').textContent=guide&&!part?(translated?'図の読み方':'Reading guide'):translated?(info.full?'図注の翻訳（全体）':'図注の翻訳'):(info.full?'原文の図注（全体）':'原文の図注')
     $('note').textContent=info.note||(part&&!card.rect?'パネルの位置を特定できないため、原図全体を表示しています。':'')
     $('num').textContent=fmt(part+1);$('total').textContent='/　'+fmt(count)
     $('nextText').textContent=part===count-1?'全体に戻る':'パネル '+cards[part+1].label
     tabs.style.setProperty('--pos',part)
     tabs.querySelectorAll('button').forEach((b,k)=>b.setAttribute('aria-pressed',part===k))
     $('translated').setAttribute('aria-pressed',translated)
     $('original').setAttribute('aria-pressed',!translated)
     focus(card.rect)
     if(animate&&(changed||dialog.scrollTop>0))dialog.scrollTop=0
     if(animate&&!reduced.matches){
       copy.getAnimations().forEach(a=>a.cancel())
       copy.animate([{opacity:.15,transform:'translateY(9px)'},{opacity:1,transform:'none'}],{duration:340,easing:'ease-out'})
     }
   }
   function prepareModel(reset){
     const f=current()
     model=figurePanels.create(f,img)
     const {cards,guide,from,to}=model
     el('.lang').hidden=!cards[0].translated
     $('translated').textContent=names[to]||'訳文'
     $('original').textContent=names[from]||'原文'
     $('citation').textContent=book?typeset.documentTitle():rows[0].e
     $('credit').hidden=!guide
     $('source').textContent=guide?'':(f.captionPage&&f.captionPage!==f.p?'図注 p. '+f.captionPage+'　·　':'')+'原図 p. '+f.p
     tabs.hidden=el('.pager').hidden=cards.length<2
     tabs.style.setProperty('--count',cards.length)
     tabs.classList.toggle('many',cards.length>6)
     tabs.replaceChildren($('marker'))
     cards.forEach((card,i)=>{
       const b=document.createElement('button')
       b.className='tab';b.textContent=card.label
       b.setAttribute('aria-label',i?'パネル '+card.label:'図の全体')
       b.onclick=()=>render(i)
       tabs.append(b)
     })
     render(reset?0:part,false)
   }
   async function show(i){
     const token=++seq
     index=(i+figures.length)%figures.length
     const f=current()
     model=null;img=null;part=0
     dialog.scrollTop=0
     $('figLabel').textContent=(f.ext?'EXT. FIG. ':'FIGURE ')+f.n
     $('pageno').textContent='原図　p. '+f.p
     $('pdf').firstElementChild.textContent='PDF　p. '+f.p+' を開く'
     $('backFig').hidden=$('forwardFig').hidden=figures.length<2
     $('status').hidden=false;$('status').textContent='原図を読み込み中…'
     el('.stack').hidden=$('expand').hidden=el('article').hidden=el('.lang').hidden=tabs.hidden=el('footer').hidden=true
     let image
     try{
       image=book?(await originals.get(f.p)).get(f.key):{src:f.src,w:f.w,h:f.height}
       if(image){
         const preload=new Image();preload.src=image.src
         await preload.decode()
       }
     }catch{image=null}
     if(seq!==token||!dialog.open||custom!==book)return
     el('article').hidden=el('footer').hidden=false
     if(image){
       img=image
       art.src=img.src;art.alt=f.title+'　PDF p. '+f.p
       art.style.transition='none';art.style.transform='none'
       el('.stack').style.setProperty('--ratio',img.w/img.h)
       el('.stack').hidden=$('expand').hidden=false
       $('status').hidden=true
       void art.offsetWidth;art.style.removeProperty('transition')
       if(image.whole)$('pageno').textContent='原文ページ　p. '+f.p
     }else{
       $('status').textContent='原図の切り出しができませんでした。'
       const link=document.createElement('button')
       link.textContent='原文PDFを開く　p. '+f.p+' ↗'
       link.onclick=$('pdf').onclick
       $('status').append(link)
     }
     prepareModel(true)
   }
   function advance(d){
     if(model?.cards.length>1)render(part+d)
     else if(figures.length>1)show(index+d)
   }
   $('prev').onclick=()=>advance(-1);$('next').onclick=()=>advance(1)
   $('backFig').onclick=()=>show(index-1);$('forwardFig').onclick=()=>show(index+1)
   $('original').onclick=()=>{language='original';render(part)}
   $('translated').onclick=()=>{language='translated';render(part)}
   dialog.onkeydown=e=>{
     e.stopPropagation()
     if($('dialog').open||e.altKey||e.ctrlKey||e.metaKey)return
     if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
       e.preventDefault()
       advance(e.key==='ArrowRight'?1:-1)
       if(tabs.contains(root.activeElement))tabs.querySelector('[aria-pressed=true]')?.focus({preventScroll:true})
     }
   }
   paper.onpointermove=e=>{
     if(reduced.matches||e.pointerType!=='mouse'||part)return
     const r=paper.getBoundingClientRect()
     paper.style.setProperty('--rx',((.5-(e.clientY-r.y)/r.height)*2.6)+'deg')
     paper.style.setProperty('--ry',(((e.clientX-r.x)/r.width-.5)*3.1)+'deg')
   }
   paper.onpointerleave=()=>{paper.style.removeProperty('--rx');paper.style.removeProperty('--ry')}
   paper.ontouchstart=e=>{touch=e.touches.length===1?e.touches[0]:null}
   paper.ontouchcancel=()=>{touch=null}
   paper.ontouchend=e=>{
     if(!touch)return
     const d=touch.clientX-e.changedTouches[0].clientX,v=touch.clientY-e.changedTouches[0].clientY
     if(Math.abs(d)>40&&Math.abs(d)>1.4*Math.abs(v)){advance(d>0?1:-1);swiped=Date.now()}
     touch=null
   }
   const large=$('large')
   $('expand').onclick=paper.onclick=()=>{
     if(!img||Date.now()-swiped<400)return
     large.classList.remove('zoom');$('zoom').textContent='さらに拡大'
     $('bigTitle').textContent=current().title+'　原図'
     large.firstElementChild.src=art.src;large.firstElementChild.alt=art.alt
     $('dialog').showModal()
   }
   $('close').onclick=()=>$('dialog').close()
   $('zoom').onclick=()=>{
     const big=large.classList.toggle('zoom')
     $('zoom').textContent=big?'全体を表示':'さらに拡大'
     if(big){
       const {w:W,h:H}=img,[x,y,w,h]=model.cards[part].rect||[0,0,W,H]
       large.scrollLeft=large.scrollWidth*(x+w/2)/W-large.clientWidth/2
       large.scrollTop=large.scrollHeight*(y+h/2)/H-large.clientHeight/2
     }
   }
   active={dialog,refresh:i=>{
     const f=current()
     if(model&&!model.guide&&book&&i>=f.i&&i<=(plates29.captionEnd(f.i)??f.i))prepareModel(false)
   }}
   dialog.showModal()
   show(index)
 }
 return {button,open,updated:i=>active?.refresh(i)}
})()

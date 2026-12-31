// A second native dialog lets readers return to the same spot, including an
// open gallery or atlas, without re-rendering the document or interrupting jobs.
const figureReader=(()=>{
 let active=null,lightOverride
 const reduced=matchMedia('(prefers-reduced-motion:reduce)')
 const names={ja:'日本語',en:'EN',zh:'中文',ko:'한국어',fr:'FR',de:'DE',es:'ES',pt:'PT',it:'IT',und:'原文'}
 const isTable=key=>!!tables.lookup(key.split('--')[0])
 function button(key,title,generated=false){
   const text=isTable(key)?'表を読む':'図を読む'
   return '<button type="button" class="figureEntry" aria-label="'+esc(text+'　'+title)+'" onclick="figureReader.open(\''+key+'\','+generated+')">@gallery-horizontal@ '+text+'</button>'
 }
 // Other illustrations (abstract, summary or selection) have no original
 // panel coordinates. Label the accompanying text as the paper's context.
 function excerpt(f){
   const s=artSlots.get(f.key)||f
   const text=(s.refs?.[0]?.text||s.body||(s.topic&&introSources.find(r=>r.i===s.first)?.text)||'').trim()
   const parts=Array.from(new Intl.Segmenter('ja',{granularity:'sentence'}).segment(text),x=>x.segment)
   let body=''
   for(const line of parts){if(body&&body.length+line.length>540)break;body+=line}
   if(body.length>700)body=body.slice(0,700)+'…'
   return {from:/[ぁ-んァ-ン一-龠]/u.test(body)?'ja':'en',cards:[{original:{
     title:s.question||s.topic||s.title,body,kind:'関連する本文の抜粋'
   }}]}
 }
 function open(key,generated=false){
   const book=custom,base=key.split('--')[0],table=isTable(key)
   const figures=(table?tables.list():[...customFigs.values()].flat()).sort((a,b)=>a.p-b.p||a.i-b.i)
   let index=figures.findIndex(f=>f.key===base)
   if(generated&&index<0&&artSlots.has(key)){
     figures.splice(0,figures.length,{...artSlots.get(key),key,standalone:true})
     index=0
   }
   if(index<0||active?.dialog.open)return
   const dialog=document.createElement('dialog'),host=document.createElement('div')
   const heading=table?'表を読む':'図を読む',original=table?'原表':'原図'
   dialog.id='figureReader';dialog.setAttribute('aria-label',heading)
   const root=host.attachShadow({mode:'open'})
   root.innerHTML=figureLayout
   const $=id=>root.getElementById(id)
   const el=s=>root.querySelector(s)
   const current=()=>figures[index]
   const screen=el('.screen'),art=$('art'),paper=$('paper'),copy=$('copy'),tabs=$('panels')
   const editions=$('editions'),spot=$('tableSpot'),pick=$('tablePick')
   el('.brand span').textContent=heading
   screen.classList.toggle('isTable',table)
   if(table){
     $('backFig').setAttribute('aria-label','前の表');$('forwardFig').setAttribute('aria-label','次の表')
     tabs.setAttribute('aria-label','表の読み方を選択')
   }
   dialog.append(host);document.body.append(dialog)
   let selectedArt='',position=0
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
   function highlight(card,info){
     pick.hidden=spot.hidden=!card.axis
     paper.classList.toggle('selectLine',!!card.axis)
     paper.setAttribute('aria-label',card.axis?'原表の'+(card.axis==='row'?'行':'列')+'を選択':(selectedArt?'生成図':original)+'を拡大')
     if(!card.axis)return
     const [x,y,w,h]=info.area,W=img.w,H=img.h
     spot.className=card.axis
     paper.style.setProperty('--arrow',100*(card.axis==='row'?(y+h/2)/H:(x+w/2)/W)+'%')
     spot.style.inset=[y/H,(W-x-w)/W,(H-y-h)/H,x/W].map(v=>Math.max(0,v)*100+'%').join(' ')
     const unit=card.axis==='row'?'行':'列'
     pick.setAttribute('aria-label',unit+'を選択')
     if(pick.dataset.axis!==card.axis){
       pick.dataset.axis=card.axis
       pick.replaceChildren(...card.choices.map((c,i)=>new Option(fmt(i+1)+'　'+c.title.slice(0,50),i)))
     }
     pick.value=position
     pick.onchange=()=>{position=Number(pick.value);render(part,false)}
   }
   function render(n,animate=true){
     if(!model)return
     const {cards,from,to}=model,count=cards.length
     const changed=part!==(n+count)%count
     if(changed)position=0
     part=(n+count)%count
     const card=cards[part],translated=!!card.translated&&language==='translated'
     const info=card.choices?.[position]||(translated?card.translated:card.original),lang=translated?to:from
     copy.lang=lang
     copy.classList.toggle('long',info.body.length>220||info.title.length>42)
     $('eyebrow').textContent=selectedArt?'GENERATED':card.axis?(card.axis==='row'?'ROW':'COLUMN'):part?'PANEL '+card.label.toUpperCase():'OVERVIEW'
     $('title').textContent=info.title
     if(table)$('legend').textContent=info.body
     else $('legend').innerHTML=scholar.inline(info.body)
     $('kind').textContent=info.kind||(translated?(info.full?'図注の翻訳（全体）':'図注の翻訳'):(info.full?'原文の図注（全体）':'原文の図注'))
     $('note').textContent=info.note||(selectedArt&&!current().standalone?'「原図」に切り替えると、出典の図を確認できます。':part&&!card.rect?'パネルの位置を特定できないため、原図全体を表示しています。':'')
     const total=card.choices?.length||count,at=card.axis?position:part
     $('num').textContent=fmt(at+1);$('total').textContent='/　'+fmt(total)
     el('.pager').hidden=total<2
     const step=card.axis==='row'?'行':'列'
     $('prev').setAttribute('aria-label',card.axis?'前の'+step:table?'前の表示':'前のパネル')
     $('nextText').textContent=card.axis?'次の'+step:table?'行を読む':part===count-1?'全体に戻る':'パネル '+cards[part+1].label
     tabs.style.setProperty('--pos',part)
     tabs.querySelectorAll('button').forEach((b,k)=>b.setAttribute('aria-pressed',part===k))
     $('translated').setAttribute('aria-pressed',translated)
     $('original').setAttribute('aria-pressed',!translated)
     focus(card.rect)
     highlight(card,info)
     if(animate&&(changed||dialog.scrollTop>0))dialog.scrollTop=0
     if(animate&&!reduced.matches){
       copy.getAnimations().forEach(a=>a.cancel())
       copy.animate([{opacity:.15,transform:'translateY(9px)'},{opacity:1,transform:'none'}],{duration:340,easing:'ease-out'})
     }
   }
   function prepareModel(reset){
     const f=current()
     model=table?(selectedArt?tableReader.generated(f,selectedArt):tableReader.create(f,img)):
       f.standalone?excerpt(f):figurePanels.create(f,selectedArt?null:img)
     // The generated layout need not match the original panel boundaries.
     if(selectedArt)model.cards=model.cards.slice(0,1)
     const {cards,from,to}=model
     el('.lang').hidden=!cards[0].translated
     $('translated').textContent=names[to]||'訳文'
     $('original').textContent=names[from]||'原文'
     $('citation').textContent=book?typeset.documentTitle():rows[0].e
     $('source').textContent=(selectedArt?'AI生成図　·　':'')+(f.captionPage&&f.captionPage!==f.p?'図注 p. '+f.captionPage+'　·　':'')+(f.standalone?'出典':original)+' p. '+f.p
     tabs.hidden=el('.pager').hidden=cards.length<2
     tabs.style.setProperty('--count',cards.length)
     tabs.classList.toggle('many',cards.length>6)
     tabs.replaceChildren($('marker'))
     cards.forEach((card,i)=>{
       const b=document.createElement('button')
       b.className='tab';b.textContent=card.label
       b.setAttribute('aria-label',table?card.label:i?'パネル '+card.label:'図の全体')
       b.onclick=()=>render(i)
       tabs.append(b)
     })
     render(reset?0:part,false)
   }
   function switcher(f,arts,variant){
     const options=f.standalone?arts:[{key:'',title:original},...arts]
     editions.hidden=options.length<2
     editions.replaceChildren(...options.map(item=>{
       const b=document.createElement('button')
       b.textContent=item.title
       b.setAttribute('aria-pressed',String(item.key===variant))
       b.onclick=()=>{
         if(b.getAttribute('aria-pressed')==='true')return
         show(index,item.key)
         editions.querySelector('[aria-pressed=true]')?.focus({preventScroll:true})
       }
       return b
     }))
   }
   async function show(i,variant=''){
     const token=++seq
     index=(i+figures.length)%figures.length
     const f=current()
     const versions=drawingVersions(f.key)
     const chosen=versions.find(v=>v.key===variant)||(f.standalone?versions[0]:null)
     selectedArt=chosen?.style||''
     switcher(f,versions,chosen?.key||'')
     model=null;img=null;part=position=0
     delete pick.dataset.axis
     spot.hidden=pick.hidden=true
     dialog.scrollTop=0
     $('figLabel').textContent=table?f.title.replace(/^表\s*/,'TABLE '):f.standalone?(f.summarySize?'SUMMARY '+(f.summaryIndex+1):'GUIDE'):(f.ext?'EXT. FIG. ':'FIGURE ')+f.n
     $('pageno').textContent=(chosen?'生成図 · '+chosen.title:original)+'　p. '+f.p
     $('pdf').firstElementChild.textContent='PDF　p. '+f.p+' を開く'
     $('backFig').hidden=$('forwardFig').hidden=figures.length<2
     $('status').hidden=false;$('status').textContent=(chosen?'生成図':original)+'を読み込み中…'
     el('.stack').hidden=$('expand').hidden=el('article').hidden=el('.lang').hidden=tabs.hidden=el('footer').hidden=true
     let image
     try{
       image=chosen?{src:artURLs.get(chosen.key)}:book?(await originals.get(f.p)).get(f.key):{src:f.src,w:f.w,h:f.height}
       if(image){
         const preload=new Image();preload.src=image.src
         await preload.decode()
         if(chosen){image.w=preload.naturalWidth;image.h=preload.naturalHeight}
       }
     }catch{image=null}
     if(seq!==token||!dialog.open||custom!==book)return
     el('article').hidden=el('footer').hidden=false
     if(image){
       img=image
       art.src=img.src;art.alt=f.title+(chosen?'　生成図 · '+chosen.title:'')+'　PDF p. '+f.p
       art.style.transition='none';art.style.transform='none'
       el('.stack').style.setProperty('--ratio',img.w/img.h)
       el('.stack').hidden=$('expand').hidden=false
       $('status').hidden=true
       void art.offsetWidth;art.style.removeProperty('transition')
       if(image.whole)$('pageno').textContent='原文ページ　p. '+f.p
     }else{
       $('status').textContent=(chosen?'生成図':original)+'を読み込めませんでした。'
       const link=document.createElement('button')
       link.textContent='原文PDFを開く　p. '+f.p+' ↗'
       link.onclick=$('pdf').onclick
       $('status').append(link)
     }
     prepareModel(true)
   }
   function advance(d){
     const size=model?.cards[part].choices?.length
     if(size){position=(position+d+size)%size;render(part)}
     else if(model?.cards.length>1)render(part+d)
     else if(figures.length>1)show(index+d)
   }
   $('prev').onclick=()=>advance(-1);$('next').onclick=()=>advance(1)
   $('backFig').onclick=()=>show(index-1);$('forwardFig').onclick=()=>show(index+1)
   $('original').onclick=()=>{language='original';render(part)}
   $('translated').onclick=()=>{language='translated';render(part)}
   dialog.onkeydown=e=>{
     e.stopPropagation()
     if($('dialog').open||e.altKey||e.ctrlKey||e.metaKey||root.activeElement===pick)return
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
   paper.onclick=e=>{
     if(!img||Date.now()-swiped<400)return
     const card=model.cards[part]
     if(!card.axis||!e.detail)return $('expand').click()
     const box=$('frame').getBoundingClientRect(),row=card.axis==='row'
     const point=row?(e.clientY-box.top)*img.h/box.height:(e.clientX-box.left)*img.w/box.width
     const target=card.choices.findIndex(c=>{
       const k=row?1:0
       return point>=c.area[k]&&point<=c.area[k]+c.area[k+2]
     })
     if(target>=0){position=target;render(part,false)}
   }
   $('expand').onclick=()=>{
     if(!img||Date.now()-swiped<400)return
     large.classList.remove('zoom');$('zoom').textContent='さらに拡大'
     $('bigTitle').textContent=current().title+'　'+(selectedArt?styleTitle(selectedArt):original)
     $('dialog').setAttribute('aria-label',$('bigTitle').textContent+'を拡大')
     large.firstElementChild.src=art.src;large.firstElementChild.alt=art.alt
     $('dialog').showModal()
   }
   $('close').onclick=()=>$('dialog').close()
   $('zoom').onclick=()=>{
     const big=large.classList.toggle('zoom')
     $('zoom').textContent=big?'全体を表示':'さらに拡大'
     if(big){
       const {w:W,h:H}=img,card=model.cards[part],[x,y,w,h]=card.choices?.[position]?.area||card.rect||[0,0,W,H]
       large.scrollLeft=large.scrollWidth*(x+w/2)/W-large.clientWidth/2
       large.scrollTop=large.scrollHeight*(y+h/2)/H-large.clientHeight/2
     }
   }
   active={dialog,artwork:()=>{
     const f=current(),arts=drawingVersions(f.key)
     switcher(f,arts,arts.find(v=>v.style===selectedArt)?.key||'')
   },refresh:i=>{
     const f=current()
     if(model&&!table&&!f.standalone&&book&&i>=f.i&&i<=(plates29.captionEnd(f.i)??f.i))prepareModel(false)
   }}
   dialog.showModal()
   show(index,generated?key:'')
 }
 return {button,open,updated:i=>active?.refresh(i),artwork:()=>active?.artwork()}
})()

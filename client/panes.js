// The navigation and AI panels own their widths independently of the reading theme.
const panes=(()=>{
 const body=document.body, nav=$('libraryPane')
 const leftToggle=$('toggleLeft'),rightToggle=$('toggleRight'),focusButton=$('focus')
 const key='folio.panes',saved=get(key,{})||{}
 const desired={left:valid(saved.left),right:valid(saved.right),hidden:saved.hidden===true}
 const narrow=matchMedia('(max-width:900px)'),phone=matchMedia('(max-width:739px)')
 const grips={},limits={}
 let focus=null,drag=null,frame=0
 function valid(n){return Number.isFinite(n)&&n>0?Math.round(n):null}
 function clamp(n,min,max){return Math.min(max,Math.max(min,n))}
 function save(){store(key,desired)}
 function visibleLeft(){return !focus&&(narrow.matches?body.classList.contains('open'):!desired.hidden)}
 function label(el,txt){if(!el)return;el.title=txt;el.setAttribute('aria-label',txt)}
 function updateLeft(){
  const on=visibleLeft()
  if(!on&&nav.contains(document.activeElement))leftToggle.focus({preventScroll:true})
  nav.hidden=!on
  label(leftToggle,on?'サイドバーを隠す':'サイドバーを表示')
  leftToggle.setAttribute('aria-expanded',String(on))
 }
 function layout(){
  const w=document.documentElement.clientWidth||innerWidth
  const left=visibleLeft()&&!narrow.matches, right=!desk.hidden&&!phone.matches
  const pool=w-(narrow.matches?392:420)
  const leftMin=Math.min(205,w),rightMin=Math.min(265,w)
  const leftDefault=narrow.matches?Math.min(300,Math.floor(.84*w)):w<=1150?221:247
  const rightDefault=phone.matches?Math.min(395,w):clamp(Math.round(w*.29),350,450)
  const navMax=narrow.matches?Math.max(leftMin,w-40):pool-(right?rightMin:0)
  const aiMax=phone.matches?w:pool-(left?leftMin:0)
  let l=clamp(desired.left||leftDefault,leftMin,navMax)
  let r=clamp(desired.right||rightDefault,rightMin,aiMax)
  // Narrowing a window should not erase either preferred width.
  if(left&&right&&l+r>pool){
   if(drag?.which==='right')l=pool-r
   else r=pool-l
  }
  const leftMax=left&&right?pool-r:navMax
  const rightMax=left&&right?pool-l:aiMax
  body.style.setProperty('--side',l+'px')
  body.style.setProperty('--drawer',r+'px')
  body.style.setProperty('--leftOffset',(left?l:0)+'px')
  body.style.setProperty('--rightOffset',(right?r:0)+'px')
  for(const [which,min,max,now] of [['left',leftMin,leftMax,l],['right',rightMin,rightMax,r]]){
   const grip=grips[which]
   limits[which]={min,max,now}
   grip.setAttribute('aria-valuemin',min)
   grip.setAttribute('aria-valuemax',max)
   grip.setAttribute('aria-valuenow',now)
   grip.setAttribute('aria-valuetext',now+' ピクセル')
   grip.firstElementChild.textContent=now+' px'
  }
  body.classList.toggle('talk',!desk.hidden)
  updateLeft()
  label(rightToggle,desk.hidden?'AIパネルを表示':'AIパネルを隠す')
  rightToggle.setAttribute('aria-expanded',String(!desk.hidden))
  focusButton.setAttribute('aria-pressed',String(!!focus))
  label(focusButton,focus?'元のパネル表示に戻す（Esc）':'集中モード · 両方のパネルを隠す')
 }
 // Reflow can move a paragraph hundreds of lines in a long paper. Pin a text
 // position, or the visible block if the viewport starts on an illustration.
 function readingAnchor(){
  if(scrollY<90||!page.firstElementChild)return null
  const r=page.getBoundingClientRect(),x=r.left+r.width*.5,y=116
  const near=document.elementFromPoint(x,y)
  if(!near||!page.contains(near))return null
  const caret=document.caretRangeFromPoint?.(x,y)
  if(caret&&page.contains(caret.startContainer)&&caret.startContainer.nodeType===3&&caret.getClientRects().length){
   const top=caret.getBoundingClientRect().top
   if(Math.abs(top-y)<70)return ()=>caret.getBoundingClientRect().top-top
  }
  const block=near.closest('.unit,.paperPlate,.guide,figure,.atlas,.capGuide,.introDrawing,.subhead,.intro')
  if(!block)return null
  const top=block.getBoundingClientRect().top
  return ()=>block.getBoundingClientRect().top-top
 }
 function change(fn,delta=readingAnchor()){
  fn()
  layout()
  if(delta){const n=delta();if(Math.abs(n)>.5)scrollBy(0,n)}
  if(nodes.length)progress()
 }
 function presentAI(show){
  if(!show&&desk.contains(document.activeElement))rightToggle.focus({preventScroll:true})
  desk.hidden=!show
  if(show)body.classList.remove('open')
 }
 function mode(restore){
  focus=restore
  focusButton.innerHTML=focus?'@minimize@':'@maximize@'
 }
 function ai(show){
  if(!focus&&desk.hidden===!show)return
  change(()=>{mode(null);presentAI(show)})
 }
 function toggleSide(){
  change(()=>{
   const wasHidden=!visibleLeft()
   if(focus)mode(null)
   if(narrow.matches){
    if(!desk.hidden)presentAI(false)
    body.classList.toggle('open')
   }else{
    desired.hidden=!wasHidden
    save()
   }
  })
 }
 function concentrate(){
  change(()=>{
   if(focus){
    const state=focus
    mode(null)
    presentAI(state.ai)
    if(state.nav&&narrow.matches&&!state.ai)body.classList.add('open')
   }else{
    mode({ai:!desk.hidden,nav:visibleLeft()})
    body.classList.remove('open')
    presentAI(false)
   }
  })
 }
 function resizeTo(which,value,delta){
  const {min,max}=limits[which]
  change(()=>{desired[which]=value===null?null:clamp(Math.round(value),min,max)},delta)
 }
 function paint(){
  frame=0
  if(drag)resizeTo(drag.which,drag.target,drag.delta)
 }
 function finish(){
  if(!drag)return
  if(frame){cancelAnimationFrame(frame);paint()}
  const {which,pointer}=drag
  drag=null
  if(grips[which].hasPointerCapture(pointer))grips[which].releasePointerCapture(pointer)
  delete body.dataset.resizing
  save()
 }
 function install(which,panel,title){
  const g=grips[which]=document.createElement('div')
  const sign=which==='left'?1:-1
  g.id=which+'Grip';g.className='paneGrip';g.tabIndex=0
  g.setAttribute('role','separator');g.setAttribute('aria-orientation','vertical')
  g.setAttribute('aria-controls',panel.id);g.setAttribute('aria-label',title+'の幅')
  g.title=title+'の幅をドラッグか左右キーで調整 · ダブルクリックで既定幅に戻す'
  g.innerHTML='<span aria-hidden="true"></span>'
  panel.append(g)
  g.addEventListener('pointerdown',e=>{
   if(!e.isPrimary||e.button!==0||drag)return
   e.preventDefault()
   const width=limits[which].now
   drag={which,pointer:e.pointerId,x:e.clientX,width,target:width,delta:readingAnchor()}
   g.setPointerCapture(e.pointerId)
   body.dataset.resizing=which
  })
  g.addEventListener('pointermove',e=>{
   if(drag?.pointer!==e.pointerId||drag.which!==which)return
   drag.target=drag.width+sign*(e.clientX-drag.x)
   if(!frame)frame=requestAnimationFrame(paint)
  })
  for(const type of ['pointerup','pointercancel','lostpointercapture'])g.addEventListener(type,e=>{
   if(drag?.pointer===e.pointerId)finish()
  })
  g.ondblclick=()=>{resizeTo(which,null);save()}
  g.onkeydown=e=>{
   if(!['ArrowLeft','ArrowRight','Home','End','Enter'].includes(e.key))return
   e.preventDefault()
   const {min,max,now}=limits[which]
   const value=e.key==='Home'?min:e.key==='End'?max:e.key==='Enter'?null:
      now+(e.key==='ArrowRight'?1:-1)*sign*(e.shiftKey?40:10)
   resizeTo(which,value);save()
  }
 }
 function init(){
  body.classList.add('withPanes')
  install('left',nav,'サイドバー')
  install('right',desk,'AIパネル')
  label(nav.querySelector('.mini'),'サイドバーを隠す')
  label(desk.querySelector('.headAI button:last-child'),'AIパネルを隠す')
  // Document navigation also dismisses the mobile drawer via the "open" class.
  new MutationObserver(()=>{if(narrow.matches)updateLeft()}).observe(body,{attributeFilter:['class']})
  addEventListener('blur',finish)
  addEventListener('resize',()=>{
   finish()
   if(!narrow.matches)body.classList.remove('open')
   layout()
  })
  layout()
 }
 function escape(){
  if(focus)concentrate()
  else if(narrow.matches&&visibleLeft())toggleSide()
  else if(!desk.hidden)closeDesk()
 }
 return {init,toggleSide,ai,concentrate,escape}
})()
function initPanes(){panes.init()}
function side(){panes.toggleSide()}
function focusMode(){panes.concentrate()}
function toggleDesk(){desk.hidden?openDesk():closeDesk()}

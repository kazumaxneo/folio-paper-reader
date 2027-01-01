import React,{useLayoutEffect,useRef} from 'react'

const key='radar:column-widths'
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n))
const bounds={left:[176,480],right:[252,800]}

function readWidths(){
 try{
  const data=JSON.parse(localStorage.getItem(key))
  return Object.fromEntries(Object.keys(bounds).filter(k=>Number.isFinite(data?.[k])).map(k=>[k,data[k]]))
 }catch{return {}}
}

// Keep the saved desktop widths intact when the window temporarily gets smaller.
export function Columns(){
 const left=useRef(null),right=useRef(null)
 useLayoutEffect(()=>{
  const handles={left:left.current,right:right.current}
  const main=handles.left.parentElement
  let preferred=readWidths(),sizes={},drag=null
  function render(){
   const w=main.clientWidth
   if(w<900)return
   const defaults={left:clamp(Math.round(w*.17),192,272),right:clamp(Math.round(w*.32*2/3),268,400)}
   const budget=w-450
   for(const side of Object.keys(handles)){
    const [min,max]=bounds[side]
    sizes[side]=clamp(preferred[side]??defaults[side],min,max)
   }
   // If space is tight, shrink the automatic column first.
   for(const side of (preferred.right&&!preferred.left?['left','right']:['right','left'])){
    const excess=sizes.left+sizes.right-budget
    if(excess>0)sizes[side]=Math.max(bounds[side][0],sizes[side]-excess)
   }
   for(const [side,handle] of Object.entries(handles)){
    main.style.setProperty('--'+side+'-width',sizes[side]+'px')
    const other=side==='right'?'left':'right'
    handle.setAttribute('aria-valuemin',bounds[side][0])
    handle.setAttribute('aria-valuemax',Math.min(bounds[side][1],budget-sizes[other]))
    handle.setAttribute('aria-valuenow',sizes[side])
    handle.setAttribute('aria-valuetext',sizes[side]+' ピクセル')
   }
  }
  function save(){try{localStorage.setItem(key,JSON.stringify(preferred))}catch{}}
  function set(side,size){
   const el=handles[side]
   preferred[side]=clamp(Math.round(size),+el.getAttribute('aria-valuemin'),+el.getAttribute('aria-valuemax'))
   render()
  }
  const ctrl=new AbortController()
  for(const [side,el] of Object.entries(handles)){
   const on=(type,fn)=>el.addEventListener(type,fn,{signal:ctrl.signal})
   const direction=side==='left'?1:-1
   const reset=()=>{delete preferred[side];render();save()}
   on('dblclick',reset)
   on('pointerdown',e=>{
    if(e.button!==0||!e.isPrimary||drag)return
    el.setPointerCapture(e.pointerId)
    drag={x:e.clientX,width:sizes[side],saved:{...preferred},id:e.pointerId}
    main.dataset.resizing=side
   })
   on('pointermove',e=>{
    if(drag?.id!==e.pointerId)return
    set(side,drag.width+direction*(e.clientX-drag.x))
   })
   function finish(e){
    if(drag?.id!==e.pointerId)return
    if(e.type==='pointercancel'){preferred=drag.saved;render()}else save()
    drag=null
    delete main.dataset.resizing
   }
   on('lostpointercapture',finish)
   on('pointerup',finish)
   on('pointercancel',finish)
   on('keydown',e=>{
    if(e.key==='Enter'||e.key==='Home'){reset();e.preventDefault();return}
    if(!['ArrowLeft','ArrowRight'].includes(e.key))return
    e.preventDefault()
    set(side,sizes[side]+(e.key==='ArrowLeft'?-1:1)*direction*(e.shiftKey?32:8))
    save()
   })
  }
  render()
  const resize=new ResizeObserver(render)
  resize.observe(main)
  return ()=>{ctrl.abort();resize.disconnect()}
 },[])
 const attrs={className:'lib-divider',role:'separator','aria-orientation':'vertical',tabIndex:0,title:'ドラッグまたは左右キーで幅を調整。ダブルクリックかEnterで標準幅に戻す'}
 return <>
  <div {...attrs} ref={left} data-edge="left" aria-label="ライブラリの幅" aria-controls="library-navigation"/>
  <div {...attrs} ref={right} data-edge="right" aria-label="詳細欄の幅" aria-controls="paper-details"/>
 </>
}

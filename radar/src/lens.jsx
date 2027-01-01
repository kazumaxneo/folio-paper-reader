import React,{useLayoutEffect,useRef} from 'react'
import {stopped} from './liquid'

// One moving highlight per scroll surface. Interrupt a glide at its on-screen
// location so quick successive clicks keep the motion continuous.
export function Lens({target}){
 const lens=useRef(null),previous=useRef(null)
 useLayoutEffect(()=>{
  const el=lens.current, host=el.parentElement
  const active=host.querySelector(target)
  function cancel(){el.getAnimations().forEach(a=>a.cancel())}
  function position(animate){
   const from=el.getBoundingClientRect()
   const b=active?.getBoundingClientRect()
   if(!b?.width||!b.height){
    cancel()
    el.hidden=true
    previous.current=null
    return
   }
   const root=host.getBoundingClientRect()
   const x=b.left-root.left-host.clientLeft+host.scrollLeft
   const y=b.top-root.top-host.clientTop+host.scrollTop
   const old=previous.current
   if(old&&old.x===x&&old.y===y&&old.width===b.width&&old.height===b.height)return
   previous.current={x,y,width:b.width,height:b.height}
   cancel()
   el.hidden=false
   Object.assign(el.style,{left:x+'px',top:y+'px',width:b.width+'px',height:b.height+'px'})
   if(!animate||!old||!from.width||stopped()||matchMedia('(prefers-reduced-motion: reduce)').matches)return
   const dx=from.left-b.left+(from.width-b.width)/2,dy=from.top-b.top+(from.height-b.height)/2
   if(Math.abs(dy)>host.clientHeight||Math.abs(dx)>host.clientWidth)return
   const horizontal=Math.abs(dx)>Math.abs(dy)
   el.animate([
    {transform:'translate3d('+dx+'px,'+dy+'px,0) scale('+from.width/b.width+','+from.height/b.height+')'},
    {transform:'translate3d('+dx*.34+'px,'+dy*.34+'px,0) '+(horizontal?'scale(1.09,.96)':'scale(.99,1.12)'),offset:.38},
    {transform:'translate3d(0,0,0) scale(1,1)'}
   ],{duration:340,easing:'cubic-bezier(.28,.52,.23,1)'})
  }
  position(true)
  const resize=new ResizeObserver(()=>position(false))
  resize.observe(host)
  if(active)resize.observe(active)
  const motion=e=>{if(e.detail)cancel()}
  window.addEventListener('desk-motion',motion)
  return ()=>{resize.disconnect();window.removeEventListener('desk-motion',motion)}
 })
 return <span aria-hidden="true" className="lib-lens" ref={lens}/>
}

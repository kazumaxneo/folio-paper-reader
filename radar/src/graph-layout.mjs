// Geometry in graph coordinates. The camera and manual offsets are independent
// of the diagram, so a model response never resets a user's pan or drag.
export const pivot=':JSPaper:'
export const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v))
export const origin={x:0,y:0,k:1}
export function zoomAt(view,point,scale){
  const k=clamp(scale,.24,4)
  const at=axis=>point[axis]-(point[axis]-view[axis])*k/view.k
  return {k,x:at('x'),y:at('y')}
}

export function layoutFor(mode,items,width,height){
  const count=items.length
  const timeline=mode==='time'
  const rank=mode==='rank'
  const columns=Math.ceil(count/(count>12?4:2))
  const two=!rank||count>10
  const rows=Math.ceil(count/(two?2:1))
  const h=Math.max(height,365,timeline?(count>12?558:398):rows*48+20)
  const w=Math.max(760,width*Math.min(1.6,h/height),timeline?(columns+(count>12?.5:0))*176+12:0)
  const c={x:rank&&!two?82:w/2,y:h/2}
  const sorted=timeline?[...items].sort((a,b)=>String(a.paper.date||a.paper.pubYear||'9999').localeCompare(String(b.paper.date||b.paper.pubYear||'9999'))):
    rank?[...items].sort((a,b)=>(b.score??-1)-(a.score??-1)):items
  const nodes=sorted.map((item,i)=>{
    let x,y,side=i%2?1:-1,axis=0
    if(timeline){
      // Reading direction is left to right, with vertically staggered labels.
      const tiers=count>12?4:2
      axis=i%2?1:-1
      const edge=tiers===2||[0,3].includes(i%tiers)
      const cell=(w-24)/(columns+(tiers===4?.5:0))
      const col=Math.floor(i/tiers)
      const off=tiers===2?(columns===1?0:axis*.07):[0,0,.5,.5][i%tiers]
      x=12+(col+.5+off)*cell
      y=c.y+axis*(edge?h/2-83:(h/2-83)*.43)
    }else{
      const perSide=two?(side>0?Math.floor(count/2):rows):count
      if(!two)side=1
      const index=two?Math.floor(i/2):i
      const t=perSide===1?.5:index/(perSide-1)
      const radius=rank?(two?w/2-223:w-361):w/2-215
      const reach=rank?.28+.72*(item.score??0)/100:.58+.42*Math.sin(Math.PI*t)
      x=c.x+side*radius*reach
      const margin=perSide>=8?Math.max(27,Math.min(64,(h-(perSide-1)*48)/2)):Math.max(34,Math.min(83,h/(perSide*2)))
      y=margin+(h-2*margin)*t
    }
    return {uid:item.paper.uid,item,x,y,side,axis,rank:rank?i+1:0,
      lane:timeline&&count>12?(h/2-83)*.33:0,
      label:timeline?158:rank&&!two?248:177}
  })
  return {nodes,c,w,h,mode}
}

export function placed(scene,moved){
  const shift=node=>({...node,...moved[node.uid]})
  const root=shift({...scene.c,uid:pivot})
  const nodes=scene.nodes.map(shift)
  return {nodes,root,mode:scene.mode}
}

export function fitScene({nodes,root},width,height){
  let l=root.x-41,r=root.x+41,t=root.y-24,b=root.y+41
  for(const n of nodes){
    const {axis,side,x,y,label}=n
    l=Math.min(l,x-(axis?label/2:side<0?label+24:22))
    r=Math.max(r,x+(axis?label/2:side>0?label+24:22))
    t=Math.min(t,y-(axis<0?76:24))
    b=Math.max(b,y+(axis>0?76:24))
  }
  const k=clamp(Math.min((width-22)/(r-l),(height-16)/(b-t)),.24,1.2)
  return {k,x:(width-k*(l+r))/2,y:(height-k*(t+b))/2}
}

export function curve(mode,c,n){
  const dx=n.x-c.x,dy=n.y-c.y
  let a,b
  if(n.lane&&n.axis*dy>n.lane){
    // Route outer links through the gutters between the nearer labels.
    // The part nearest the paper is vertical, so no text sits on a curve.
    const y=c.y+n.lane*n.axis
    return {d:'M'+c.x+','+c.y+' C'+(c.x+dx*.45)+','+c.y+' '+n.x+','+(c.y+n.lane*n.axis*.32)+' '+n.x+','+y+' L'+n.x+','+n.y,
      point:t=>({x:n.x,y:y+(n.y-y)*t})}
  }
  if(mode==='time'){
    a={x:c.x+dx*.32,y:c.y+dy*.18}
    b={x:n.x,y:n.y-dy*.39}
  }else{
    const k=mode==='rank'?.43:.24
    a={x:c.x+dx*k,y:c.y+dy*(mode==='rank'?0:.38)}
    b={x:n.x-dx*(mode==='rank'?.45:.24),y:n.y}
  }
  const point=t=>{
    const u=1-t
    const val=k=>u**3*c[k]+3*u*u*t*a[k]+3*u*t*t*b[k]+t**3*n[k]
    return {x:val('x'),y:val('y')}
  }
  return {d:'M'+c.x+','+c.y+' C'+a.x+','+a.y+' '+b.x+','+b.y+' '+n.x+','+n.y,point}
}

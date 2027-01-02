// Geometry in graph coordinates. The camera and manual offsets are independent
// of the diagram, so a model response never resets a user's pan or drag.
export const pivot=':JSPaper:'
export const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v))
export const origin={x:0,y:0,k:1}
export function zoomAt(view,point,scale){
  const k=clamp(scale,.06,4)
  const at=axis=>point[axis]-(point[axis]-view[axis])*k/view.k
  return {k,x:at('x'),y:at('y')}
}

export function layoutFor(mode,items,width,height){
  if(mode!=='time'&&items.some(it=>it.source)){
    const base=layoutFor(mode,items.filter(it=>!it.source),width,height)
    const branches=new Map()
    for(const it of items){
      if(!it.source)continue
      if(!branches.has(it.source))branches.set(it.source,[])
      branches.get(it.source).push(it)
    }
    // Add a column outside the existing labels. Children of deeper branches
    // use the same coordinates as their parents when this map is extended.
    const tiers=new Map(),bottom=new Map()
    for(const [source,group] of branches){
      const parent=base.nodes.find(n=>n.uid===source)
      const side=parent?.side||1
      const level=1+(tiers.get(source)||0)
      const column=side*level
      // Leave room between the new stems and the label of their parent.
      if(parent){
        const clear=dir=>!base.nodes.some(n=>n!==parent&&Math.abs(n.x-parent.x)<206&&
          (n.y-parent.y)*dir>0&&(n.y-parent.y)*dir<103)
        if(clear(-1))parent.axis=-1
        else if(clear(1))parent.axis=1
      }
      const step=clamp(base.h/group.length,54,106)
      const start=Math.max((parent?.y??base.c.y)-(group.length-1)*step/2,bottom.get(column)??-Infinity)
      if(mode==='rank')group.sort((a,b)=>(b.score??-1)-(a.score??-1))
      group.forEach((item,i)=>{
        tiers.set(item.paper.uid,level)
        const t=group.length===1?.5:i/(group.length-1)
        const x=(side===1?base.w:0)+side*(54+(level-1)*324+44*Math.sin(Math.PI*t))
        base.nodes.push({uid:item.paper.uid,item,x,y:start+i*step,side,axis:0,
          label:196,rank:mode==='rank'?i+1:0,lane:0})
      })
      bottom.set(column,start+group.length*step+24)
    }
    return base
  }
  const count=items.length
  const timeline=mode==='time'
  const rank=mode==='rank'
  const columns=Math.ceil(count/(count>12?4:2))
  const two=!rank||count>10
  const dense=!timeline&&count>20
  const rows=Math.ceil(count/(two?2:1))
  const h=Math.max(height,365,timeline?(count>12?558:398):dense?Math.ceil(rows/2)*68+24:rows*48+20)
  const w=Math.max(dense?1220:796,width*Math.min(dense?1.15:1.6,h/height),timeline?(columns+(count>12?.5:0))*176+12:0)
  const c={x:rank&&!two?82:w/2,y:h/2}
  const sorted=timeline?[...items].sort((a,b)=>String(a.paper.date||a.paper.pubYear||'9999').localeCompare(String(b.paper.date||b.paper.pubYear||'9999'))):
    rank?[...items].sort((a,b)=>(b.score??-1)-(a.score??-1)):items
  const nodes=sorted.map((item,i)=>{
    let x,y,side=i%2?1:-1,axis=0,outer=false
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
    }else if(dense){
      // Stagger two columns per side; outer links run in the gaps between labels.
      const j=Math.floor(i/2),onSide=side<0?rows:Math.floor(count/2)
      const t=j/(onSide-1)
      outer=j%2===1
      const drift=rank?(item.score||0)/100:Math.sin(Math.PI*t)
      x=c.x+side*((outer?w/2-224:121)+drift*19)
      y=35+(h-70)*t
    }else{
      const perSide=two?(side>0?Math.floor(count/2):rows):count
      if(!two)side=1
      const index=two?Math.floor(i/2):i
      const t=perSide===1?.5:index/(perSide-1)
      const radius=rank?(two?w/2-242:w-361):w/2-231
      const reach=rank?.28+.72*(item.score??0)/100:.58+.42*Math.sin(Math.PI*t)
      x=c.x+side*radius*reach
      const margin=perSide>=8?Math.max(27,Math.min(64,(h-(perSide-1)*48)/2)):Math.max(34,Math.min(83,h/(perSide*2)))
      y=margin+(h-2*margin)*t
    }
    return {uid:item.paper.uid,item,x,y,side,axis,outer,rank:rank?i+1:0,
      lane:timeline&&count>12?(h/2-83)*.33:0,
      label:timeline?158:dense?175:rank&&!two?248:193}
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
  const k=clamp(Math.min((width-22)/(r-l),(height-16)/(b-t)),.06,1.2)
  return {k,x:(width-k*(l+r))/2,y:(height-k*(t+b))/2}
}

export function curve(mode,c,n){
  const dx=n.x-c.x,dy=n.y-c.y
  let a,b
  if(n.item?.extra){
    const offset=clamp(Math.hypot(dx,dy)*.18,42,168)*(dy<0?-1:1)
    a={x:c.x+dx*.23,y:c.y+dy*.23+offset}
    b={x:c.x+dx*.77,y:c.y+dy*.77+offset}
  }else if(n.outer&&n.side*dx>130){
    const mid=c.x+n.side*100
    return {d:'M'+c.x+','+c.y+' C'+(c.x+n.side*46)+','+c.y+' '+(mid-n.side*31)+','+n.y+' '+mid+','+n.y+' L'+n.x+','+n.y,
      point:t=>({x:mid+(n.x-mid)*t,y:n.y})}
  }else if(n.lane&&n.axis*dy>n.lane){
    // Route outer links through the gutters between the nearer labels.
    // The part nearest the paper is vertical, so no text sits on a curve.
    const y=c.y+n.lane*n.axis
    return {d:'M'+c.x+','+c.y+' C'+(c.x+dx*.45)+','+c.y+' '+n.x+','+(c.y+n.lane*n.axis*.32)+' '+n.x+','+y+' L'+n.x+','+n.y,
      point:t=>({x:n.x,y:y+(n.y-y)*t})}
  }else if(mode==='time'){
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

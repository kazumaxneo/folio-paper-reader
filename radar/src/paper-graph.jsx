import {Dial} from './meter'
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react'
import {BookOpen,CalendarRange,ChartNoAxesGantt,ChevronRight,Hand,Maximize2,Minimize2,Minus,Orbit,Plus,RotateCcw,Scan,X} from 'lucide-react'
import {author,year,tone,route,why,heading,strokeScale,strokes,factors} from './graph-metrics.mjs'
import {layoutFor,fitScene,placed,curve,clamp,zoomAt,pivot} from './graph-layout.mjs'

import {pdfText,hasPDF} from './graph-data.mjs'

const layouts=[['orbit',Orbit,'放射状'],['rank',ChartNoAxesGantt,'強い順'],['time',CalendarRange,'年表']]
const blank={moved:{},camera:null}
const isRoot=uid=>uid===pivot
const project=(p,v)=>({x:p.x*v.k+v.x,y:p.y*v.k+v.y})
const center=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2})
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const display=it=>it.score===null?'–':(it.ai?'':'≈')+it.score
const label=it=>author(it.paper)+' · '+year(it.paper)+'　'+heading(it)+'　'+(it.ai?'関連度':'暫定')+' '+(it.score??'計算不可')
let ctx
function fit(text,width,size=13,weight=570){
  ctx??=document.createElement('canvas').getContext('2d')
  ctx.font=weight+' '+size+'px system-ui, "Yu Gothic UI", sans-serif'
  if(ctx.measureText(text).width<=width-5)return text
  let t=Array.from(text)
  while(t.length&&ctx.measureText(t.join('')+'…').width>width-7)t.pop()
  return t.join('')+'…'
}

function RelationNote({node,factor,anchor,camera,root,seed,sticky,onClose,onDetails,size}){
  const it=node?.item
  const title=it?it.paper.title:seed.title
  const w=Math.min(322,size.w-18)
  const ref=useRef()
  const [height,resize]=useState(146)
  useLayoutEffect(()=>{
    const ro=new ResizeObserver(([entry])=>resize(entry.target.offsetHeight))
    ro.observe(ref.current)
    return ()=>ro.disconnect()
  },[])
  // Prefer open space beside this link. Keep its score, label and the origin readable.
  const target=project(node,camera),origin=project(root,camera)
  const pad=34*camera.k
  const labelEnd=target.x+(node.axis?0:(node.side||0)*node.label*camera.k)
  const bounds=it?[Math.min(target.x,labelEnd)-pad,Math.max(target.x,labelEnd)+pad,
    target.y-(node.axis<0?80*camera.k:pad),target.y+(node.axis>0?80*camera.k:pad)]:null
  const options=[]
  for(const px of [anchor.x-w/2,anchor.x-w-26,anchor.x+26]){
    for(const py of [anchor.y-height-26,anchor.y+26,anchor.y-height/2]){
      const x=clamp(px,9,size.w-w-9),y=clamp(py,7,size.h-height-7)
      const covers=(l,r,t,b)=>x<r&&x+w>l&&y<b&&y+height>t
      const cost=Math.hypot(x+w/2-anchor.x,y+height/2-anchor.y)
        +(covers(anchor.x-6,anchor.x+6,anchor.y-6,anchor.y+6)?500:0)
        +(covers(origin.x-36,origin.x+36,origin.y-pad,origin.y+44*camera.k)?600:0)
        +(bounds&&covers(...bounds)?1500:0)
      options.push({x,y,cost})
    }
  }
  const {x,y}=options.sort((a,b)=>a.cost-b.cost)[0]
  return <section ref={ref} className={'pg-note'+(sticky?' pinned':'')} style={{left:x,top:y,width:w,'--link':factor?.color||(it?tone(it):'#374d77')}}
    role={sticky?'region':'tooltip'} aria-label={it?'つながりの説明':'起点の情報'}>
    <div><strong>{factor?factor.name+' '+factor.text:it?route(it):'JSPaper'}</strong>
      {it&&<b>{it.ai?'関連度':'暫定'} {it.score??'–'}</b>}
      {sticky&&<button aria-label="吹き出しを閉じる" onClick={onClose}><X/></button>}</div>
    {it?.source&&<small className="pg-from">{author(it.base)} · {year(it.base)} からのつながり</small>}
    <h4 title={title}>{title}</h4>
    <p>{it?why(it):[seed.authors,seed.journal,year(seed)].filter(Boolean).join(' · ')}</p>
    {sticky&&it&&<button className="pg-detail" onClick={()=>{onClose();onDetails(node.uid,"details",it.pair,factor?.id)}}>詳しく見る<ChevronRight/></button>}
  </section>
}

function GraphNode({node,active,hover,judging,bind}){
  const {x,y,side,axis,item:it,label:width,rank}=node
  const color=tone(it)
  const upright=!!axis
  const left=upright?-width/2:side<0?-width-25:25
  const top=upright?(axis<0?-70:25):-22
  const strong=active||hover
  const who=author(it.paper)
  const meta=fit([rank?'#'+rank:null,axis?year(it.paper):who,axis?who:year(it.paper)].filter(Boolean).join(' · '),width-87,11.5,500)
  const head=fit(heading(it),width-9,13,610)
  const align=upright?'middle':side<0?'end':'start'
  const tx=upright?0:side*32
  return <g transform={'translate('+x+' '+y+')'} className={'rm-dot'+(strong?' active':'')} {...bind(node.uid,'node')}
    aria-label={label(it)+"　"+pdfText(it.pdf)} aria-pressed={active} style={{'--link':color}}>
    <rect x={Math.min(left,-22)} y={Math.min(top,-22)} width={upright?width:width+47}
      height={upright?94:44} fill="transparent"/>
    <rect className="pg-label" x={left} y={top} width={width} height="44" rx="10" fill={strong||upright?'#fff':'#f8faff'}/>
    <circle r="22" className="pg-ring" fill={color} stroke={color} strokeWidth="1.3"/>
    <circle r="17.5" fill={strong?color:'white'} stroke={color} strokeWidth={strong?2.3:1.9}/>
    {judging&&<circle r="3.8" cx="14" cy="-13" stroke="white" strokeWidth="1.7" fill={color}/>}
    <text textAnchor="middle" y="4.5" fontSize={it.ai?13.5:12} fill={strong?'white':color} fontWeight="730">{display(it)}</text>
    <text textAnchor={align} x={tx} y={top+18} fontSize="13" fontWeight="610" fill={strong?color:'#223351'}>{head}</text>
    <text textAnchor={align} x={tx} y={top+35} fontSize="11.5" fontWeight="500" fill="#566984">{meta}<tspan fill={hasPDF(it.pdf)?'#007460':'#68758b'} fontSize="10.5" fontWeight={hasPDF(it.pdf)?640:460}>　{pdfText(it.pdf)}</tspan></text>
  </g>
}

export function MapView({graph,items,links,selected,pair,lines,setLines,weight,setWeight,onPick,judging,profile,workspace,threshold,filter,small,wide,expand}){
  const host=useRef(),svg=useRef()
  const [size,resize]=useState({w:900,h:540})
  const [mode,arrange]=useState(workspace.mode||'orbit')
  const [custom,modify]=useState(workspace[mode]||blank)
  const [hover,highlight]=useState(''),[hint,tip]=useState(null),[pinned,pin]=useState(null)
  const [moving,drag]=useState(false)
  const delay=useRef(),g=useRef(null),touches=useRef(new Map()),block=useRef(false)
  const current=useRef({})
  const {w,h}=size
  const geometry=layoutFor(mode,items,w,h)
  const scene=placed(geometry,custom.moved)
  const {nodes,root}=scene
  const home=fitScene(placed(geometry,{}),w,h)
  const camera=custom.camera||home
  const positions=new Map(nodes.map(n=>[n.uid,n]))
  const edges=links.map(it=>{
    const n=positions.get(it.paper.uid),base=it.source?positions.get(it.source):root
    const target={...n,item:it}
    const dx=n.x-base.x,dy=n.y-base.y,len=Math.hypot(dx,dy)||1
    return {...target,...curve(mode,base,target),nx:-dy/len,ny:dx/len}
  })
  const [emphasis,emphasize]=useState('')
  const stroke=strokeScale(links)
  const byPair=new Map(edges.map(n=>[n.item.pair,n]))
  const selectedUid=selected
  const marked=hover||pair
  const hintTarget=pinned||hint
  const note=hintTarget&&(isRoot(hintTarget.uid)?root:hintTarget.type==='edge'?byPair.get(hintTarget.uid):positions.get(hintTarget.uid))
  const centerOf={x:w/2,y:h/2}

  function change(obj){
    const next={...current.current.custom,...obj,map:graph.map}
    current.current.custom=next
    if(next.camera)current.current.camera=next.camera
    workspace[mode]=next
    modify(next)
  }
  function clear(){
    clearTimeout(delay.current);tip(null);highlight('');pin(null)
  }
  function position(e){
    const r=svg.current.getBoundingClientRect()
    return {x:e.clientX-r.left,y:e.clientY-r.top}
  }
  function zoom(at,ratio){
    const v=current.current.camera
    clear()
    change({camera:zoomAt(v,at,v.k*ratio)})
  }
  current.current={custom,camera,zoom}
  useLayoutEffect(()=>{
    const ro=new ResizeObserver(([entry])=>{
      const {width,height}=entry.contentRect
      if(width>0&&height>0)resize({w:Math.round(width),h:Math.round(height)})
    })
    ro.observe(host.current)
    const canvas=svg.current
    function wheel(e){
      e.preventDefault()
      if(!g.current)current.current.zoom(position(e),Math.exp(-clamp(e.deltaY*(e.deltaMode?15:1),-180,180)*.0022))
    }
    canvas.addEventListener('wheel',wheel,{passive:false})
    return ()=>{ro.disconnect();clearTimeout(delay.current);canvas.removeEventListener('wheel',wheel)}
  },[])
  useEffect(()=>{
    const old=workspace.viewport
    workspace.viewport={w,h}
    if(old&&(old.w!==w||old.h!==h)&&custom.camera){
      change({camera:fitScene(scene,w,h)})
    }
  },[w,h])
  useEffect(()=>{
    clear()
    if(custom.camera)change({camera:fitScene(scene,w,h)})
  },[profile,items.length,graph.map])
  useEffect(()=>{clear();emphasize('')},[lines])
  function setMode(id){
    clear()
    workspace.mode=id
    const prior=workspace[id]||blank
    arrange(id)
    modify(prior.map===graph.map?prior:{...prior,camera:fitScene(placed(layoutFor(id,items,w,h),prior.moved),w,h)})
  }
  function reframe(reset=false){
    clear()
    change(reset?blank:{camera:fitScene(scene,w,h)})
  }
  function choose(uid,type,factor){
    clear()
    const node=type==='edge'?byPair.get(uid):positions.get(uid)
    if(node)onPick(node.uid,wide||small&&type==='edge'?'preview':'details',node.item.pair,factor?.id)
    if(wide||type==='edge'||isRoot(uid))pin({uid,type,factor})
  }
  function start(e){
    if(e.button!==0)return
    block.current=false
    const at=position(e)
    const points=touches.current
    points.set(e.pointerId,at)
    const target=e.target.closest('[data-uid]')
    clearTimeout(delay.current)
    tip(null)
    if(points.size>1){
      const [p,q]=Array.from(points.values())
      g.current={pinch:true,at:center(p,q),distance:Math.max(1,distance(p,q)),camera}
      for(const id of points.keys())svg.current.setPointerCapture(id)
      drag(true);block.current=true;clear()
      return
    }
    const uid=target?.dataset.uid
    const node=target?.dataset.kind==='node'?(isRoot(uid)?root:nodes.find(n=>n.uid===uid)):null
    g.current={id:e.pointerId,at,camera,node}
    if(!target)svg.current.focus({preventScroll:true})
    // Retain the originating hit target on a click, including touch events.
    ;(target||svg.current).setPointerCapture(e.pointerId)
  }
  function move(e){
    const action=g.current
    if(!action||!touches.current.has(e.pointerId))return
    const at=position(e)
    touches.current.set(e.pointerId,at)
    const v=action.camera
    if(action.pinch){
      const [p,q]=Array.from(touches.current.values())
      if(!q)return
      const mid=center(p,q),next=zoomAt(v,action.at,v.k*distance(p,q)/action.distance)
      change({camera:{...next,x:next.x+mid.x-action.at.x,y:next.y+mid.y-action.at.y}})
      return
    }
    if(action.id!==e.pointerId)return
    const dx=at.x-action.at.x,dy=at.y-action.at.y
    if(!block.current&&Math.hypot(dx,dy)<4)return
    if(!block.current){clear();drag(true);block.current=true}
    const n=action.node
    if(n){
      change({camera:v,moved:{...current.current.custom.moved,[n.uid]:{x:n.x+dx/v.k,y:n.y+dy/v.k}}})
    }else change({camera:{...v,x:v.x+dx,y:v.y+dy}})
  }
  function end(e){
    touches.current.delete(e.pointerId)
    if(!touches.current.size){g.current=null;drag(false)}
  }
  function key(e){
    const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
    if(dir){
      const id=e.target.closest('[data-kind="node"]')?.dataset.uid
      const n=isRoot(id)?root:nodes.find(n=>n.uid===id)
      const v=camera,dx=dir[0]*(e.shiftKey?40:10),dy=dir[1]*(e.shiftKey?40:10)
      if(n)change({camera:v,moved:{...custom.moved,[id]:{x:n.x+dx/v.k,y:n.y+dy/v.k}}})
      else change({camera:{...v,x:v.x+dx,y:v.y+dy}})
    }else if(e.key==='+'||e.key==='=')zoom(centerOf,1.24)
    else if(e.key==='-')zoom(centerOf,1/1.24)
    else if(e.key==='0')reframe()
    else if(e.key==='Escape'&&(hint||pinned))clear()
    else return
    e.preventDefault();e.stopPropagation()
  }
  function bind(uid,type,factor){
    return {'data-uid':uid,'data-kind':type,tabIndex:0,role:'button',
      onClick:e=>{e.stopPropagation();if(!block.current||e.detail===0)choose(uid,type,factor)},
      onKeyDown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(uid,type,factor)}},
      onPointerEnter:e=>{
        if(g.current||e.pointerType==='touch')return
        highlight(uid)
        clearTimeout(delay.current)
        delay.current=setTimeout(()=>tip({uid,type,factor}),320)
      },
      onPointerLeave:()=>{clearTimeout(delay.current);tip(null);highlight('')}}
  }
  return <>
    <div className="pg-control">
      <div role="group" aria-label="グラフの配置">
        {layouts.map(([id,Icon,name])=><button key={id} aria-pressed={mode===id} onClick={()=>setMode(id)}><Icon/>{name}</button>)}
      </div>
      <label>線<select aria-label="線の表示" value={lines} onChange={e=>setLines(+e.target.value)}>
        <option value="1">総合 1本</option><option value="5">根拠 5本</option><option value="7">根拠 7本</option>
      </select></label>
      <label>太さ<select aria-label="線の太さ" value={weight} onChange={e=>setWeight(+e.target.value)}>
        <option value="0.65">細め</option><option value="1">標準</option><option value="1.45">太め</option>
      </select></label>
      <div className="edge-dial"><Dial dial={{value:threshold,label:'エッジ下限',change:filter,hint:'関連度がこの点数以上の線を表示'}}/></div>
      <label title="表示する関連度の下限">下限
        <input type="range" aria-label="関連度の下限" min="0" max="100" step="1" value={threshold} onChange={e=>filter(+e.target.value)}/>
        <output>{threshold}点</output>
      </label>
    </div>
    {lines>1&&<div className="pg-factors" aria-label="根拠の色">
      {factors.slice(0,lines).map(([id,name,color])=><button key={id} title={name+'を強調・解除'} style={{'--band':color}}
        aria-pressed={emphasis===id} onClick={()=>emphasize(v=>v===id?'':id)}><i/>{name}</button>)}
      <span>根拠を選んで強調</span>
    </div>}
    <div className={'pg-viewport'+(moving?' moving':'')} ref={host}>
      <svg ref={svg} className="pg-scene" role="group" aria-label="関連論文のネットワーク" tabIndex={0} data-layout={mode}
        width="100%" height="100%" onKeyDown={key} onPointerDown={start} onPointerMove={move} onPointerUp={end}
        onPointerCancel={end} onLostPointerCapture={end} onClick={clear} onDoubleClick={e=>{if(!e.target.closest('[data-uid]'))reframe()}}>
        <g transform={'translate('+camera.x+' '+camera.y+') scale('+camera.k+')'}>
          {mode==='time'&&<g className="pg-time">
            <path d={'M15 '+geometry.h/2+' H'+(geometry.w-15)} stroke="#becbe0" fill="none"/>
            <text x="20" y={geometry.h/2-10}>古い</text>
            <text x={geometry.w-20} y={geometry.h/2-10} textAnchor="end">新しい →</text>
          </g>}
          {edges.map(e=><path key={e.item.pair} className="rm-link" d={e.d} strokeWidth={lines===1?16:24} stroke="transparent" fill="none"
            aria-label={'つながりを表示　'+label(e.item)} {...bind(e.item.pair,'edge')}/>)}
          {edges.map(e=>{
            const it=e.item,active=marked===it.pair||hover===e.uid||hover===it.source&&!!hover
            return <g key={it.pair} data-from={it.source||'JSPaper'} data-to={e.uid} className={'pg-bundle'+(it.extra?' cross':'')}>
              {strokes(it,lines,stroke,weight).map(f=><path key={f.id||'main'} d={e.d} className="pg-edge"
                {...bind(it.pair,'edge',f.id?f:null)} tabIndex={-1} data-score={it.score??''} data-factor={f.id}
                transform={'translate('+e.nx*f.offset+' '+e.ny*f.offset+')'}
                fill="none" stroke={f.color} strokeLinecap="round" strokeLinejoin="round" strokeWidth={f.width}
                opacity={emphasis&&emphasis!==f.id?0.08:active||emphasis?1:hover ? .23 : it.extra ? .42 : .76}/>)}
            </g>
          })}
          {nodes.map(n=><GraphNode key={n.uid} node={n} active={selectedUid===n.uid}
            hover={hover===n.uid||byPair.get(hover)?.uid===n.uid||byPair.get(hover)?.item.source===n.uid} bind={bind} judging={judging===n.uid}/>)}
          <g className="pg-seed" transform={'translate('+root.x+' '+root.y+')'} aria-label={'JSPaper　'+graph.seed.title} {...bind(pivot,'node')}>
            <circle r="18" fill="white" stroke="#c7d2e5" strokeWidth="1.5"/>
            <circle r="14" fill="#293958"/>
            <BookOpen x="-7" y="-7" stroke="white" size={14}/>
            <rect x="-32" y="20" width="64" height="20" rx="7" fill="#fff" stroke="#d9e2ef"/>
            <text y="34" textAnchor="middle" fill="#283858" fontSize="12" fontWeight="670">JSPaper</text>
          </g>
        </g>
      </svg>
      {note&&<RelationNote factor={hintTarget.factor} camera={camera} root={root} key={note.uid} node={note} seed={graph.seed} sticky={!!pinned} onClose={clear}
        anchor={project(hintTarget.type==='edge'?note.point(.66):note,camera)} onDetails={onPick} size={size}/>}
      {!nodes.length&&threshold>0&&<div className="pg-zero">条件に合う論文はありません。<button onClick={()=>filter(0)}>下限を解除</button></div>}
    </div>
    <div className="pg-navigation">
      <div title="ドラッグでノードや背景を移動、ホイールやピンチで拡大縮小。矢印キーでも移動できます。"><Hand/>ドラッグで移動<span>・線をクリックして理由を表示</span></div>
      <div className="pg-zoom">
        <button aria-label="縮小" title="縮小" onClick={()=>zoom(centerOf,.8)}><Minus/></button>
        <button aria-label="等倍" title="等倍で表示" onClick={()=>zoom(centerOf,1/camera.k)}>{Math.round(camera.k*100)}%</button>
        <button aria-label="拡大" title="拡大" onClick={()=>zoom(centerOf,1.25)}><Plus/></button>
        <button aria-label="全体表示" title="移動したノードを含めて全体表示" onClick={()=>reframe()}><Scan/></button>
        <button aria-label="配置を戻す" title="この配置で移動したノードを元に戻す" onClick={()=>reframe(true)}><RotateCcw/></button>
        <button aria-label={wide?'詳細欄を戻す':'グラフを広げる'} title={wide?'詳細欄を戻す':'グラフを広げる'} onClick={()=>{clear();expand(!wide)}}>
          {wide?<Minimize2/>:<Maximize2/>}
        </button>
      </div>
      <div className="pg-key">
        {lines===1&&<><span><i/>関連</span><span><i/>参考文献</span><span><i/>引用元</span></>}
        <span className="pg-scale">低<svg width="42" height="10" aria-hidden="true"><path d="M1,5 L41,1 V9 Z" fill="#5d7192"/></svg>高</span>
        {items.some(it=>!it.ai)&&<span>≈ 暫定</span>}
      </div>
    </div>
  </>
}

import React, {useEffect, useRef, useState} from 'react'
import {createPortal} from 'react-dom'
import {ArrowLeft, ArrowUpRight, BookOpen, Check, ChevronRight, CircleHelp, ExternalLink, List,
  LoaderCircle, Network, Pause, Play, Plus, RefreshCw, Search, Sparkles, X} from 'lucide-react'
import {api} from './ui'

const names = {similar:'PubMed 関連',references:'起点の参考文献',cited:'起点を引用',title:'タイトルの一致'}
const directions = {all:'すべての経路',similar:'関連論文',references:'起点の参考文献',cited:'起点を引用'}
const author = p => (p.authors?.split(',')[0]?.trim().replace(/\s+[A-Z]{1,4}\.?$/,'') || p.journal || '著者不明')
const year = p => p.pubYear || p.date?.slice(0,4) || '年不明'
const keyOf = item => item.paper.uid
const tone = item => item.routes.includes('cited') ? '#137f80' : item.routes.includes('references') ? '#a2518d' : '#4962c5'
const clip = (s,max) => s.length>max?s.slice(0,max-1)+'…':s

function MapView({graph,items,selected,onPick,judging}){
  const host=useRef()
  const [size,resize]=useState([840,530])
  const [hover,highlight]=useState('')
  useEffect(()=>{
    const ro=new ResizeObserver(([e])=>resize([e.contentRect.width,e.contentRect.height]))
    ro.observe(host.current)
    return ()=>ro.disconnect()
  },[])
  const w=Math.max(620,Math.round(size[0])), h=Math.max(390,Math.ceil(items.length/2)*48+32,Math.round(size[1]))
  const x=w/2, y=h/2
  const focus=hover||selected
  const seed=graph.seed
  const dots=items.map((item,i)=>{
    const dir=i%2?1:-1
    const n=dir===1?Math.floor(items.length/2):Math.ceil(items.length/2)
    const pos=n===1?.5:Math.floor(i/2)/(n-1)
    const cy=n===1?y:Math.round(47+pos*(h-94))
    const cx=Math.round(x+dir*(x-(w<730?131:155))*(.65+.35*Math.sin(Math.PI*pos)))
    const uid=keyOf(item)
    const d='M'+x+' '+y+' C'+(x+(cx-x)*.43)+' '+(y+(cy-y)*.27)+' '+(cx-dir*63)+' '+cy+' '+cx+' '+cy
    return {item,uid,cx,cy,d,dir,color:item.ai?tone(item):'#8394b0'}
  })
  return <div ref={host} className="rm-canvas">
    <svg width={w} height={h} aria-label="関連論文のネットワーク" role="group">
      <defs>
        <linearGradient id="rm-seed" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#7162e2"/><stop offset=".62" stopColor="#4849b4"/><stop offset="1" stopColor="#22317e"/>
        </linearGradient>
        <radialGradient id="rm-halo"><stop stopColor="#a49cff" stopOpacity=".34"/><stop offset="1" stopColor="#b0aeff" stopOpacity="0"/></radialGradient>
      </defs>
      <circle cx={x} cy={y} r={Math.min(x,y)*.86} fill="url(#rm-halo)"/>
      {[.31,.59,.87,1.15].map((r,i)=><circle key={i} cx={x} cy={y} r={r*Math.min(x,y)} stroke="#7d8ccc" strokeDasharray={i%2?'3 6':undefined} strokeOpacity=".15" fill="none"/>)}
      {dots.map(({item,uid,d,color})=><path key={uid} d={d} fill="none" stroke={color} strokeLinecap="round" pointerEvents="none"
        strokeWidth={item.ai?1.1+10*(item.ai.score/100)**3.1:1.6} strokeDasharray={item.ai?undefined:'4 6'}
        opacity={uid===focus?.95:uid===selected?.72:.46}/>)}
      {dots.map(({uid,d,item})=><path key={uid} d={d} fill="none" stroke="transparent" strokeWidth={17}
        cursor="pointer" className="rm-link" onClick={()=>onPick(uid)} onMouseEnter={()=>highlight(uid)} onMouseLeave={()=>highlight('')}>
        <title>{item.paper.title}</title>
      </path>)}
      {dots.map(({uid,item,dir,cx,cy,color})=>{
        const p=item.paper, active=uid===selected, bright=focus===uid
        const value=item.ai?.score??(judging===uid?'…':'–')
        const label=author(p)+' · '+year(p)
        return <g key={uid} className="rm-dot" role="button" aria-pressed={active} tabIndex={0}
          aria-label={label+' '+p.title+' '+(item.ai?'関連度 '+value:'未判定')}
          onMouseEnter={()=>highlight(uid)} onMouseLeave={()=>highlight('')} onClick={()=>onPick(uid)}
          onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onPick(uid)}}}>
          <title>{p.title}</title>
          <g transform={'translate('+cx+' '+cy+')'}>
            <rect x={dir>0?0:-131} y={-22} width={131} height={44} fill="transparent"/>
            <circle r="24" className="rm-ring" fill={color} fillOpacity={active?.14:bright?.09:0} stroke={color} strokeOpacity={bright||active?.55:0}/>
            <circle r="18" fill={bright||active?color:'white'} stroke={color} strokeWidth={1.8}/>
            <text textAnchor="middle" y="4.4" fill={bright||active?'white':color} fontWeight="700" fontSize="13">{value}</text>
            <g textAnchor={dir>0?'start':'end'} transform={'translate('+(dir*31)+' 0)'}>
              <text fill={active?'#363b9b':'#263751'} y="-2" fontWeight={active?720:540} fontSize="13">{clip(author(p),w<730?11:15)}</text>
              <text y="15" fill="#63718a" fontSize="11.5">{year(p)}{p.oa?'  ·  OA':''}{item.saved?'  ✓':''}</text>
            </g>
          </g>
        </g>
      })}
      <g transform={'translate('+x+' '+y+')'} className="rm-core">
        <title>{seed.title}</title>
        <circle r="61" fill="#fff" stroke="#d2d3f5" strokeWidth="1.5"/>
        <circle r="55" fill="url(#rm-seed)"/>
        <g textAnchor="middle" fill="white">
          <text y="-18" opacity=".83" fontSize="11" letterSpacing="2">起点</text>
          <text y="5" fontSize="14" fontWeight="650">{clip(author(seed),11)}</text>
          <text y="25" fontSize="12.5" opacity=".9">{year(seed)}</text>
        </g>
      </g>
    </svg>
  </div>
}

function ListView({items,sort,selected,onPick}){
  const rows=[...items].sort((a,b)=>sort==='recent'?
    (b.paper.date||'').localeCompare(a.paper.date||''):(b.ai?.score??-1)-(a.ai?.score??-1))
  return <div className="rm-list">
    {rows.map(item=>{
      const p=item.paper
      return <button key={p.uid} aria-pressed={selected===p.uid} onClick={()=>onPick(p.uid)}>
        <strong style={{color:tone(item)}}>{item.ai?.score??'–'}</strong>
        <span><small>{author(p)}　{year(p)}　{p.oa?'OA　':''}{item.routes.map(k=>names[k]).join('・')}{item.saved?'　✓ 登録済み':''}</small>{p.title}</span>
        <ChevronRight/>
      </button>
    })}
  </div>
}

function Abstract({p,name}){
  return <details className="rm-evidence">
    <summary><BookOpen/>{name}の原文を確認<ChevronRight/></summary>
    <b>{p.title}</b>
    <p>{p.abstract || '抄録の登録がありません。'}</p>
    {/^https:\/\/europepmc\.org\/article\//.test(p.url)&&<a target="_blank" rel="noopener noreferrer" href={p.url}>Europe PMC で開く <ExternalLink/></a>}
  </details>
}

function Inspector({seed,item,save,reroot,saving,busy,judging,error}){
  const {paper:p,ai}=item
  return <aside className="rm-detail">
    <div className="rm-copy" key={p.uid}>
      <div className="rm-meta"><span style={{color:tone(item)}}>{item.routes.map(k=>names[k]).join(' · ')}</span>
        {p.oa&&<span>OA</span>}<small>{year(p)}</small></div>
      <h3>{p.title}</h3>
      <div className="rm-byline" title={p.authors}>{author(p)}{p.authors?.includes(',')?' et al.':''}　{p.journal}</div>
      {p.doi&&<a href={'https://doi.org/'+encodeURI(p.doi)} target="_blank" rel="noopener noreferrer">DOI {p.doi} <ArrowUpRight/></a>}
      <div className="rm-judgment">
        <div className="rm-score"><Sparkles/>AI 関連度
          {ai?<strong>{ai.score}<span> / 100</span></strong>:<span>{judging?'判定中…':'未判定'}</span>}
        </div>
        {ai?<><div className="rm-meter"><i style={{width:ai.score+'%'}}/></div>
          <div className="rm-breakdown" title="問い50%、対象30%、手法20%の配分。資料に記載がない項目は低くなります。">
            <span>問い <b>{ai.focus*5}</b> / 50</span><span>対象 <b>{ai.subject*3}</b> / 30</span><span>手法 <b>{ai.method*2}</b> / 20</span>
          </div>
          <h4>なぜ近いのか</h4><p>{ai.reason}</p>
          <h4>研究の違い</h4><p>{ai.difference}</p>
          <div className="rm-question"><h4><CircleHelp/>研究のギャップを探る問い</h4><p>{ai.question}</p></div>
          <small>起点をA、選択した論文をBとして比較。{seed.abstract&&p.abstract?'タイトルと抄録を使用。':'抄録がない論文はタイトルのみ使用。'}AIの解釈と問いは原文でご確認ください。</small></>:
          <p>{judging?'研究対象・手法・問いを比較しています。':'判定後に、共通点と違い、次に確かめたい問いを表示します。'}</p>}
      </div>
      <Abstract p={p} name="候補（B）"/><Abstract p={seed} name="起点（A）"/>
    </div>
    <div className="rm-actions">
      {error&&<small role="alert">{error}</small>}
      <button className="rm-primary rm-save" onClick={save} disabled={item.saved||saving}>{item.saved?<><Check/>文献管理に登録済み</>:saving?'追加中…':<><Plus/>文献管理に追加</>}</button>
      <button className="rm-next" disabled={busy} onClick={reroot}><Network/>この論文から探索</button>
    </div>
  </aside>
}

export function Related({origin,data,update,close}){
  const modal=useRef(), ticket=useRef(0)
  const [graph,writeGraph]=useState(null),[path,trail]=useState([])
  const [query,type]=useState(origin.query||'')
  const [editing,edit]=useState(false)
  const priority=useRef('')
  const [limit,count]=useState(10),[scope,restrict]=useState('all')
  const [busy,searching]=useState(false),[judging,judge]=useState('')
  const [err,fail]=useState(''),[aiError,aiFail]=useState(''),[saveErr,saveFail]=useState('')
  const [saving,store]=useState(false)
  const [view,display]=useState('graph'),[oa,onlyOA]=useState(false)
  const [picked,select]=useState(''),[small,narrow]=useState(false)
  const [inspect,detail]=useState(false)
  const rows=graph?.items||[]
  const items=rows.filter(v=>!oa||v.paper.oa).map(v=>v.saved||!data.papers.some(p=>p.uid===v.paper.uid)?v:{...v,saved:true})
  const item=items.find(v=>keyOf(v)===picked)||items[0]
  const done=rows.filter(v=>v.ai).length
  const current=graph?.args??(origin.uid?{uid:origin.uid}:{query})
  const total=rows.length
  function stop(){
    ++ticket.current
    judge('')
    searching(false)
  }
  async function compare(map){
    const run=++ticket.current
    aiFail('')
    const todo=map.items.filter(v=>!v.ai)
    while(todo.length){
      const index=todo.findIndex(v=>keyOf(v)===priority.current)
      const [row]=todo.splice(Math.max(0,index),1)
      const uid=keyOf(row)
      judge(uid)
      try{
        const ai=await api('related',{op:'judge',map:map.map,uid})
        if(ticket.current!==run)return
        writeGraph(last=>({...last,items:last.items.map(v=>keyOf(v)===uid?{...v,ai}:v)}))
      }catch(e){
        if(ticket.current!==run)return
        aiFail(e.message)
        break
      }
    }
    judge('')
  }
  async function find(args,mode=scope,n=limit,branch=false){
    if(busy)return
    stop()
    const run=ticket.current
    searching(true)
    fail('');aiFail('');saveFail('')
    try{
      const result=await api('related',{...args,op:'find',scope:mode,limit:n})
      if(run!==ticket.current)return
      if(branch&&graph)trail(old=>[...old,{graph,picked,scope,limit,oa}].slice(-20))
      const map={...result,args}
      writeGraph(map);select('');detail(false);onlyOA(false);edit(false)
      priority.current=''
      count(n);restrict(mode)
      if(result.items.length)compare(map)
      searching(false)
    }catch(e){
      if(run!==ticket.current)return
      fail(e.message)
      searching(false)
    }
  }
  function back(){
    stop()
    const last=path.at(-1)
    trail(path.slice(0,-1))
    writeGraph(last.graph);select(last.picked);detail(false)
    count(last.limit);restrict(last.scope);onlyOA(last.oa)
    fail('');aiFail('');saveFail('')
    compare(last.graph)
  }
  function pick(uid){
    priority.current=uid
    select(uid);detail(true);saveFail('')
  }
  async function save(){
    store(true);saveFail('')
    const uid=keyOf(item)
    try{
      await api('related',{op:'save',map:graph.map,uid})
      update(await api('papers'))
      writeGraph(last=>({...last,items:last.items.map(v=>keyOf(v)===uid?{...v,saved:true}:v)}))
    }catch(e){saveFail(e.message)}
    finally{store(false)}
  }
  useEffect(()=>{
    const dialog=modal.current
    dialog.showModal()
    const resize=()=>narrow(dialog.clientWidth<940)
    resize()
    window.addEventListener('resize',resize)
    if(origin.uid)find({uid:origin.uid})
    return ()=>{++ticket.current;window.removeEventListener('resize',resize);dialog.close()}
  },[])
  const focus=small&&inspect&&!!item
  const atRoot=!path.length&&!origin.uid
  const pending=total>done
  return createPortal(<dialog ref={modal} className="rel-map" aria-label="関連論文マップ" onCancel={e=>{e.preventDefault();if(!saving)close()}}
    onKeyDown={e=>e.stopPropagation()}>
    <div className="rm-top">
      <div className="rm-symbol"><Network/></div>
      <h2>関連論文マップ</h2>
      {path.length>0&&<button onClick={back} disabled={busy||saving}><ArrowLeft/>前の起点</button>}
      <div className="rm-space"/>
      <select aria-label="検索の経路" value={scope} disabled={busy||saving} onChange={e=>graph?find(current,e.target.value):restrict(e.target.value)}>
        {Object.entries(directions).map(([key,v])=><option key={key} value={key}>{v}</option>)}
      </select>
      <select aria-label="候補の上限" disabled={busy||saving} value={limit} onChange={e=>graph?find(current,scope,+e.target.value):count(+e.target.value)}>
        {Array.from({length:20},(_,i)=><option key={i+1} value={i+1}>{i+1}件</option>)}
      </select>
      <button className="rm-close" aria-label="マップを閉じる" onClick={close} disabled={saving}><X/></button>
    </div>
    {((atRoot&&!graph)||editing)&&<form className="rm-form" onSubmit={e=>{e.preventDefault();find({query:query.trim()},scope,limit,!!graph)}}>
      <input type="search" required aria-label="起点のタイトル・DOI・PMID" placeholder="論文タイトル、DOI、PMID または PMCID" maxLength="500" value={query} onChange={e=>type(e.target.value)}/>
      <button className="rm-primary" disabled={busy||!query.trim()||saving}><Search/>探索</button>
    </form>}
    {err&&<div className="rm-error" role="alert">{err}<button onClick={()=>find(current)}>再試行</button></div>}
    {busy||!graph?<div className="rm-wait">
      {busy?<><LoaderCircle className="rm-spin"/><b>関連する文献を探しています…</b><span>{origin.title||query}</span><button onClick={stop}>中止</button></>:
        <><Search/><b>{atRoot?'起点の論文情報を確認して「探索」を押してください。':'関連論文を検索します。'}</b>
          <span>タイトルの検索語と論文識別子を Europe PMC・PubMed に照会します。PDF本文は送信しません。関連度は端末内のAIで判定します。</span>
          {!atRoot&&<button onClick={()=>find(current)}><Search/>探索</button>}</>}
    </div>:<>
      <div className="rm-origin">
        <span>起点</span><b title={graph.seed.title}>{graph.seed.title}</b>
        {<button title="起点を変更" aria-label="起点を変更" disabled={saving} onClick={()=>{type(graph.seed.doi||graph.seed.title);edit(!editing)}}><Search/></button>}
        <button title="再検索" aria-label="再検索" disabled={saving} onClick={()=>find(current)}><RefreshCw/></button>
      </div>
      <div className={'rm-grid'+(focus?' rm-focus':'')}>
        <div className="rm-left">
          <div className="rm-tools">
            <div className="rm-switch">
              {[['graph',Network,'マップ'],['score',List,'関連度順'],['recent',List,'新しい順']].map(([k,Icon,label])=>
                <button key={k} onClick={()=>display(k)} aria-pressed={view===k}><Icon/>{label}</button>)}
            </div>
            <label><input type="checkbox" checked={oa} onChange={e=>onlyOA(e.target.checked)}/>OAのみ</label>
            <b>{items.length}件</b>
          </div>
          {graph.warnings.length>0&&<div className="rm-warning">{graph.warnings.join(' ')}</div>}
          {item?(view==='graph'?<MapView graph={graph} items={items} selected={keyOf(item)} onPick={pick} judging={judging}/>:
            <ListView items={items} sort={view} selected={keyOf(item)} onPick={pick}/>):
            <div className="rm-wait"><Search/><b>{oa?'公開論文がありません':'該当する文献が見つかりません'}</b>
              <span>{oa?'「OAのみ」を解除するとすべての候補を表示できます。':'検索の経路を変えるか、起点の書誌情報を確認してください。'}</span>
              {scope!=='all'&&<button onClick={()=>find(current,'all')}>すべての経路で探索</button>}
            </div>}
          {view==='graph'&&<div className="rm-legend"><span><i/>関連</span><span><i/>参考文献</span><span><i/>起点を引用</span><span>太い線ほど高い関連度・破線は未判定</span></div>}
          {total>0&&<div className="rm-progress">
            <div><Sparkles/><span aria-live="polite">AI判定　{done} / {total}件</span><progress value={done} max={total}/>
              {pending?<button onClick={()=>judging?stop():compare(graph)}>{judging?<><Pause/>停止</>:<><Play/>{aiError?'再試行':'再開'}</>}</button>:<span><Check/>完了</span>}
            </div>
            {aiError&&<small role="alert">{aiError}</small>}
          </div>}
        </div>
        {focus&&<button className="rm-return" onClick={()=>detail(false)}><ArrowLeft/>候補に戻る</button>}
        {item&&(!small||focus)&&<Inspector item={item} seed={graph.seed} saving={saving} save={save} busy={saving} error={saveErr}
           judging={judging===keyOf(item)} reroot={()=>find({map:graph.map,uid:keyOf(item)},'all',limit,true)}/>}
      </div>
    </>}
  </dialog>,document.body)
}

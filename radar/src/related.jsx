import React, {useEffect, useRef, useState} from 'react'
import {createPortal} from 'react-dom'
import {ArrowLeft, ArrowUpRight, BookOpen, Check, ChevronRight, CircleHelp, ExternalLink, List,
  LoaderCircle, Network, Pause, Play, Plus, RefreshCw, Search, Sparkles, X} from 'lucide-react'
import {api} from './ui'
import {MapView} from './paper-graph'
import {author,year,evidenceFor,weighted,tone,why,labels,profiles} from './graph-metrics.mjs'

const names = {similar:'PubMed 関連',references:'起点の参考文献',cited:'起点を引用',title:'タイトルの一致'}
const directions = {all:'すべての経路',similar:'関連論文',references:'起点の参考文献',cited:'起点を引用'}
const keyOf = item => item.paper.uid

function ListView({items,sort,selected,onPick}){
  const rows=[...items].sort((a,b)=>sort==='recent'?
    (b.paper.date||'').localeCompare(a.paper.date||''):(b.score??-1)-(a.score??-1))
  return <div className="rm-list">
    {rows.map(item=>{
      const p=item.paper
      return <button key={p.uid} aria-pressed={selected===p.uid} onClick={()=>onPick(p.uid)}>
        <strong style={{color:tone(item)}}>{item.ai?'':'≈'}{item.score??'–'}</strong>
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
        <div className="rm-score"><Sparkles/>{ai?'関連度':'暫定の関連度'}
          <strong>{item.score??'–'}<span> / 100</span></strong>
        </div>
        <div className="rm-meter"><i style={{width:(item.score??0)+'%',background:tone(item)}}/></div>
        {ai&&<div className="pg-breakdown">{item.parts.map((part,i)=>
          <span key={i}>{labels[i]}<b>{part===null?'–':Number(part.toFixed(1))}</b><em> / {item.evidence.overlap===null?(i===3?'–':item.weights[i]*1.25):item.weights[i]}</em></span>)}</div>}
        <h4>なぜ近いのか</h4><p>{why(item)}</p>
        {!!item.evidence.shared.length&&<div className="pg-words" aria-label="共通語">{item.evidence.shared.map(w=><span key={w}>{w}</span>)}</div>}
        {ai?<>
          <h4>研究の違い</h4><p>{ai.difference}</p>
          <div className="rm-question"><h4><CircleHelp/>研究のギャップを探る問い</h4><p>{ai.question}</p></div>
          <small>起点をA、選択した論文をBとして比較。{seed.abstract&&p.abstract?'タイトルと抄録を使用。':'抄録がない論文はタイトルのみ使用。'}AIの解釈と問いは原文でご確認ください。</small></>:
          <small>{judging?'AIがこの論文を比較中です。':'AI判定前です。'}暫定点はタイトル・抄録の共通語から計算します。AI判定後に問い・対象・手法の評価を反映します。</small>}
        <details className="pg-explain"><summary>点数と線の太さの見方</summary>
          <p>「概算（≈）」はタイトルと抄録の語の重なりです。タイトルの語の基本の重みは抄録の4倍です。AI判定後は共通語を20点、問い・対象・手法を合計80点として集計します。比較できる語がない場合はAIのみで換算します。</p>
          <p>合計点が高いほど太い線です。近い点数の違いも見えるよう、表示範囲内の点差に応じて太さの幅を調整しています。色は探索経路です。引用の有無では加点しません。</p>
        </details>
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
  const [wide,expand]=useState(false)
  const [profile,weight]=useState('balanced'),[threshold,filter]=useState(0)
  const rows=graph?.items||[]
  const available=rows.filter(v=>!oa||v.paper.oa).map(v=>
    weighted(v.saved||!data.papers.some(p=>p.uid===v.paper.uid)?v:{...v,saved:true},profile))
  const items=view==='graph'?available.filter(v=>(v.score??0)>=threshold):available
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
      if(branch&&graph)trail(old=>[...old,{graph,picked,scope,limit,oa,profile,threshold}].slice(-20))
      const measure=evidenceFor(result.seed)
      const map={...result,args,workspace:{mode:graph?.workspace.mode},
        items:result.items.map(v=>({...v,evidence:measure(v.paper)}))}
      filter(0)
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
    count(last.limit);restrict(last.scope);onlyOA(last.oa);filter(last.threshold);weight(last.profile)
    fail('');aiFail('');saveFail('')
    compare(last.graph)
  }
  function pick(uid,kind){
    priority.current=uid
    if(kind!=='preview')expand(false)
    select(uid);detail(small&&kind!=='preview');saveFail('')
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
    const resize=()=>{
      const compact=dialog.clientWidth<940
      narrow(compact)
      if(!compact)detail(false)
    }
    resize()
    window.addEventListener('resize',resize)
    if(origin.uid)find({uid:origin.uid})
    return ()=>{++ticket.current;window.removeEventListener('resize',resize);dialog.close()}
  },[])
  const focus=small&&inspect&&!!item
  const atRoot=!path.length&&!origin.uid
  const pending=total>done
  return createPortal(<dialog ref={modal} className={'rel-map'+(wide?' pg-wide':'')} aria-label="関連論文マップ" onCancel={e=>{e.preventDefault();if(wide)expand(false);else if(!saving)close()}}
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
      <div className={'rm-grid'+(focus?' rm-focus':'')+(!item?' pg-empty':'')}>
        <div className="rm-left">
          <div className="rm-tools">
            <div className="rm-switch">
              {[['graph',Network,'マップ'],['score',List,'関連度順'],['recent',List,'新しい順']].map(([k,Icon,label])=>
                <button key={k} onClick={()=>{if(k!=='graph')expand(false);display(k)}} aria-pressed={view===k}><Icon/>{label}</button>)}
            </div>
            <select aria-label="関連度の重み付け" title="関連度の重み付け" value={profile} onChange={e=>weight(e.target.value)}>
              {Object.entries(profiles).map(([k,p])=><option key={k} value={k}>{p.name}</option>)}
            </select>
            <label><input type="checkbox" checked={oa} onChange={e=>onlyOA(e.target.checked)}/>OAのみ</label>
            <b>{items.length!==total?items.length+" / "+total:total}件</b>
          </div>
          {graph.warnings.length>0&&<div className="rm-warning">{graph.warnings.join(' ')}</div>}
          {wide&&!available.length&&<button onClick={()=>expand(false)}>詳細欄を戻す</button>}
          {available.length?(view==='graph'?<MapView key={graph.map} graph={graph} items={items} selected={item&&keyOf(item)} onPick={pick} judging={judging}
            threshold={threshold} filter={filter} profile={profile} workspace={graph.workspace} small={small} wide={wide} expand={value=>{detail(false);expand(value)}}/>:
            <ListView items={items} sort={view} selected={keyOf(item)} onPick={pick}/>):
            <div className="rm-wait"><Search/><b>{oa?'公開論文がありません':'該当する文献が見つかりません'}</b>
              <span>{oa?'「OAのみ」を解除するとすべての候補を表示できます。':'検索の経路を変えるか、起点の書誌情報を確認してください。'}</span>
              {scope!=='all'&&<button onClick={()=>find(current,'all')}>すべての経路で探索</button>}
            </div>}
          {total>0&&<div className="rm-progress">
            <div><Sparkles/><span aria-live="polite">AI判定　{done} / {total}件</span><progress value={done} max={total}/>
              {pending?<button onClick={()=>judging?stop():compare(graph)}>{judging?<><Pause/>停止</>:<><Play/>{aiError?'再試行':'再開'}</>}</button>:<span><Check/>完了</span>}
            </div>
            {aiError&&<small role="alert">{aiError}</small>}
          </div>}
        </div>
        {focus&&<button className="rm-return" onClick={()=>detail(false)}><ArrowLeft/>候補に戻る</button>}
        {item&&!wide&&(!small||focus)&&<Inspector item={item} seed={graph.seed} saving={saving} save={save} busy={saving} error={saveErr}
           judging={judging===keyOf(item)} reroot={()=>find({map:graph.map,uid:keyOf(item)},'all',limit,true)}/>}
      </div>
    </>}
  </dialog>,document.body)
}

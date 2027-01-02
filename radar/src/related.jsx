import React, {useEffect, useRef, useState} from 'react'
import {createPortal} from 'react-dom'
import {ArrowLeft, ArrowUpRight, BookOpen, Check, ChevronRight, CircleHelp, ExternalLink, List,
  LoaderCircle, Network, Pause, Play, Plus, ListChecks, Search, Sparkles, X} from 'lucide-react'
import {api} from './ui'
import {MapView} from './paper-graph'
import {GraphImport} from './graph-import'
import {mergeGraph,projectGraph,keyOf,pdfText,hasPDF} from './graph-data.mjs'
import {saved,exists} from './books'
import {author,year,channels,tone,why,labels,profiles} from './graph-metrics.mjs'

const names = {similar:'PubMed 関連',references:'起点の参考文献',cited:'起点を引用',title:'タイトルの一致'}
const directions = {all:'すべての経路',similar:'関連論文',references:'起点の参考文献',cited:'起点を引用'}
const routeNames=item=>item.routes.map(k=>item.source?names[k].replace("起点","比較元"):names[k]).join("・")

function ListView({items,sort,selected,onPick}){
  const rows=[...items].sort((a,b)=>sort==='recent'?
    (b.paper.date||'').localeCompare(a.paper.date||''):(b.score??-1)-(a.score??-1))
  return <div className="rm-list">
    {rows.map(item=>{
      const p=item.paper
      return <button key={p.uid} aria-pressed={selected===p.uid} onClick={()=>onPick(p.uid)}>
        <strong style={{color:tone(item)}}>{item.ai?'':'≈'}{item.score??'–'}</strong>
        <span><small>{author(p)}　{year(p)}　{p.oa?'OA　':''}{routeNames(item)}　{pdfText(item.pdf)}{item.saved?'　✓ 登録済み':''}</small>{p.title}</span>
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

function Inspector({seed,item,save,reroot,saving,busy,judging,lines,factor}){
  const {paper:p,ai}=item
  return <aside className="rm-detail">
    <div className="rm-copy" key={item.pair}>
      {item.source&&<div className="pg-base" title={seed.title}><b>比較元 A</b>{seed.title}</div>}
      <div className="rm-meta"><span style={{color:tone(item)}}>{routeNames(item)}</span>
        <span className={hasPDF(item.pdf)?'pg-ok':''} title="端末の保存状況と公開PDFの先頭を確認します。">{pdfText(item.pdf)}</span>
        {p.oa&&<span>OA</span>}<small>{year(p)}</small></div>
      <h3>{p.title}</h3>
      <div className="rm-byline" title={p.authors}>{author(p)}{p.authors?.includes(',')?' et al.':''}　{p.journal}</div>
      {p.doi&&<a href={'https://doi.org/'+encodeURI(p.doi)} target="_blank" rel="noopener noreferrer">DOI {p.doi} <ArrowUpRight/></a>}
      <div className="rm-judgment">
        <div className="rm-score"><Sparkles/>{ai?'関連度':'暫定の関連度'}
          <strong>{item.score??'–'}<span> / 100</span></strong>
        </div>
        <div className="rm-meter"><i style={{width:(item.score??0)+'%',background:tone(item)}}/></div>
        {lines>1&&<div className="pg-bars">
          {channels(item,lines).map(f=><div key={f.id} data-active={factor===f.id} style={{'--band':f.color}}>
            <b>{f.name}</b><span><i style={{width:(f.value||0)+'%'}}/></span><em>{f.text}</em>
          </div>)}
          <small>問い・対象・手法はAI判定、タイトルと抄録は各文の共通語から算出します。{lines===7?'PubMed関連・直接引用は確認できたときだけ表示します。':''}「—」は未判定です。</small>
        </div>}
        {ai&&lines===1&&<div className="pg-breakdown">{item.parts.map((part,i)=>
          <span key={i}>{labels[i]}<b>{part===null?'–':Number(part.toFixed(1))}</b><em> / {item.evidence.overlap===null?(i===3?'–':item.weights[i]*1.25):item.weights[i]}</em></span>)}</div>}
        <h4>なぜ近いのか</h4><p>{why(item)}</p>
        {!!item.evidence.shared.length&&<div className="pg-words" aria-label="共通語">{item.evidence.shared.map(w=><span key={w}>{w}</span>)}</div>}
        {ai?<>
          <h4>研究の違い</h4><p>{ai.difference}</p>
          <div className="rm-question"><h4><CircleHelp/>研究のギャップを探る問い</h4><p>{ai.question}</p></div>
          <small>比較元をA、選択した論文をBとして比較。{seed.abstract&&p.abstract?'タイトルと抄録を使用。':'抄録がない論文はタイトルのみ使用。'}AIの解釈と問いは原文でご確認ください。</small></>:
          <small>{judging?'AIがこの論文を比較中です。':'AI判定前です。'}暫定点はタイトル・抄録の共通語から計算します。AI判定後に問い・対象・手法の評価を反映します。</small>}
        <details className="pg-explain"><summary>点数と線の太さの見方</summary>
          <p>「概算（≈）」はタイトルと抄録の語の重なりです。タイトルの語の基本の重みは抄録の4倍です。AI判定後は共通語を20点、問い・対象・手法を合計80点として集計します。比較できる語がない場合はAIのみで換算します。</p>
          <p>総合1本では合計点が高いほど太く、色は探索経路です。5本・7本では色が根拠の種類、太さが各項目の一致度です。0点・未確認の項目は描かず、全項目が未確認か0点なら灰色の細線を表示します。7本表示のPubMed関連・直接引用は有無だけを表し、総合点に加算しません。</p>
        </details>
      </div>
      <Abstract p={p} name="候補（B）"/><Abstract p={seed} name="比較元（A）"/>
    </div>
    <div className="rm-actions">
      <button className="rm-primary rm-save" onClick={save} disabled={saving}>{item.saved?<><Check/>リストに追加</>:<><Plus/>文献管理に追加</>}</button>
      <button className="rm-next" disabled={busy} onClick={reroot}><Network/>この論文から拡張</button>
    </div>
  </aside>
}

export function Related({origin,data,update,close}){
  const modal=useRef(), ticket=useRef(0), priority=useRef('')
  const [graph,writeGraph]=useState(null),[path,trail]=useState([])
  const [query,type]=useState(origin.query||origin.doi||origin.title||'')
  const [editing,edit]=useState(!origin.uid)
  const [limit,count]=useState(10),[scope,restrict]=useState('all')
  const [busy,searching]=useState(false),[judging,judge]=useState('')
  const [err,fail]=useState(''),[aiError,aiFail]=useState(''),[saveErr,saveFail]=useState('')
  const [message,inform]=useState(''),[saving,store]=useState(false),[importing,showImport]=useState(null)
  const [view,display]=useState('graph'),[oa,onlyOA]=useState(false)
  const [picked,select]=useState(''),[pair,selectLink]=useState(''),[small,narrow]=useState(false)
  const [inspect,detail]=useState(false),[wide,expand]=useState(false)
  const [profile,weight]=useState('balanced'),[threshold,filter]=useState(0)
  const [lines,setLines]=useState(1),[width,setWidth]=useState(1),[factor,emphasize]=useState('')
  const [pdfs,mark]=useState({}),[registered,register]=useState({})
  const {rows,available,items,links}=projectGraph(graph,profile,oa,view==='graph'?threshold:0,pdfs,registered)
  const chosen=items.find(it=>keyOf(it)===picked)||items[0]
  const item=chosen&&(links.find(it=>it.pair===pair&&keyOf(it)===keyOf(chosen))||chosen)
  const papers=rows.filter(row=>!row.extra)
  const done=rows.filter(v=>v.ai).length,total=rows.length
  const focus=small&&inspect&&!!item
  function stop(){
    ++ticket.current
    judge('');searching(false)
  }
  async function compare(map){
    const run=++ticket.current
    aiFail('')
    const todo=map.relations.filter(v=>!v.ai)
    while(todo.length){
      const index=todo.findIndex(v=>v.pair===priority.current)
      const [row]=todo.splice(Math.max(0,index),1)
      const uid=keyOf(row)
      judge(row.pair)
      try{
        const ai=await api('related',{op:'judge',map:map.map,uid,source:row.source})
        if(ticket.current!==run)return
        writeGraph(last=>({...last,relations:last.relations.map(v=>v.pair===row.pair?{...v,ai}:v)}))
      }catch(e){
        if(ticket.current!==run)return
        aiFail(e.message)
        break
      }
    }
    judge('')
  }
  async function find(args,branch=false){
    if(busy||saving)return
    stop()
    const run=ticket.current
    searching(true);fail('');aiFail('');saveFail('');inform('')
    try{
      const result=await api('related',{...args,op:branch?'expand':'find',scope,limit})
      if(run!==ticket.current)return
      if(graph)trail(old=>[...old,{graph,picked,pair,scope,limit,oa,profile,threshold}].slice(-20))
      const next=mergeGraph(result,branch?graph:null,branch?graph.args:args)
      if(branch){
        const count=next.relations.length-graph.relations.length
        inform(result.added+'件の論文と'+count+'本のつながりを追加しました。')
      }else{
        select('');selectLink('')
      }
      filter(0);onlyOA(false);writeGraph(next);detail(false);edit(false)
      priority.current='';display('graph');searching(false)
      if(next.relations.length)compare(next)
    }catch(e){
      if(run!==ticket.current)return
      fail(e.message);searching(false)
    }
  }
  function back(){
    stop()
    const last=path.at(-1)
    trail(path.slice(0,-1))
    writeGraph(last.graph);select(last.picked);selectLink(last.pair);detail(false)
    count(last.limit);restrict(last.scope);onlyOA(last.oa);filter(last.threshold);weight(last.profile)
    fail('');aiFail('');saveFail('');inform('');edit(false)
    compare(last.graph)
  }
  function pick(uid,kind,link,channel){
    const it=items.find(it=>keyOf(it)===uid)
    priority.current=link||it?.pair||''
    if(kind!=='preview')expand(false)
    select(uid);selectLink(link||'');emphasize(channel||'')
    detail(small&&kind!=='preview');saveFail('')
  }
  function beginImport(uid){
    saveFail('');showImport({uid})
  }
  async function save(uids,destinations,pdf){
    store(true);saveFail('')
    try{
      const result=await api('related',{op:'import',map:graph.map,uids,destinations,pdf})
      register(old=>({...old,...result.registered}))
      mark(old=>({...old,...Object.fromEntries(result.pdfs.map(uid=>[uid,'saved']))}))
      update(await api('papers'))
      showImport(null)
      inform(uids.length+'件を登録しました。新規 '+result.added+'件'+(destinations.length?' · リスト '+destinations.length+'件':'')+(pdf?' · PDF保存済み '+result.pdfs.length+'件':''))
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
    const observer=new ResizeObserver(resize)
    observer.observe(dialog)
    return ()=>{++ticket.current;observer.disconnect();dialog.close()}
  },[])
  useEffect(()=>{
    if(!graph)return
    let quit=false
    const queue=papers.filter(row=>!pdfs[keyOf(row)]&&row.pdf!=='saved')
    async function probe(){
      while(!quit&&queue.length){
        const row=queue.shift(),uid=keyOf(row)
        let status=row.pdf
        try{
          const file=saved({uid:row.libraryUid||uid})
          if(file&&await exists(file))status='saved'
          if(!quit&&!status)status=(await api('related',{op:'pdf',map:graph.map,uid})).pdf
        }catch{status='unknown'}
        if(!quit)mark(old=>old[uid]==='saved'?old:{...old,[uid]:status})
      }
    }
    for(let i=0;i<3;i++)probe()
    return ()=>{quit=true}
  },[graph?.map])
  function extend(uid=''){
    find({map:graph.map,uid},true)
  }
  const start=()=>find(editing?{query:query.trim()}:{uid:origin.uid})
  return createPortal(<dialog ref={modal} className={'rel-map'+(wide?' pg-wide':'')+(graph?'':' pg-startup')} aria-label="関連論文マップ"
    onCancel={e=>{e.preventDefault();if(importing){if(!saving)showImport(null)}else if(wide)expand(false);else close()}}
    onKeyDown={e=>e.stopPropagation()}>
    <div className="rm-top">
      <div className="rm-symbol"><Network/></div>
      <h2>関連論文マップ</h2>
      {path.length>0&&<button onClick={back} disabled={busy||saving} title="直前の拡張・探索を戻す"><ArrowLeft/>戻す</button>}
      <div className="rm-space"/>
      {papers.length>0&&<button className="pg-import" disabled={busy||saving} onClick={()=>beginImport('')}><ListChecks/>まとめて登録</button>}
      <select aria-label="検索の経路" value={scope} disabled={busy||saving} onChange={e=>restrict(e.target.value)}>
        {Object.entries(directions).map(([key,v])=><option key={key} value={key}>{v}</option>)}
      </select>
      <select aria-label="候補の上限" title="1回の探索で追加する件数" disabled={busy||saving} value={limit} onChange={e=>count(+e.target.value)}>
        {Array.from({length:31},(_,i)=><option key={i} value={i}>{i}件</option>)}
      </select>
      <button className="rm-close" aria-label="マップを閉じる" onClick={close} disabled={saving}><X/></button>
    </div>
    {err&&<div className="rm-error" role="alert">{err}</div>}
    {editing&&<form className="rm-form" onSubmit={e=>{e.preventDefault();start()}}>
      <input type="search" required aria-label="起点のタイトル・DOI・PMID" placeholder="論文タイトル、DOI、PMID または PMCID" maxLength="500" value={query} onChange={e=>type(e.target.value)}/>
      <button className="rm-primary" disabled={busy||!query.trim()||saving}><Search/>{graph?'別の起点で探索':'探索'}</button>
    </form>}
    {!graph?<div className="rm-wait">
      {busy?<><LoaderCircle className="rm-spin"/><b>関連する文献を探しています…</b><span>{origin.title||query}</span><button onClick={stop}>中止</button></>:
        <div className="pg-start">
          <Network size={30}/><small>JSPaper ・ 探索の起点</small>
          <h3>{editing?query||'論文タイトルやDOIを入力してください。':origin.title}</h3>
          <p>右上で件数と経路を選びます。0件では起点だけを表示し、あとから枝を追加できます。</p>
          {!editing&&<button className="rm-primary" onClick={start}><Search/>{limit?limit+'件を探索':'起点だけを表示'}</button>}
          <small>識別子・検索語はPubMedとEurope PMCへ送信します。公開PDFのリンク先に接続して入手可否を確認します。AI判定は端末内で行います。</small>
        </div>}
    </div>:<>
      <div className="rm-origin">
        <span>JSPaper</span><b title={graph.seed.title}>{graph.seed.title}</b>
        <button title="起点を変更" aria-label="起点を変更" disabled={busy||saving} onClick={()=>{type(graph.seed.doi||graph.seed.title);edit(!editing)}}><Search/></button>
        <button title="最初の起点から枝を追加" disabled={busy||saving||!limit} onClick={()=>extend()}><Plus/>起点から拡張</button>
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
            <b>{items.length!==papers.length?items.length+" / "+papers.length:papers.length}件 · つながり {links.length}本</b>
          </div>
          {graph.warnings.length>0&&<div className="rm-warning">{graph.warnings.join(' ')}</div>}
          {busy?<div className="pg-notice" role="status"><LoaderCircle className="rm-spin"/>枝を追加中…<button onClick={stop}>中止</button></div>:
            message&&<div className="pg-notice" role="status">{message}<button aria-label="通知を閉じる" onClick={()=>inform('')}><X/></button></div>}
          {view==='graph'?<MapView key={graph.rootKey} graph={graph} items={items} links={links}
            pair={item?.pair} selected={item&&keyOf(item)} onPick={pick} judging={rows.find(it=>it.pair===judging)?.paper.uid}
            lines={lines} setLines={n=>{setLines(n);emphasize('')}} weight={width} setWeight={setWidth}
            threshold={threshold} filter={filter} profile={profile} workspace={graph.workspace} small={small} wide={wide} expand={value=>{detail(false);expand(value)}}/>:
            <ListView items={items} sort={view} selected={item&&keyOf(item)} onPick={pick}/>}
          {!available.length&&<div className="pg-notice">{oa?'公開論文がありません。「OAのみ」を解除してください。':!limit?'右上で追加件数を選び、「起点から拡張」を押してください。':'この経路に候補はありません。経路を変えて再度お試しください。'}</div>}
          {total>0&&<div className="rm-progress">
            <div><Sparkles/><span aria-live="polite">AI判定　{done} / {total}本</span><progress value={done} max={total}/>
              {done<total?<button disabled={busy} onClick={()=>judging?stop():compare(graph)}>{judging?<><Pause/>停止</>:<><Play/>{aiError?'再試行':'再開'}</>}</button>:<span><Check/>完了</span>}
            </div>
            {aiError&&<small role="alert">{aiError}</small>}
          </div>}
        </div>
        {focus&&<button className="rm-return" onClick={()=>detail(false)}><ArrowLeft/>候補に戻る</button>}
        {item&&!wide&&(!small||focus)&&<Inspector item={item} seed={item.base} saving={saving} save={()=>beginImport(keyOf(item))}
           busy={busy||saving||!limit} lines={lines} factor={factor} judging={judging===item.pair} reroot={()=>extend(keyOf(item))}/>}
      </div>
    </>}
    {importing&&<GraphImport items={papers} active={importing.uid} data={data} save={save} busy={saving} error={saveErr} close={()=>showImport(null)}/>}
  </dialog>,document.body)
}

import React,{useState,useEffect,useRef} from 'react'
import {CalendarDays,ChevronRight,Library,FolderPlus,CheckCheck,ArrowDownToLine,Settings2,X,Languages,BookOpen,FileCheck,ChartNoAxesColumn} from 'lucide-react'
import {Lens} from './lens'
import {Meter,Dial} from './meter'
import {publications} from './meter-data.mjs'
import {Modal,notice,fail} from './ui'
import {dayKey,readIn} from './library'
import {useReaders} from './readers'
import {getPDF,hash,saved} from './books'
function Ring({n,total,label,onClick,caption}){
 const ratio=Math.min(100,100*n/Math.max(1,total))
 return <button className="lib-ring" style={{'--pct':ratio+'%'}} onClick={onClick} title={caption}>
  <span>{label}</span><strong>{n}<small> 本</small></strong><small>{caption}</small>
 </button>
}
export function Metrics({dial,shelf,d,rows,all,manual,themes,genres,jump}){
 const [tab,pick]=useState(dial.change?'掲載数':'読了')
 const [goal,edit]=useState(null)
 const months=Array.from({length:6},(_,i)=>{
  const a=new Date(),key=dayKey(new Date(a.getFullYear(),a.getMonth()+i-5,1)).slice(0,7)
  return {key,n:Object.keys(d.readingLog).filter(k=>readIn(d,k,key)).length}
 })
 const max=Math.max(1,...months.map(x=>x.n))
 const cats=tab==='ジャンル'?[...genres].sort((a,b)=>b.members.size-a.members.size):tab==='カテゴリー'?manual:themes
 const unique=new Set(cats.flatMap(c=>[...c.members])).size
 const largest=Math.max(1,...cats.map(c=>c.members.size))
 return <div className="lib-metrics">
 <div className="lib-segments" aria-label="統計の種類"><Lens target="button[aria-pressed=true]"/>{['読了','ジャンル','カテゴリー','テーマ','掲載数'].map(x=><button key={x} aria-pressed={x===tab} onClick={()=>pick(x)}>{x}</button>)}</div>
 {tab==='読了'?<div className="lib-graph">
  {!dial.change?<div className="goal-dial"><Dial dial={dial}/></div>:<Ring n={shelf.readIds.size} total={d.goal} label="今月の読了" caption={'目標 '+d.goal+' 本'} onClick={()=>jump('read',shelf.month)}/>}
  <div className="lib-stats">
   <div className="row between"><b>月別の読了数</b><button onClick={()=>edit(d.goal)} title="月の読了目標を設定"><Settings2 size={15}/></button></div>
   <div className="lib-months">{months.map(({key,n})=><button key={key} title={key+'　'+n+'本'} onClick={()=>jump('read',key)}>
    <span>{n}</span><i style={{height:n?Math.max(5,32*n/max):2,opacity:n?1:.28}}/><small>{Number(key.slice(5))}月</small></button>)}</div>
  </div>
 </div>:tab==='掲載数'?<Meter dial={dial} series={publications(rows)}/>:<div className="lib-graph">
  <Ring n={unique} total={all.length} label="分類済み" caption={'全 '+all.length+' 本'} onClick={()=>jump('all')}/>
  <div className="lib-cats scroll">{cats.map(c=><button key={c.id} onClick={()=>tab==='ジャンル'?jump('genre',c.id):tab==='カテゴリー'?jump('folder',c.id):jump('theme',c.name)}>
   <span className="cut">{c.name}</span><b>{c.members.size}</b>
   <i style={{background:c.color,width:(100*c.members.size/largest)+'%'}}/>
  </button>)}
  {!cats.length&&<small>「分類」から追加できます。</small>}</div>
 </div>}
 {(tab==='掲載数'||(!dial.change&&tab==='読了')||dial.value!==dial.reset&&dial.change)&&<div className="dial-info"><span>{dial.caption}</span>{dial.change&&dial.value!==dial.reset&&<button onClick={()=>dial.change(dial.reset)}>戻す</button>}</div>}
 {goal!==null&&<Modal title="月の読了目標" close={()=>edit(null)}><div className="stack">
  <p>「読書済みにする」を押した月に1本として数えます。同じ文献を翌月に読み返すと、その月にも記録できます。</p>
  <label className="row">毎月<input type="number" min="1" max="999" value={goal} onChange={e=>edit(Number(e.target.value))}/> 本</label>
  <button className="primary" disabled={!(Number.isInteger(goal)&&goal>=1&&goal<=999)} onClick={async()=>{if(await shelf.change('goal',{value:goal}))edit(null)}}>目標を保存</button>
 </div></Modal>}
 </div>
}
export function BatchBar({papers,clear,organize,reference,genre,shelf}){
 const {enqueue}=useReaders()
 const [preview,review]=useState(false)
 const [job,set]=useState(null),ctrl=useRef(null)
 useEffect(()=>()=>ctrl.current?.abort(),[])
 async function begin(){
  if(!papers.length||job?.running)return
  const files=[],failed=[],signal=(ctrl.current=new AbortController()).signal
  const total=papers.length
  let size=0
  const update=(done,label)=>set({running:true,done,total,label})
  try{
   for(const p of papers){
    signal.throwIfAborted()
    update(files.length+failed.length,'PDFを確認中')
    try{
     const file=await getPDF(p,signal),id=await hash(file)
     if(saved(p)&&saved(p)!==id)throw Error('保存時と異なるPDFです。精読画面で確認してください。')
     if(size+file.size>536870912)throw Error('合計512 MBを超える分は次回に分けてください。')
     size+=file.size
     files.push({paper:p,file,id})
    }catch(e){signal.throwIfAborted();failed.push(p.title+'　'+e.message)}
   }
   update(total,'Folioに登録中')
   const added=files.length?await enqueue(files,signal):[]
   for(const x of files)if(!added.includes(x))failed.push(x.paper.title+'　登録できませんでした。')
   set({total,failed,label:'翻訳待ち一覧に '+added.length+' / '+total+' 件を確認。'+(added.length?'Folioで設定を確認し、開始してください。':'')})
   if(added.length)clear(added.map(x=>x.paper.uid))
  }catch(e){set({failed,label:signal.aborted?'PDFの確認を停止しました。':e.message})}
 }
 if(!papers.length&&!job)return null
 return <div className="lib-bulk">
  {papers.length>0&&!job?.running&&<div className="row wrap">
   <button className="lib-cancel" onClick={()=>clear()} title="選択を解除"><X size={14}/></button>
   <button className="lib-cancel" onClick={()=>review(true)} title="選択した論文を確認">{papers.length}件を確認</button>
   {preview&&<Modal title="選択中の文献" close={()=>review(false)}><div className="stack">
    {papers.map(p=><div className="row" key={p.uid}><span className="grow">{p.title}</span><button className="btn" onClick={()=>{if(papers.length===1)review(false);clear([p.uid])}}>外す</button></div>)}
    <button className="primary" onClick={()=>review(false)}>確認</button>
   </div></Modal>}
   <button className="btn" onClick={reference}><BookOpen size={15}/>参考文献に追加</button>
   <button className="btn" onClick={genre}><Library size={15}/>ジャンル</button>
   <button className="btn" onClick={organize}><FolderPlus size={15}/>分類</button>
   <button className="btn" onClick={()=>shelf.mark(papers.filter(p=>!shelf.readIds.has(p.uid)).map(p=>p.uid),true)} disabled={papers.every(p=>shelf.readIds.has(p.uid))}><CheckCheck size={15}/>読書済みにする</button>
   <button className="primary" onClick={begin}><Languages size={16}/>バッチ設定へ</button>
  </div>}
  {job?.running?<div role="status" className="row"><span>{job.label}　{job.done}/{job.total}</span><progress className="grow" value={job.done} max={job.total}/>{job.done<job.total&&<button onClick={()=>ctrl.current.abort()}>中止</button>}</div>:job&&<>
   <div className="row between"><small role="status">{job.label}</small><button aria-label="通知を閉じる" onClick={()=>set(null)}><X size={14}/></button></div>
   {!!job.failed?.length&&<details><summary>未登録 {job.failed.length}件</summary>{job.failed.map((v,i)=><p key={i}>{v}</p>)}</details>}
  </>}
 </div>
}
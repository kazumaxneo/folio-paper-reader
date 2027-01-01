import React,{useState,useEffect,useRef,useMemo} from 'react'
import {Pencil,Trash2,FolderPlus,Plus,CheckCheck,ChevronDown,BookMarked,ListChecks,Layers,ChevronRight,Settings2,BrainCircuit,Download,CalendarDays,RefreshCw,X,Check,ArrowRight,FileText,Sparkles,Folder,Files,Library,Inbox,Bookmark,NotebookPen,Image,Languages} from 'lucide-react'
import {api,Modal,notice,fail,Busy} from './ui'
import {Lens} from './lens'
import {Meter} from './meter'
import {publications} from './meter-data.mjs'
import {useReaders} from './readers'
import {bookId,indexBooks,hash,getPDF,saved} from './books'

export const views=[
 ['all','すべての論文',Library],['digest','AI新着',Sparkles],['unread','未読',Inbox],
 ['saved','保存済み',Bookmark],['read','今月の読了',CheckCheck],['pdf','PDFあり',FileText],
 ['results','訳文・図解あり',Languages],['tool','ブログ候補',NotebookPen]
]
export const tones=['#6359d7','#148998','#338568','#c47e2c','#bf5371','#487aba','#8458a6']
export function dayKey(date=new Date()){
 return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')
}
export const readIn=(d,id,month)=>!!d?.readingLog[id]?.some(x=>x.startsWith(month))
export function useShelf(d,set){
 const [progress,save]=useState({})
 const {revision,setReadState}=useReaders()
 const [today,tick]=useState(dayKey())
 const [status,report]=useState({})
 const stamp=useRef(null)
 const month=today.slice(0,7)
 useEffect(()=>{
  const timer=setInterval(()=>tick(dayKey()),30000)
  return ()=>clearInterval(timer)
 },[])
 useEffect(()=>{
  if(!d)return
  let disposed=false
  indexBooks(d.papers.map(p=>({uid:p.uid,cache:d.pdfs[p.uid]}))).then(x=>{if(!disposed)save(x)}).catch(fail)
  return ()=>{disposed=true}
 },[revision,d?.papers,d?.pdfs])
 async function change(op,data){
  try{
   const next=await api('papers',{op,...data});set(next);return next
  }catch(e){fail(e);return null}
 }
 const readIds=useMemo(()=>new Set(Object.keys(d?.readingLog||{}).filter(i=>readIn(d,i,month))),[d?.readingLog,month])
 async function mark(ids,value){
  if(await change('reading',{ids,value}))notice(value?'今月の読了に記録しました。':'今月の読了を取り消しました。')
 }
 useEffect(()=>{setReadState({ids:readIds,mark})},[readIds])
 async function poll(op,manual=false){
  const r=await api('papers',{op,manual})
  if(stamp.current!==null&&r.stamp!==stamp.current){
   stamp.current=r.stamp
   const next=await api('papers');set(next)
   if(r.phase==='完了')notice('AI新着 '+next.digest.ids.length+'件 · PDF '+next.digest.downloaded+'件')
   else notice(r.phase,true)
  }
  stamp.current=r.stamp
  report(r)
  return r
 }
 useEffect(()=>{
  if(!d)return
  let timer,closed=false
  async function watch(op){
   try{
    const r=await poll(op)
    if(!closed)timer=setTimeout(()=>watch(r.running?'pulse':'discover'),r.running?1400:60000)
   }catch(e){if(!closed)timer=setTimeout(()=>watch('pulse'),14000)}
  }
  watch('discover')
  return ()=>{closed=true;clearTimeout(timer)}
 },[!!d,!!status.running])
 async function start(){
  try{await poll('discover',true)}catch(e){fail(e)}
 }
 async function stop(){try{await poll('stop');notice('現在の処理が終わり次第停止します。')}catch(e){fail(e)}}
 return {progress,change,month,readIds,mark,status,start,stop}
}
export function collections(d,all){
 const manual=(d?.collections||[]).map((c,i)=>({...c,color:tones[i%tones.length],members:new Set(c.ids)}))
 const themes=(d?.topics||[]).map(([name,terms],i)=>({id:'theme-'+i,name,terms,color:tones[i%tones.length],members:new Set(all.filter(p=>p.topics.includes(name)).map(p=>p.uid))}))
 return {manual,themes}
}
export function makeSections(rows,groups){
 const seen=new Set(),out=[]
 for(const g of groups){
  const items=rows.filter(a=>g.members.has(a.uid))
  items.forEach(a=>seen.add(a.uid))
  if(items.length)out.push({...g,items})
 }
 const rest=rows.filter(p=>!seen.has(p.uid))
 if(rest.length)out.push({id:'other',name:'未分類',items:rest,color:'#697789'})
 return out
}
export const PAGE_SIZE=50
export function Section({group:g,entry,select,checked}){
 const [limit,show]=useState(PAGE_SIZE)
 const [fold,toggle]=useState(false)
 return <div className="lib-group gliding">
  {!fold&&<Lens target=".entry.selected"/>}
  <div className="lib-group-label">
   <button onClick={()=>toggle(!fold)} aria-expanded={!fold}>{fold?<ChevronRight size={15}/>:<ChevronDown size={15}/>}<i className="dot" style={{background:g.color}}/><span className="cut">{g.name}</span><small>{g.items.length}</small></button>
   <button onClick={()=>select(g.items)}>{checked?'選択解除':'まとめて選択'}</button>
  </div>
  {!fold&&g.items.slice(0,limit).map(entry)}
  {!fold&&g.items.length>limit&&<button className="btn" onClick={()=>show(n=>n+PAGE_SIZE)}>さらに表示（残り {g.items.length-limit} 件）</button>}
 </div>
}

export function Folders({d,ids,change,close,jump,item}){
 const [name,input]=useState(item?.name||''),[id,edit]=useState(item?.id||''),[working,set]=useState(false),[error,warn]=useState('')
 async function run(action,group){
  set(true);warn('')
  try{
   const n=name.trim()
   if(['new','rename'].includes(action)&&(!n||d.collections.some(g=>g.id!==id&&g.name.toLowerCase()===n.toLowerCase())))return warn('別のカテゴリー名を入力してください。')
   const x=await change('collection',{action,ids,id:group?.id||id,name:n})
   if(!x)return warn('変更を保存できませんでした。')
   if(action==='new'||action==='rename'){edit('');input('')}
   if(action==='delete'){jump('');edit('');input('')}
  }finally{set(false)}
 }
 return <Modal title={ids.length?ids.length+'件をカテゴリーで整理':'カテゴリー管理'} close={close}>
 <div className="stack lib-fold">
  <p className="hint">{ids.length?'同じ論文を複数のカテゴリーに入れられます。取り外しても論文や訳文は残ります。':'研究テーマや投稿先ごとに整理できます。論文のチェック欄からまとめて追加できます。'}</p>
  <form className="row" onSubmit={e=>{e.preventDefault();run(id?'rename':'new')}}>
    <input className="grow" aria-label="カテゴリー名" maxLength={40} placeholder="新しいカテゴリー名" value={name} onChange={e=>input(e.target.value)} autoFocus/>
    {id&&<button type="button" className="icon" aria-label="編集を取り消す" onClick={()=>{edit('');input('')}}><X size={15}/></button>}
    <button className="primary" disabled={working||!name.trim()}><Plus size={16}/>{id?'変更':ids.length?'作成して追加':'作成'}</button>
  </form>
  {error&&<span role="alert">{error}</span>}
  {d.collections.map((g,i)=>{
    const count=ids.filter(k=>g.ids.includes(k)).length
    return <div className="row wrap lib-folder" key={g.id}>
     <i className="dot" style={{background:tones[i%tones.length]}}/>
     <button className="grow cut" onClick={()=>{jump(g.id);close()}}>{g.name}　{g.ids.length}</button>
     {!!ids.length&&<>
      {count<ids.length&&<button className="btn" disabled={working} onClick={()=>run('add',g)}>追加</button>}
      {!!count&&<button className="btn" disabled={working} onClick={()=>run('remove',g)}>{count}件を外す</button>}
     </>}
     <button className="icon" aria-label={g.name+' の名前を変更'} onClick={()=>{edit(g.id);input(g.name)}}><Pencil size={15}/></button>
     <button className="icon" disabled={working} aria-label={g.name+' を削除'} onClick={()=>{if(confirm('「'+g.name+'」のカテゴリーだけを削除しますか？ 論文は残ります。'))run('delete',g)}}><Trash2 size={15}/></button>
    </div>
  })}
  <button className="btn" onClick={close}>完了</button>
 </div></Modal>
}
const rangeLabels={month:'今月',7:'過去7日',30:'過去30日',90:'過去90日',365:'過去365日'}
export const describe=c=>c?(c.topic||'全テーマ')+' · '+rangeLabels[c.period]+' · '+(c.rank==='ai'?'AI関連度順':'新着順')+' '+c.limit+'件まで':''
export function Discovery({d,shelf,close,jump}){
 const [v,set]=useState(d.discovery),[busy,lock]=useState(false)
 const setKey=(k,value)=>set(o=>({...o,[k]:value}))
 const cfg=d.digest
 async function save(run){
  lock(true)
  const x=await shelf.change('preferences',{value:v})
  if(x){
   if(run){jump();await shelf.start()}
   close()
  }
  lock(false)
 }
 return <Modal title="AI新着の条件" close={close}>
 <div className="stack discovery">
  <p className="hint">Europe PMCで初回公開日を検索し、同じ論文をまとめます。キーワードは「テーマ設定」で編集できます。</p>
  <div className="dis-grid">
   <label>ウォッチテーマ<select value={v.topic} onChange={e=>setKey('topic',e.target.value)}><option value="">全テーマ</option>{d.topics.map(([t])=><option key={t}>{t}</option>)}</select></label>
   <label>期間<select value={v.period} onChange={e=>setKey('period',e.target.value)}>{['month','7','30','90','365'].map(k=><option key={k} value={k}>{rangeLabels[k]}</option>)}</select></label>
   <label>取得上限（1〜30件）<input type="number" min={1} max={30} value={v.limit} onChange={e=>setKey('limit',Number(e.target.value))}/></label>
   <label>優先順<select value={v.rank} onChange={e=>set({...v,rank:e.target.value,ai:e.target.value==='ai'||v.ai})}><option value="new">公開日の新しい順</option><option value="ai">AI関連度の高い順</option></select></label>
   <label>自動取得<select value={v.every} onChange={e=>setKey('every',Number(e.target.value))}>{[0,1,7,30].map((x,i)=><option key={x} value={x}>{['手動のみ','毎日','7日ごと','30日ごと'][i]}</option>)}</select></label>
   <label>公開範囲<select value={v.oa?'oa':'all'} onChange={e=>setKey('oa',e.target.value==='oa')}><option value="all">すべての論文</option><option value="oa">オープンアクセスのみ</option></select></label>
  </div>
  <label className="check"><input type="checkbox" checked={v.ai} disabled={v.rank==='ai'} onChange={e=>setKey('ai',e.target.checked)}/>ローカルAIで関連度と理由を付ける</label>
  <label className="check"><input type="checkbox" checked={v.pdf} onChange={e=>setKey('pdf',e.target.checked)}/>取得できる公開PDFをこのPCに自動保存</label>
  <p className="hint">AI関連度順では新しい候補を最大{Math.min(30,2*v.limit)}件評価します。公開PDFはPMCと対応する公開元から取得します。該当する論文が少ないときは期間内の件数のみを表示します。</p>
  <p className="hint">自動取得はアプリを開いたときと起動中に実行します。{d.background?'テーマ設定によりバックグラウンドでも取得します。':''}翻訳と画像生成はFolioで開始したときだけ実行します。</p>
  {cfg.at&&<small>前回　{cfg.at.replace('T',' ')}　{cfg.ids.length}件 · AI評価 {cfg.rated}件 · PDF {cfg.downloaded}件</small>}
  <div className="row wrap"><button className="btn" disabled={busy||shelf.status.running||!(Number.isInteger(v.limit)&&v.limit>0&&v.limit<=30)} onClick={()=>save(false)}>条件を保存</button>
  <button className="primary" disabled={busy||shelf.status.running||!(Number.isInteger(v.limit)&&v.limit>0&&v.limit<=30)} onClick={()=>save(true)}><Sparkles size={16}/>保存して取得</button></div>
 </div></Modal>
}
export function News({d,shelf,settings}){
 const {digest:x}=d,r=shelf.status
 return <div className="lib-digest">
 <div className="row between wrap"><strong>{describe(x.config||d.discovery)}</strong><button className="icon" onClick={settings} title="AI新着の条件"><Settings2 size={16}/></button></div>
 <small>{x.at?x.start+' 〜 '+x.end+'　AI評価 '+x.rated+'件　PDF '+x.downloaded+'件':'条件を選んで最新の論文を取得できます。'}</small>
 {x.missing?.length>0&&<small>公開PDFを取得できなかった論文 {x.missing.length}件は手元のPDFを指定できます。</small>}
 {x.errors?.length>0&&<small>{x.errors.join('　')}</small>}
 {r.phase&&!r.running&&r.phase!=='完了'&&<small role="status">{r.phase}</small>}
 {!r.running&&<button className="btn" onClick={shelf.start}><RefreshCw size={14}/>今すぐ取得</button>}
 </div>
}

import React,{useState,useEffect,useRef,useMemo} from 'react'
import {Pencil,Trash2,FolderPlus,Plus,CheckCheck,ChevronDown,BookMarked,ListChecks,Layers,ChevronRight,Settings2,BrainCircuit,Download,CalendarDays,RefreshCw,X,Check,ArrowRight,FileText,Sparkles,Folder,Files,Library,Inbox,Bookmark,NotebookPen,Image,Languages} from 'lucide-react'
import {api,Modal,notice,fail,Busy} from './ui'
import {GenreForm,SubjectPicker} from './genres'
import {Lens} from './lens'
import {Meter} from './meter'
import {publications} from './meter-data.mjs'
import {useReaders} from './readers'
import {bookId,indexBooks,hash,getPDF,saved} from './books'

export const views=[
 ['all','すべての論文',Library],['pdf','PDFあり',FileText],['digest','AI新着',Sparkles],
 ['unread','未読',Inbox],['read','読書済み',CheckCheck]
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
 async function poll(op,manual=false,params={}){
  const r=await api('papers',{op,manual,...params})
  if((stamp.current!==null||manual)&&r.stamp!==stamp.current&&!r.running){
   stamp.current=r.stamp
   const next=await api('papers');set(next)
   if(r.phase==='完了'&&r.job==='classify')notice(r.message)
   else if(r.phase==='完了')notice('AI新着 '+next.digest.ids.length+'件 · PDF '+next.digest.downloaded+'件'+(next.digest.skippedPdf?' · PDFなしを除外 '+next.digest.skippedPdf+'件':''))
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
  watch(status.running?'pulse':'discover')
  return ()=>{closed=true;clearTimeout(timer)}
 },[!!d,!!status.running])
 async function start(){
  try{await poll('discover',true)}catch(e){fail(e)}
 }
 async function stop(){try{await poll('stop');notice('現在の処理が終わり次第停止します。')}catch(e){fail(e)}}
 async function classify(id,ids,threshold){
  try{await poll('classify',true,{id,ids,threshold});return true}catch(e){fail(e);return false}
 }
 return {progress,change,month,readIds,mark,status,start,stop,classify}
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
export const describe=c=>c?(c.genreIds?.length?('ジャンル別 · '+(c.method==='ai'?'AI判定 '+c.threshold+'点以上':'キーワード')):c.topic||'全テーマ')+' · '+rangeLabels[c.period]+' · '+(c.rank==='ai'?'AI関連度順':'新着順')+' '+(c.genreIds?.length?'各':'')+c.limit+'件まで':''
export function Discovery({d,shelf,close,jump,genreId,breadth,savedBreadth}){
 const defaults={pdfOnly:true,pdf:true,method:'keyword',source:'genre',threshold:60,required:'',avoid:'',genreIds:[]}
 const [v,set]=useState(()=>({...defaults,...d.discovery,breadth,...(genreId?{genreIds:[genreId]}:{})}))
 const [byGenre,choose]=useState(!!v.genreIds.length)
 const [editing,edit]=useState(''),[busy,lock]=useState(false)
 const setKey=(k,value)=>set(o=>({...o,[k]:value}))
 const cfg=d.digest
 const aiFilter=byGenre&&v.method==='ai'
 const useTopic=!byGenre||(aiFilter&&v.source==='theme')
 const invalid=busy||shelf.status.running||!Number.isInteger(v.limit)||v.limit<1||v.limit>30||
  (byGenre&&!v.genreIds.length)||(aiFilter&&!(Number.isInteger(v.threshold)&&v.threshold>0&&v.threshold<=100))
 async function save(run){
  lock(true)
  const value={...v,genreIds:byGenre?v.genreIds:[],topic:useTopic?v.topic:'',threshold:aiFilter?v.threshold:60}
  const x=await shelf.change('preferences',{value})
  if(x){
   savedBreadth(null)
   if(run){jump();await shelf.start()}
   else notice('新着の取得条件を保存しました。')
   close()
  }
  lock(false)
 }
 const themes=<label>ウォッチテーマ<select value={v.topic} onChange={e=>setKey('topic',e.target.value)}><option value="">全テーマ</option>{d.topics.map(([t])=><option key={t}>{t}</option>)}</select></label>
 if(editing)return <Modal title={editing==='new'?'ジャンルを追加':'ジャンルを編集'} close={()=>edit('')}>
  <GenreForm item={d.genres.find(g=>g.id===editing)} genres={d.genres} change={shelf.change}
    onSave={id=>{if(!v.genreIds.includes(id))setKey('genreIds',[...v.genreIds,id]);edit('')}}
    onCancel={()=>edit('')} onDelete={id=>{setKey('genreIds',v.genreIds.filter(i=>i!==id));edit('')}}/>
 </Modal>
 return <Modal title="AI新着の条件" close={close}>
 <div className="stack discovery">
  <label className="exploration">探索範囲　{v.breadth}%　{v.breadth<25?'タイトル限定':v.breadth<=65?'標準':'広く探索'}
   <input aria-label="探索範囲" type="range" min="0" max="100" value={v.breadth} onChange={e=>setKey('breadth',Number(e.target.value))}/>
   <small>候補を調べる数を調整します。25%未満はタイトルに限定します。取得上限は変わりません。</small>
  </label>
  <div className="genre-switch"><button aria-pressed={!byGenre} onClick={()=>choose(false)}>ウォッチテーマ</button><button aria-pressed={byGenre} onClick={()=>choose(true)}>ジャンルで取得</button></div>
  {byGenre?<div className="subject-box stack">
   <SubjectPicker genres={d.genres} ids={v.genreIds} change={ids=>setKey('genreIds',ids)} edit={edit}/>
   <div className="dis-grid">
    <label>絞り込み方法<select value={v.method} onChange={e=>setKey('method',e.target.value)}>
     <option value="keyword">キーワード一致</option><option value="ai">AIで分野を判定</option>
    </select></label>
    {aiFilter?<label>AI判定の下限（1〜100点）<input type="number" min={1} max={100} value={v.threshold} onChange={e=>setKey('threshold',Number(e.target.value))}/></label>:
     <label>追加で含める語（すべて）<input placeholder="例　plants, rice" value={v.required} onChange={e=>setKey('required',e.target.value)}/></label>}
    {aiFilter&&<label>判定候補の検索元<select value={v.source} onChange={e=>setKey('source',e.target.value)}><option value="genre">ジャンルの検索語</option><option value="theme">ウォッチテーマ</option></select></label>}
    {aiFilter&&useTopic&&themes}
    {aiFilter&&<label>追加で含める語（すべて）<input placeholder="例　plants, rice" value={v.required} onChange={e=>setKey('required',e.target.value)}/></label>}
    <label>除外する語（いずれか）<input placeholder="例　review, editorial" value={v.avoid} onChange={e=>setKey('avoid',e.target.value)}/></label>
   </div>
   <p className="hint">{aiFilter?'候補のタイトル・抄録をローカルAIが判定します。基準未満や未判定の論文は取り込みません。':'鉛筆でジャンルごとの検索語と一致条件を変更できます。追加の条件はカンマで区切ります。'}</p>
  </div>:<p className="hint">Europe PMCで初回公開日を検索し、同じ論文をまとめます。キーワードは「テーマ設定」で編集できます。</p>}
  <div className="dis-grid">
   {!byGenre&&themes}
   <label>期間<select value={v.period} onChange={e=>setKey('period',e.target.value)}>{['month','7','30','90','365'].map(k=><option key={k} value={k}>{rangeLabels[k]}</option>)}</select></label>
   <label>{byGenre?'各ジャンルの上限':'取得上限'}（1〜30件）<input type="number" min={1} max={30} value={v.limit} onChange={e=>setKey('limit',Number(e.target.value))}/></label>
   <label>優先順<select value={v.rank} onChange={e=>setKey('rank',e.target.value)}><option value="new">公開日の新しい順</option><option value="ai">AI関連度の高い順</option></select></label>
   <label>自動取得<select value={v.every} onChange={e=>setKey('every',Number(e.target.value))}>{[0,1,7,30].map((x,i)=><option key={x} value={x}>{['手動のみ','毎日','7日ごと','30日ごと'][i]}</option>)}</select></label>
   <label>公開範囲<select value={v.oa?'oa':'all'} onChange={e=>setKey('oa',e.target.value==='oa')}><option value="all">すべての論文</option><option value="oa">オープンアクセスのみ</option></select></label>
   <label>PDFの取得条件<select aria-label="PDFの取得条件" value={v.pdfOnly?'required':v.pdf?'optional':'off'}
     onChange={e=>set({...v,pdfOnly:e.target.value==='required',pdf:e.target.value!=='off'})}>
    <option value="required">PDF付きのみ（標準）</option>
    <option value="optional">PDFなしも含める</option>
    <option value="off">書誌情報のみ</option>
   </select></label>
  </div>
  <div className="dis-pdf-rule">
   <FileText size={16}/>
   <span>{v.pdfOnly?'PDFを保存できた論文だけを追加します。取得できない場合は次の候補を探します。':
    v.pdf?'入手できるPDFを保存し、入手できない論文も書誌情報で追加します。':'PDFをダウンロードせず、書誌情報だけを追加します。'}
    <small>「一覧更新」も{v.pdfOnly?'PDF付きのみです。':'PDFなしを含みます。'}関連論文マップからは常にPDFなしで追加できます。</small>
   </span>
  </div>
  {!aiFilter&&<label className="check"><input type="checkbox" checked={v.ai||v.rank==='ai'} disabled={v.rank==='ai'} onChange={e=>setKey('ai',e.target.checked)}/>ローカルAIで関連度と理由を付ける</label>}
  <p className="hint">{byGenre?'Europe PMCに検索語と期間を送信します。重複する論文は1件にまとめます。':v.rank==='ai'?'AI関連度順では新しい候補を最大'+(v.pdfOnly?Math.min(60,Math.max(12,2*v.limit)):Math.min(30,2*v.limit))+'件評価します。':''}自動取得は起動時と起動中に実行します。{d.background?'バックグラウンド取得も有効です。':''}</p>
  {cfg.at&&<small>前回　{cfg.at.replace('T',' ')}　{cfg.ids.length}件 · AI評価 {cfg.rated}件 · PDF {cfg.downloaded}件</small>}
  <div className="row wrap discovery-footer"><button className="btn" disabled={invalid} onClick={()=>save(false)}>条件を保存</button>
  <button className="primary" disabled={invalid} onClick={()=>save(true)}><Sparkles size={16}/>保存して取得</button></div>
 </div></Modal>
}
export function News({d,shelf,settings,subject,select}){
 const {digest:x}=d,r=shelf.status
 return <div className="lib-digest">
 <div className="row between wrap"><strong>{describe(x.config||d.discovery)}{d.discovery.pdfOnly?' · PDF付きのみ':''}</strong><button className="icon" onClick={settings} title="AI新着の条件"><Settings2 size={16}/></button></div>
 {!!x.groups?.length&&<div className="genre-digest row wrap"><button aria-pressed={!subject} onClick={()=>select('')}>すべて {x.ids.length}</button>
  {x.groups.map(g=><button key={g.id} aria-pressed={subject===g.id} onClick={()=>select(subject===g.id?'':g.id)}>{g.name} {g.ids.length}</button>)}
 </div>}
 <small>{x.at?x.start+' 〜 '+x.end+'　AI評価 '+x.rated+'件　PDF '+x.downloaded+'件':'条件を選んで最新の論文を取得できます。'}</small>
 {x.skippedPdf>0&&<small>PDFを確認できなかった候補 {x.skippedPdf}件を除外しました。</small>}
 {x.missing?.length>0&&<small>公開PDFを取得できなかった論文 {x.missing.length}件は手元のPDFを指定できます。</small>}
 {x.errors?.length>0&&<small>{x.errors.join('　')}</small>}
 {r.phase&&!r.running&&r.phase!=='完了'&&r.job!=='classify'&&<small role="status">{r.phase}</small>}
 {!r.running&&<button className="btn" onClick={()=>shelf.start()}><RefreshCw size={14}/>今すぐ取得</button>}
 </div>
}

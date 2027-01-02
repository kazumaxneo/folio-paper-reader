import React,{createContext,useContext,useState,useRef,useEffect} from 'react'
import {BookOpen,ArrowLeft,Files,X,CheckCheck} from 'lucide-react'
import {Cite} from './word'
import {Modal,notice,fail} from './ui'
import {key,saved,bookId,exists,getPDF,hash} from './books'
const Context=createContext(null)
export const useReaders=()=>useContext(Context)
export function FolioHome(){
 const {show,tabs,activate}=useReaders()
 return <div className="radar-switch">
 <button className="btn" onClick={()=>show({id:'home',title:'Folio ｜ PDF・バッチ処理'})}><Files size={16}/>Folio<span>・バッチ処理</span></button>
 {tabs.length>0&&<select aria-label="開いているFolio" value="" onChange={e=>activate(e.target.value)}>
 <option value="" disabled>精読中 {tabs.length}</option>
 {tabs.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select>}</div>
}
export function ReadPaper({paper:p,children}){
 const {show,tabs}=useReaders()
 const ctrl=useRef(null)
 const [busy,set]=useState(false),[msg,tell]=useState('')
 const linked=p&&saved(p)
 useEffect(()=>()=>ctrl.current?.abort(),[])
 async function read(){
  if(busy)return
  const signal=(ctrl.current=new AbortController()).signal
  set(true);tell('')
  try{
   {
    const opened=tabs.find(t=>t.p?.uid===p.uid&&(!linked||linked===t.id))
    if(opened)return show(opened)
    const id=bookId(p)
    if(await exists(id)){
     if(signal.aborted)return
     localStorage.setItem(key(p),id)
     return show({id,p,title:p.title})
    }
   }
   const file=await getPDF(p,signal)
   const id=await hash(file)
   signal.throwIfAborted()
   if(linked&&linked!==id&&!confirm('この文献に紐付けるPDFを変更しますか？ 元のPDFは本棚に残ります。'))return
   const prior=await exists(id)
   if(signal.aborted)return
   if(prior)localStorage.setItem(key(p),id)
   show({id,p,title:p.title,file:prior?null:file})
  }catch(e){if(!signal.aborted)tell(e.message||'PDFを開けませんでした。別のファイルを選んでください。')}
  finally{set(false)}
 }
 return <div className="radar-read paper-launch">
 <button className="primary" disabled={!p} onClick={()=>busy?ctrl.current.abort():read()} title={busy?'PDFの取得を中止':'選択した論文をFolioの翻訳画面で開く'}><BookOpen size={15}/>{busy?'取得を中止':'Folioで翻訳'}</button>
 {children}
 {msg&&<small role="status">{msg}</small>}</div>
}
function Reader({tab:t,active,back,close,refresh,windows}){
 const started=useRef(false),timer=useRef(),stale=useRef(false)
 const [matched,match]=useState(false)
 const frame=useRef(null)
 useEffect(()=>{
  if(!active)return
  function related(e){
   if(e.origin!==location.origin || e.source!==frame.current?.contentWindow || e.data?.type!=='folio-related')return
   const detail=t.p&&e.data.id===t.id?t.p:{query:e.data.query}
   window.dispatchEvent(new CustomEvent('folio-related',{detail}))
  }
  window.addEventListener('message',related)
  return ()=>window.removeEventListener('message',related)
 },[active,t])
 const {readState}=useReaders()
 useEffect(()=>{
  windows.set(t.id,frame.current)
  function changed(e){
   if(e.origin===location.origin&&e.source!==frame.current?.contentWindow&&e.data?.type==='folio-persist'&&e.data.id===t.id)stale.current=true
  }
  window.addEventListener('message',changed)
  return ()=>{clearTimeout(timer.current);windows.delete(t.id);window.removeEventListener('message',changed)}
 },[t.id])
 useEffect(()=>{
  if(!active||!t.p)return
  function verify(){
   const w=frame.current?.contentWindow
   const info=w?.radarBook?.()
   match(info?.id===t.id)
   if(stale.current&&info?.id===t.id&&!info.busy){
    stale.current=false
    w.radarRefresh().catch(()=>{stale.current=true})
   }
  }
  verify()
  const interval=setInterval(verify,650)
  return ()=>clearInterval(interval)
 },[active,t])
 async function loaded(e){
  if(!t.file||started.current)return
  const input=e.currentTarget.contentDocument.getElementById('pickPDF')
  if(!input)return
  started.current=true
  const dt=new DataTransfer();dt.items.add(t.file);input.files=dt.files
  input.dispatchEvent(new Event('change',{bubbles:true}))
  async function check(left){
   if(await exists(t.id)){
    localStorage.setItem(key(t.p),t.id)
    refresh()
   }else if(left)timer.current=setTimeout(()=>check(left-1),500)
   else notice('PDFの保存を確認できません。精読画面をご確認ください。',true)
  }
  check(360)
 }
 const done=matched&&readState?.ids.has(t.p.uid)
 return <section className="radar-reader" hidden={!active}>
 <div className="radar-bar">
 <button className="btn" onClick={back}><ArrowLeft size={16}/>文献一覧</button>
 <strong title={t.title}>{t.p&&!matched?'Folio':t.title}</strong>
 {matched&&t.p&&<><button className="btn" aria-pressed={!!done} onClick={()=>readState?.mark([t.p.uid],!done)}><CheckCheck size={16}/>{done?'今月読了済み':'読了にする'}</button><Cite paper={t.p}/></>}
 <button className="btn" aria-label="この精読画面を閉じる" onClick={close}><X size={17}/></button></div>
 <iframe ref={frame} title="Folio" src={t.file||!t.p?'/?v=2.22#batch':'/study/#'+t.id} onLoad={loaded}/></section>
}
export function Readers({children}){
 const [tabs,update]=useState([]),[id,activate]=useState(''),[revision,bump]=useState(0)
 const [readState,setReadState]=useState(null)
 const windows=useRef(new Map()).current
 const refresh=()=>bump(n=>n+1)
 function show(t){
  update(old=>old.some(o=>o.id===t.id)?old.map(o=>o.id===t.id?{...o,title:t.title,p:t.p}:o):[...old,t]);activate(t.id)
 }
 useEffect(()=>{
  let timer
  function sync(e){
   if(e.type==='message'&&(e.origin!==location.origin||e.data?.type!=='folio-persist'))return
   if(e.type==='storage'&&!/^(radar:(folio|progress):|folio\.(studyQueue|batchQueue)\.v1$)/.test(e.key||''))return
   if(!timer)timer=setTimeout(()=>{refresh();timer=null},300)
  }
  const events=['message','storage','focus']
  events.forEach(k=>window.addEventListener(k,sync))
  return ()=>{clearTimeout(timer);events.forEach(k=>window.removeEventListener(k,sync))}
 },[])
 async function enqueue(items,signal){
  let slot='home'
  if(windows.get(slot)?.contentWindow.location.pathname==='/study/')slot='batch'
  update(prev=>prev.some(t=>t.id===slot)?prev:[...prev,{id:slot,title:'Folio ｜ PDF・バッチ処理'}])
  for(let i=0;i<160;i++){
   signal.throwIfAborted()
   const w=windows.get(slot)?.contentWindow
   if(w?.radarQueue){
    const accepted=await w.radarQueue(items.map(x=>x.file))
    const added=items.filter(x=>accepted.includes(x.id.slice(4)))
    for(const x of added)localStorage.setItem(key(x.paper),x.id)
    refresh()
    if(added.length)activate(slot)
    return added
   }
   await new Promise(ok=>setTimeout(ok,160))
  }
  throw Error('Folioの一括処理画面を開けませんでした。')
 }
 const back=()=>{activate('');refresh()}
 return <Context.Provider value={{tabs,show,activate,revision,enqueue,refresh,readState,setReadState}}>
 <div hidden={!!id}>{children}</div>
 {tabs.map(t=><Reader key={t.id} tab={t} active={t.id===id} back={back} refresh={refresh} windows={windows} close={()=>{
  if(!confirm('この画面を閉じると実行中の処理が中断されます。閉じますか？'))return
  update(old=>old.filter(o=>o.id!==t.id));back()
 }}/>)}</Context.Provider>
}

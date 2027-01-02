import React,{useState,useRef,useEffect} from 'react'
import {Languages,Square,RotateCw} from 'lucide-react'
import {getPDF,hash,key,saved} from './books'
import {useReaders} from './readers'

export function TranslatePanel({papers,current,revision,modelsDialog,controller,onRunning}){
 const {refresh}=useReaders()
 const frame=useRef(null)
 const [models,setModels]=useState(null),[model,select]=useState('')
 const [running,setRunning]=useState(false),[status,show]=useState(''),[problems,warn]=useState([])
 const [reload,retry]=useState(0)
 const items=papers.length?papers:current?[current]:[]
 const [expanded,toggle]=useState(false)
 const visible=!!papers.length||expanded||running
 const last=useRef(revision)
 useEffect(()=>{
  if(last.current!==revision&&!running){
    last.current=revision
    setModels(null);select('');retry(v=>v+1)
  }
 },[revision,running])
 useEffect(()=>{
  if(!visible){setModels(null);select('');show('');warn([])}
 },[visible])
 useEffect(()=>()=>controller.current?.abort(),[])
 async function ready(e){
  const element=e.currentTarget
  try{
   const w=element.contentWindow
   for(let i=0;!w.libraryText&&i<140;i++){
    if(element!==frame.current)return
    await new Promise(ok=>setTimeout(ok,100))
   }
   const list=await w.libraryText.choices()
   if(element!==frame.current)return
   const pref=localStorage.getItem('radar:textModel')
   select(list.find(([id])=>id===pref)?.[0]||list[0]?.[0]||'')
   setModels(list)
  }catch{if(element===frame.current)setModels([])}
 }
 async function begin(){
  if(!items.length||!model||controller.current)return
  const list=items.slice(),engine=frame.current?.contentWindow?.libraryText
  if(!engine)return
  if(model==='codex'&&!confirm(list.length+'本を選択順に日本語へ翻訳します。本文をCodexに送信し、ChatGPTの契約枠を使います。図の生成は行いません。開始しますか？'))return
  const ctrl=new AbortController(),signal=ctrl.signal
  controller.current=ctrl
  toggle(true);setRunning(true);onRunning(true);warn([]);show('準備中')
  const errors=[],seen=new Set()
  let done=0,duplicates=0
  try{
   await navigator.locks.request('folio.batchQueue.owner',{ifAvailable:true},async lock=>{
    if(!lock)throw Error('別の一括処理が実行中です。終了後に開始してください。')
    for(const [i,p] of list.entries()){
     signal.throwIfAborted()
     const line=label=>show((i+1)+' / '+list.length+'　'+label+' · '+p.title)
     line('PDFを確認中')
     try{
      const file=await getPDF(p,signal)
      const id=await hash(file)
      signal.throwIfAborted()
      if(saved(p)&&saved(p)!==id)throw Error('以前のPDFと一致しません。')
      if(seen.has(id)){localStorage.setItem(key(p),id);duplicates++;continue}
      const result=await engine.translate(file,model,signal,step=>{
       if(step.book)localStorage.setItem(key(p),step.book)
       line(step.label+(step.total?'（'+step.translated+'/'+step.total+'）':''))
      })
      seen.add(id)
      if(result.skipped||result.missing)errors.push(p.title+'　未訳 '+result.skipped+' 区分、読取不可 '+result.missing+' ページ')
      else done++
     }catch(e){
      signal.throwIfAborted()
      errors.push(p.title+'　'+e.message)
     }finally{refresh();warn([...errors])}
    }
    show('翻訳完了 '+done+' / '+list.length+' 本'+(duplicates?' · 重複 '+duplicates+' 本':'')+(errors.length?' · 要確認 '+errors.length+' 本':''))
   })
  }catch(e){show(signal.aborted?'停止しました。保存した訳文から再開できます。':e.message)}
  finally{controller.current=null;setRunning(false);onRunning(false)}
 }
 return <section className="text-panel" aria-label="全文翻訳">
  <button className="text-head" aria-expanded={visible} disabled={running||!!papers.length} onClick={()=>{setModels(null);toggle(!expanded)}}>
   <Languages size={16}/>全文翻訳 <span>{papers.length?papers.length+' 本を選択中':visible?'閉じる':'英語 → 日本語'}</span>
  </button>
  {visible&&<>
   <iframe hidden ref={frame} key={reload} title="翻訳処理" src="/?v=2.22#library-text" onLoad={ready}/>
   <div className="row">
    <select aria-label="全文翻訳モデル" value={model} disabled={running||!models?.length}
     onChange={e=>{select(e.target.value);localStorage.setItem('radar:textModel',e.target.value)}}>
     {!models?.length&&<option value="">{models?'利用可能なモデルなし':'モデルを確認中…'}</option>}
     {models?.map(([id,name])=><option key={id} value={id}>{name}</option>)}
    </select>
    {!running&&<button title="モデルを再確認" onClick={()=>{select('');setModels(null);retry(reload+1)}}><RotateCw size={14}/></button>}
   </div>
   <button className="get-weights" disabled={running} onClick={modelsDialog}>モデルの管理・重みをダウンロード</button>
   <small>英語 → 日本語　{papers.length?'チェック順に':''}翻訳のみ</small>
   {papers.length>1&&<details><summary>翻訳する順番</summary><ol>{papers.map(x=><li key={x.uid}>{x.title}</li>)}</ol></details>}
   {running?<button className="btn" onClick={()=>controller.current?.abort()}><Square size={12}/>停止</button>:
    <button className="primary" disabled={!model||!items.length||!models?.length} onClick={begin}>{papers.length?papers.length+' 本を順番に翻訳':'この論文を翻訳'}</button>}
   {status&&<small role="status">{status}</small>}
   {!!problems.length&&<details><summary>要確認 {problems.length} 本</summary>{problems.map((v,i)=><p key={i}>{v}</p>)}</details>}
  </>}
 </section>
}

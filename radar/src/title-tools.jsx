import React,{useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {Download,Folder,Check,Languages,RotateCcw,Square,X,RefreshCw,HardDrive} from 'lucide-react'

const size=n=>n>=1e9?(n/1e9).toFixed(2)+' GB':Math.ceil(n/1e6)+' MB'
const json=body=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
const preference='radar:textModel'
async function inspect(signal){
  const response=await fetch('/models',{signal})
  if(!response.ok)throw Error('モデル情報を取得できません。')
  return response.json()
}
export function WeightManager({close}){
  const dialog=useRef(),active=useRef()
  const [state,show]=useState(),[id,select]=useState('local'),[loading,busy]=useState(false)
  const [msg,report]=useState(''),[pct,progress]=useState(null)
  const model=state?.models.find(m=>m.id===id)
  const ready=model?.installed&&state.engineReady
  const allowed=model&&(model.installed||model.canDownload)&&(state.engineReady||state.runtime)
  async function refresh(){
    const data=await inspect()
    show(data)
    return data
  }
  useEffect(()=>{
    const d=dialog.current
    d.showModal()
    refresh().then(data=>{
      const recent=localStorage.getItem(preference)
      if(data.models.some(m=>m.id===recent&&m.installed))select(recent)
    }).catch(e=>report(e.message))
    return ()=>{active.current?.abort();d.close()}
  },[])
  async function run(task){
    if(active.current)return
    const ctl=active.current=new AbortController()
    busy(true);progress(null);report('確認中…')
    try{
      const message=await task(ctl.signal)
      await refresh()
      report(message)
    }catch(e){
      report(ctl.signal.aborted?'停止しました。':e.message)
      await refresh().catch(()=>{})
    }finally{active.current=null;busy(false);progress(null)}
  }
  function folder(op){
    run(async signal=>{
      const response=await fetch('/models/folder',{...json({op}),signal})
      const data=await response.json()
      if(!response.ok)throw Error(data.error)
      return data.changed?'保存先を変更しました。':''
    })
  }
  function prepare(){
    run(async signal=>{
      if(!ready){
        const response=await fetch('/models/prepare',{...json({id,installModel:!model.installed,installEngine:!state.engineReady}),signal})
        if(!response.ok)throw Error((await response.json()).error)
        const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
        let tail='',finished=false
        while(true){
          const {value,done}=await reader.read()
          const parts=(tail+(value||'')).split('\n')
          tail=done?'':parts.pop()
          for(const line of parts){
            if(!line.trim())continue
            const event=JSON.parse(line)
            if(event.error)throw Error(event.error)
            if(event.done){finished=true;continue}
            if(event.phase==='activate'){report('モデルを読み込んでいます…');progress(null);continue}
            const percent=Math.min(100,Math.round(100*event.bytes/event.total))
            report((event.phase==='engine'?'実行エンジン':'モデルの重み')+'　'+percent+'%')
            progress(percent)
          }
          if(done)break
        }
        if(!finished)throw Error('ダウンロードが中断されました。再度お試しください。')
      }
      localStorage.setItem(preference,id)
      return model.name+' を翻訳に設定しました。'
    })
  }
  return createPortal(<dialog ref={dialog} className="weights" onKeyDown={e=>e.stopPropagation()}
    aria-label="翻訳モデルの管理" onCancel={e=>{e.preventDefault();if(!loading)close()}}>
    <div className="wt-head"><HardDrive size={21}/><h2>翻訳モデルの管理</h2>
      <button aria-label="閉じる" disabled={loading} onClick={close}><X size={19}/></button></div>
    {state&&model?<><div className="wt-info">
      <b>{state.device||'CPU'}</b><span>{state.engineReady?'実行エンジン導入済み':'実行エンジン未導入'}</span>
    </div>
    <label>翻訳に使うローカルモデル
      <select disabled={loading} value={id} onChange={e=>{select(e.target.value);report('')}}>
        {state.models.map(m=><option key={m.id} value={m.id}>{m.name}　{size(m.size)}{m.shared?'　旧版から再利用':m.installed?'　導入済み':''}</option>)}
      </select>
    </label>
    <div className="wt-card">
      <b>{model.name}　{size(model.size)}</b><p>{model.description}</p>
      {model.shared?<><strong><Check size={15}/> 旧版の重みを再利用中</strong><code>{model.shared}</code><p>参照元のフォルダは残してください。</p></>:
        model.installed?<strong><Check size={15}/> 重みを確認しました</strong>:<p>{model.reason||'重みは Hugging Face から取得します。'}</p>}
      {!state.engineReady&&<p>{state.runtime?'実行エンジン '+size(state.runtime.size)+' も GitHub から取得します。':'この環境では実行エンジンを自動導入できません。'}</p>}
    </div>
    <p>関連論文のAI判定・読解メモには Qwen3 4B を使います。</p>
    <div className="wt-path"><b>ダウンロード先</b><code>{state.folder.path}</code>
      <button disabled={loading} onClick={()=>folder('choose')}><Folder size={14}/>変更</button>
      {!state.folder.isDefault&&<button disabled={loading} onClick={()=>folder('default')}>標準に戻す</button>}
      <button disabled={loading} onClick={()=>run(async()=> 'モデルを確認しました。')}><RefreshCw size={14}/>再検出</button></div>
    </>:!msg&&<p>モデルと旧版の保存先を確認中…</p>}
    {pct!==null&&<progress max="100" value={pct}/>}
    <p role="status">{msg}</p>
    <div className="wt-end">
      {loading?<button onClick={()=>active.current?.abort()}><Square size={14}/>停止</button>:
      <><button onClick={close}>閉じる</button><button className="wt-submit" disabled={!allowed} onClick={prepare}>
        {ready?<><Check size={16}/>翻訳に使う</>:<><Download size={16}/>{model?.installed?'実行エンジンを取得':'重みをダウンロード'}</>}</button></>}
    </div>
  </dialog>,document.body)
}

const cacheId=uid=>'radar:translatedTitle:'+uid
function cached(p){
  try{
    const row=JSON.parse(localStorage.getItem(cacheId(p.uid)))
    return row?.source===p.title?row.value:''
  }catch{return ''}
}
export function useTitles(){
  const [translated,toggle]=useState(()=>localStorage.getItem('radar:titleMode')==='ja')
  const [status,report]=useState(''),[running,busy]=useState(false)
  const active=useRef()
  function mode(on){
    toggle(on)
    localStorage.setItem('radar:titleMode',on?'ja':'original')
  }
  function restore(){
    active.current?.abort()
    mode(false)
    report('')
  }
  useEffect(()=>()=>active.current?.abort(),[])
  async function translate(papers){
    if(active.current||!papers.length)return
    const ctl=active.current=new AbortController(),signal=ctl.signal
    busy(true);mode(true)
    let n=0,model
    try{
      for(const p of papers){
        signal.throwIfAborted()
        if(!cached(p)){
          if(!model){
            report('ローカルモデルを確認中…')
            const state=await inspect(signal)
            const selected=localStorage.getItem(preference)
            model=[selected,'local',...state.models.map(m=>m.id)].find(id=>state.models.some(m=>m.id===id&&m.installed))
            if(!model||!state.engineReady)throw Error('「モデル」で重みと実行エンジンを準備してください。')
          }
          report((n+1)+' / '+papers.length+'件　'+(n?'タイトルを翻訳中…':'モデル読み込み・翻訳中…'))
          const response=await fetch('/translate',{...json({model,text:p.title,titleOnly:true,from:'en',to:'ja'}),signal})
          const result=await response.json()
          if(!response.ok)throw Error(result.error||'翻訳に失敗しました。')
          const value=result.translation?.trim().replace(/^(日本語訳|翻訳|訳文)[：:]\s*/,'')
          if(!value||!/[ぁ-ヿ一-鿿]/.test(value))throw Error('日本語の訳を確認できませんでした。モデルを変更して再試行してください。')
          signal.throwIfAborted()
          localStorage.setItem(cacheId(p.uid),JSON.stringify({source:p.title,value}))
        }
        report(++n+' / '+papers.length+'件　翻訳済み')
      }
    }catch(e){if(!signal.aborted)report(e.message)}
    finally{busy(false);active.current=null}
  }
  return {translated,running,status,translate,restore,stop(){if(active.current){active.current.abort();report('停止しました。')}},label:p=>translated&&p?cached(p)||p.title:p?.title}
}

export function TitleTools({titles,items,shown,models}){
  const [scope,choose]=useState('picked')
  const list=scope==='page'?shown:items
  return <section className="title-tools" aria-label="タイトル翻訳">
    <div>
      <button disabled={!list.length||titles.running} onClick={()=>titles.translate(list)}><Languages size={15}/>タイトル翻訳</button>
      <select aria-label="タイトル翻訳の範囲" value={scope} disabled={titles.running} onChange={e=>choose(e.target.value)}>
        <option value="picked">{items.length>1?'選択 '+items.length+'件':'1件'}</option>
        <option value="page">表示中 {shown.length}件</option>
      </select>
      <button onClick={models} aria-label="モデルの重みをダウンロード" title="モデルの管理・重みをダウンロード"><Download size={14}/>モデル</button>
    </div>
    {(titles.translated||titles.status)&&<div><small role="status">{titles.status||'翻訳済みのタイトルを表示中'}</small>
      <button onClick={titles.restore}><RotateCcw size={13}/>{titles.running?'停止して':''}原題に戻す</button></div>}
  </section>
}

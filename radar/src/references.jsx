import React,{useState,useLayoutEffect,useRef} from 'react'
import {FileText,Plus,MoreHorizontal,ListPlus,Check,Trash2,Download,Copy} from 'lucide-react'
import {Modal,notice,save,copy,fail} from './ui'
import {citation} from './citations.mjs'
import {Lens} from './lens'

// Lists store only library IDs. A manuscript never owns the PDF or its reading data.
export async function changeList(change, action, item, ids=[], name='',year){
 const result=await change('manuscript',{action,id:item?.id,ids,name,year})
 if(!result)return null
 try{localStorage.setItem('radar:manuscripts',String(Date.now()))}catch{}
 if(action==='add'||action==='new'){
  const count=ids.filter(id=>!item?.ids.includes(id)).length
  const msg=action==='new'&&!count?'を作成しました。':count?' に '+count+' 件追加しました。':' には登録済みです。'
  notice('「'+(item?.name||name)+'」'+msg)
 }
 if(action==='remove')notice('「'+item.name+'」から外しました。文献はライブラリに残ります。')
 return result
}

export function ReferenceShelf({lists,active,jump,display,dragging,change,context}){
 const area=useRef(),prev=useRef(lists.length)
 useLayoutEffect(()=>{
  const el=area.current
  if(el&&lists.length>prev.current)el.scrollTop=el.scrollHeight
  prev.current=lists.length
 },[lists.length])
 function create(ids=[]){display({type:'reference',ids})}
 function drop(item){
  return {
   onDragOver(e){
    if(!dragging.current)return
    e.preventDefault()
    e.dataTransfer.dropEffect='copy'
    e.currentTarget.classList.add('file-hover')
   },
   onDragLeave(e){
    if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.classList.remove('file-hover')
   },
   onDrop(e){
    const ids=dragging.current
    if(!ids)return
    e.preventDefault()
    e.currentTarget.classList.remove('file-hover')
    dragging.current=null
    if(item)changeList(change,'add',item,ids)
    else create(ids)
   }
  }
 }
 return <section className="ref-shelf" aria-label="論文の参考文献リストを作成">
  <div className="row between">
   <h4>論文の参考文献リストを作成</h4>
   <button className="icon" title="参考文献リストを作成" aria-label="参考文献リストを作成" onClick={()=>create()} {...drop()}><Plus size={17}/></button>
  </div>
  {lists.length?<div className="ref-lists scroll" ref={area}>
   <Lens target=".ref-item.current"/>
   {[...new Set(lists.map(m=>m.year||''))].sort().reverse().map(y=><details key={y} open>
    <summary hidden={!y&&!lists.some(m=>m.year)}>{y?y+'年':'年度未設定'}</summary>
    {lists.filter(m=>(m.year||'')===y).map(m=><div key={m.id} onContextMenu={e=>context(e,m,'manuscript')} className={'ref-item'+(active===m.id?' current':'')} {...drop(m)}>
    <button className="ref-open" onDoubleClick={()=>display({type:'reference',item:m,ids:[]})}
     onKeyDown={e=>{if(['Delete','Backspace'].includes(e.key)){e.preventDefault();display({type:'reference',item:m,ids:[],remove:true})}}} title={m.name+' に論文をドロップして追加'} aria-current={active===m.id?'true':undefined} onClick={()=>jump('manuscript',m.id)}>
     <FileText size={15}/><span className="grow cut">{m.name}</span><small>{m.ids.length}</small>
    </button>
    <button className="icon" aria-label={m.name+' を編集'} title="名前を変更・リストを削除" onClick={()=>display({type:'reference',item:m,ids:[]})}><MoreHorizontal size={16}/></button>
   </div>)}
   </details>)}
  </div>:<button className="ref-empty" onClick={()=>create()} {...drop()}>
   <ListPlus size={17}/>論文をドロップして作成
  </button>}
  {!!lists.length&&<small className="ref-hint">論文をリストにドラッグして追加</small>}
 </section>
}

function nextName(lists){
 let n=1
 while(lists.some(m=>m.name.replaceAll(' ','')==='論文'+n))n++
 return '論文'+n
}
export function ReferenceDialog({panel,lists,change,close,deleted}){
 const {item,ids,pick}=panel
 const [year,setYear]=useState(item?.year||'')
 const [name,input]=useState(()=>item?.name||nextName(lists))
 const [busy,working]=useState(false),[warning,warn]=useState(''),[confirm,ask]=useState(!!panel.remove)
 const title=item?'リストを編集':pick&&lists.length?'参考文献に追加':'参考文献リストを作成'
 async function apply(action,group=item){
  const value=name.trim()
  if(busy)return
  if(['new','rename'].includes(action)&&(!value||lists.some(g=>g.id!==item?.id&&g.name.toLowerCase()===value.toLowerCase())))return warn('重複しないリスト名を入力してください。')
  working(true)
  try{
   const ok=await changeList(change,action,group,ids,value,['new','rename'].includes(action)?year:undefined)
   if(!ok)return warn('保存できませんでした。リスト名と文献を確認してください。')
   if(action==='delete')deleted(item.id)
   close()
  }finally{working(false)}
 }
 return <Modal title={title} close={close}><div className="ref-dialog stack">
  {confirm?<><p>「{item.name}」のリストを削除しますか？　登録した文献、PDF、訳文はライブラリに残ります。</p>
   <div className="row"><button className="btn" onClick={()=>ask(false)}>キャンセル</button><button className="btn ref-remove" disabled={busy} onClick={()=>apply('delete')}>リストを削除</button></div>
  </>:<>
   <p className="hint">{ids.length?ids.length+' 件の文献を追加します。登録済みの文献は重複しません。':'執筆する原稿ごとに文献をまとめられます。同じ文献を複数のリストで使えます。'}</p>
   {pick&&lists.length>0&&<div className="ref-choices scroll">{lists.map(m=>{
    const remaining=ids.filter(id=>!m.ids.includes(id)).length
    return <button key={m.id} className="row" disabled={busy||!remaining} onClick={()=>apply('add',m)}>
     <FileText size={16}/><span className="grow cut">{m.name}</span>{remaining?<><Plus size={14}/>{remaining}件</>:<><Check size={14}/>登録済み</>}
    </button>
   })}</div>}
   <form className="stack" onSubmit={e=>{e.preventDefault();apply(item?'rename':'new')}}>
    <label>{item?'リスト名':'新しいリスト名'}
     <input aria-label="リスト名" value={name} maxLength={40} autoFocus onFocus={e=>e.target.select()} onChange={e=>{warn('');input(e.target.value)}}/>
    </label>
    <label>原稿の年度（任意）
      <input aria-label="原稿の年度" value={year} placeholder="例 2025" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} onChange={e=>setYear(e.target.value)}/>
    </label>
    <div className="row between">
     {item?<button type="button" className="btn ref-remove" disabled={busy} onClick={()=>ask(true)}><Trash2 size={15}/>削除</button>:<span/>}
     <button disabled={busy||!name.trim()} className="primary">{item?'名前を保存':ids.length?'作成して追加':'作成'}</button>
    </div>
   </form>
  </>}
  {warning&&<small role="alert" className="error">{warning}</small>}
 </div></Modal>
}

export function ListActions({list,items}){
 function output(download){
  try{
   const text=items.map((p,i)=>(i+1)+'. '+citation(p).ref).join('\r\n')
   if(download)save(list.name.replace(/[\\/:*?"<>|]/g,'_')+'-参考文献.txt','\uFEFF'+text+'\r\n')
   else copy(text)
  }catch(e){fail(e)}
 }
 return <div className="ref-actions row wrap">
  <span className="grow">原稿全体 {items.length}件・登録順で出力</span>
  <button disabled={!items.length} onClick={()=>output(false)}><Copy size={14}/>全件コピー</button>
  <button disabled={!items.length} onClick={()=>output(true)}><Download size={14}/>TXT保存</button>
 </div>
}

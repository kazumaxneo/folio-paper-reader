import React,{useEffect,useRef} from 'react'
import {createPortal} from 'react-dom'
import {save,notice,Modal} from './ui'
import {serialize,yearOf} from './catalog.mjs'
import './organize.css'

export function download(items,name,format='ris'){
 if(!items.length)return notice('対象の文献がありません。')
 save((name||'Folio').replace(/[\\/:*?"<>|]/g,'_').slice(0,90)+'.'+format,serialize(items,format))
}
export function Filters({all,value:f,update}){
 const years=[...new Set(all.map(yearOf).filter(Boolean))].sort().reverse()
 const field=k=>({value:f[k]||'',onChange:e=>update({...f,[k]:e.target.value})})
 return <div className="field-filters">
  <select aria-label="出版年" {...field('year')}><option value="">出版年</option>{years.map(y=><option key={y} value={y}>{y}年</option>)}</select>
  <select aria-label="出版月" {...field('month')}><option value="">月</option>{Array.from({length:12},(_,i)=><option key={i} value={String(i+1).padStart(2,'0')}>{i+1}月</option>)}</select>
  {Object.entries({authors:'著者',title:'タイトル',abstract:'抄録のキーワード'}).map(([k,v])=><input key={k} type="search" aria-label={v} placeholder={v} {...field(k)}/>)}
  <button type="button" onClick={()=>update({})}>解除</button>
 </div>
}
export function menuAt(e,options){
 e.preventDefault();e.stopPropagation()
 return {x:e.clientX,y:e.clientY,...options}
}
export function Actions({menu:m,close}){
 const ref=useRef()
 useEffect(()=>{
  function outside(e){if(!ref.current?.contains(e.target))close()}
  function key(e){if(e.key==='Escape')close()}
  window.addEventListener('pointerdown',outside,true);window.addEventListener('keydown',key)
  ref.current?.querySelector('button')?.focus()
  return ()=>{window.removeEventListener('pointerdown',outside,true);window.removeEventListener('keydown',key)}
 },[m])
 return createPortal(<div className="folio-actions" role="menu" ref={ref}
  style={{left:Math.max(4,Math.min(m.x,innerWidth-248)),top:Math.max(4,Math.min(m.y,innerHeight-355))}}>
  <strong>{m.title}</strong>
  {m.actions.filter(Boolean).map(([label,fn],i)=><button role="menuitem" key={i} onClick={()=>{close();fn()}}>{label}</button>)}
 </div>,document.body)
}

export function EditRecord({item,change,close}){
 const [values,set]=React.useState({}),[busy,working]=React.useState(false)
 const labels={title:'タイトル',authors:'著者',journal:'掲載誌',pubYear:'出版年',abstract:'抄録'}
 return <Modal title="文献情報を編集" close={close}>
  <form className="stack ref-dialog" onSubmit={async e=>{
   e.preventDefault()
   working(true)
   try{if(await change('metadata',{ids:[item.uid],values}))close()}finally{working(false)}
  }}>
   <small>この文献を使うすべての原稿に反映します。</small>
   {Object.entries(labels).map(([k,v])=>{
    const Input=k==='abstract'?'textarea':'input'
    return <label key={k}>{v}<Input aria-label={v+'の編集'} value={values[k]??item[k]??''} required={k==='title'} pattern={k==='pubYear'?'[0-9]{4}':undefined} rows={5} maxLength={k==='abstract'?50000:8000} onChange={e=>set({...values,[k]:e.target.value})}/></label>
   })}
   <button className="primary" disabled={busy}>変更を保存</button>
  </form>
 </Modal>
}

import React,{useEffect,useRef,useState} from 'react'
import {Check,Library,Plus,X} from 'lucide-react'
import {keyOf,pdfText,hasPDF} from './graph-data.mjs'
import {author,year} from './graph-metrics.mjs'

export function GraphImport({items,active,data,save,busy,error,close}){
  const modal=useRef()
  const [checked,choose]=useState(()=>new Set(active?[active]:[]))
  const [targets,change]=useState(new Set())
  const [pdf,download]=useState(true)
  useEffect(()=>{
    const dialog=modal.current
    dialog.showModal()
    return ()=>dialog.close()
  },[])
  function toggle(set,write,key){
    const next=new Set(set)
    if(next.has(key))next.delete(key)
    else next.add(key)
    write(next)
  }
  const all=items.length===checked.size
  const selected=items.filter(it=>checked.has(keyOf(it)))
  const options=[['manuscripts','原稿別の参考文献'],['collections','カテゴリー']]
  const destinations=Array.from(targets,key=>JSON.parse(key))
  return <dialog ref={modal} className="gi-dialog" aria-label="文献の登録" onCancel={e=>{e.preventDefault();if(!busy)close()}}>
    <header><Library/><h3>文献の登録</h3><button disabled={busy} aria-label="登録を閉じる" onClick={close}><X/></button></header>
    <div className="gi-body">
      <section>
        <div className="gi-tools"><b>候補　{selected.length} / {items.length} 件</b>
          <button disabled={busy} onClick={()=>choose(all?new Set():new Set(items.map(keyOf)))}>{all?'すべて解除':'すべて選択'}</button>
        </div>
        <div className="gi-papers">{items.map(it=>{
          const p=it.paper
          return <label key={p.uid}><input type="checkbox" checked={checked.has(p.uid)} disabled={busy}
            onChange={()=>toggle(checked,choose,p.uid)}/>
            <span><small>{author(p)} · {year(p)}　<em className={hasPDF(it.pdf)?'ok':''}>{pdfText(it.pdf)}</em>{it.saved?'　登録済み':''}</small>{p.title}</span>
          </label>
        })}</div>
      </section>
      <aside><h4>登録先</h4><p><Check/>メインの文献一覧</p>
        {options.map(([kind,title])=><div key={kind}><h4>{title}</h4>
          {data[kind].length?data[kind].map(group=>{
            const key=JSON.stringify({kind,id:group.id})
            return <label key={key}><input type="checkbox" checked={targets.has(key)} disabled={busy}
              onChange={()=>toggle(targets,change,key)}/><span>{group.name}{group.year?' · '+group.year:''}</span></label>
          }):<small>作成済みのリストはありません。</small>}
        </div>)}
      </aside>
    </div>
    <footer>
      <div><label><input type="checkbox" disabled={busy} checked={pdf} onChange={e=>download(e.target.checked)}/>取得できる公開PDFも保存</label>
        <small>PDFがなくても書誌情報を登録します。登録済みの文献はリストにのみ追加します。</small>
        {error&&<small role="alert">{error}</small>}</div>
      <button className="rm-primary" disabled={!selected.length||busy} onClick={()=>save(selected.map(keyOf),destinations,pdf)}>
        <Plus/>{busy?'登録中…':selected.length+'件を登録'}</button>
    </footer>
  </dialog>
}

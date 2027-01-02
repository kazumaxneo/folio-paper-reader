import React,{useState} from 'react'
import {Plus,Pin,Search,Pencil,Trash2,Tags,Check,SlidersHorizontal,Sparkles,ChevronRight,RotateCcw,X,BookOpen} from 'lucide-react'
import {Modal,notice} from './ui'

const palette=['#216eaa','#168679','#8b61c2','#4956bb','#168496','#91623e','#a44579']
const sources={manual:'手動',ai:'AI判定',keyword:'キーワード'}
export function genreGroups(d){
 const colors=new Map([['マイジャンル',palette.at(-1)]])
 return (d?.genres||[]).map(g=>{
  if(!colors.has(g.group))colors.set(g.group,palette[(colors.size-1)%palette.length])
  const origin=d.genreIndex?.[g.id]||{}
  return {...g,color:colors.get(g.group),origin,members:new Set(Object.keys(origin))}
 })
}
function grouped(items){
 const groups=new Map()
 for(const g of items){
  if(!groups.has(g.group))groups.set(g.group,[])
  groups.get(g.group).push(g)
 }
 return [...groups]
}
export function GenreShelf({genres,active,manage,jump,change,dragging}){
 const pinned=genres.filter(g=>g.pinned||g.id===active)
 return <>
  <div className="genre-heading row">
   <button className="genre-browse grow" onClick={()=>manage()} aria-label="ジャンル管理"><Tags size={15}/>ジャンル<small>全{genres.length}種</small><ChevronRight size={13}/></button>
   <button className="icon" title="ジャンルを追加" aria-label="ジャンルを追加" onClick={()=>manage({mode:'new'})}><Plus size={16}/></button>
  </div>
  {pinned.map(g=><button key={g.id} className={'nav genre-link '+(active===g.id?'on':'')}
    title={g.name+'　'+g.members.size+' 件 · ドロップして追加'}
    onClick={()=>jump('genre',g.id)}
    onDragOver={e=>{if(dragging.current){e.preventDefault();e.dataTransfer.dropEffect='copy';e.currentTarget.classList.add('file-hover')}}}
    onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.classList.remove('file-hover')}}
    onDrop={async e=>{
     e.currentTarget.classList.remove('file-hover')
     const ids=dragging.current
     if(!ids)return
     dragging.current=null;e.preventDefault()
     if(await change('genre',{action:'include',ids,id:g.id}))notice(g.name+' に '+ids.length+'件を登録しました。')
    }}>
    <i className="dot" style={{background:g.color}}/><span className="grow cut">{g.name}</span><small>{g.members.size}</small>
  </button>)}
  {!pinned.length&&<button className="nav make-group" onClick={()=>manage()}>ジャンルを選ぶ</button>}
 </>
}

export function GenreForm({item,genres,change,ids=[],onSave,onCancel,onDelete}){
 const [v,set]=useState(()=>item?{name:item.name,terms:item.terms,without:item.without,logic:item.logic,field:item.field,hint:item.hint}:
  {name:'',terms:'',without:'',logic:'any',field:'abstract',hint:''})
 const [error,warn]=useState(''),[busy,lock]=useState(false)
 const props=k=>({value:v[k],onChange:e=>{warn('');set({...v,[k]:e.target.value})}})
 async function save(e){
  e.preventDefault()
  const name=v.name.trim()
  if(!name||genres.some(g=>g.id!==item?.id&&g.name.toLowerCase()===name.toLowerCase()))return warn('重複しないジャンル名を入力してください。')
  lock(true)
  const result=await change('genre',{action:item?'edit':'new',id:item?.id,ids:item?[]:ids,value:{...v,name,terms:v.terms.trim()||name}})
  lock(false)
  if(!result)return warn('保存できませんでした。入力内容と処理状況を確認してください。')
  const saved=result.genres.find(g=>g.name===name)
  notice('「'+name+'」を保存しました。')
  onSave(saved.id)
 }
 async function remove(){
  const reset=item.group!=='マイジャンル'
  if(!confirm(reset?'検索語とAIの条件を標準設定に戻し、以前のAI判定を消去しますか？ 手動の登録と除外は残ります。':'「'+item.name+'」のジャンルを削除しますか？ 論文、訳文、原稿別の参考文献は残ります。'))return
  lock(true)
  const result=await change('genre',{action:reset?'reset':'delete',id:item.id})
  lock(false)
  if(result)reset?onSave(item.id):onDelete(item.id)
 }
 return <form className="genre-form stack" onSubmit={save}>
  <label>ジャンル名<input {...props('name')} maxLength={50} autoFocus required placeholder="例　植物の比較ゲノム"/></label>
  <label>検索キーワード<textarea {...props('terms')} rows={2} maxLength={550} placeholder="例　plant genomics, comparative genomics, synteny"/></label>
  <small>カンマまたは改行で区切ります。空欄ならジャンル名を使います。英語の論文には英語の検索語がおすすめです。</small>
  <div className="dis-grid">
   <label>一致条件<select {...props('logic')}><option value="any">いずれかの語を含む</option><option value="all">すべての語を含む</option></select></label>
   <label>検索対象<select {...props('field')}><option value="abstract">タイトルと抄録</option><option value="title">タイトルのみ</option></select></label>
  </div>
  <label>除外キーワード<input {...props('without')} placeholder="例　review, editorial" maxLength={550}/></label>
  <label>AI判定の基準（任意）<textarea {...props('hint')} rows={2} maxLength={300} placeholder="例　植物のゲノムを複数の種で比較した論文。単なる言及は含めない。"/></label>
  <small>{item?'条件を変えると、このジャンルの古いAI判定を消去します。手動での追加や除外は維持します。':'ライブラリの既存文献も自動で分類し、左側に固定します。'}{!item&&ids.length?' 選択した'+ids.length+'件も登録します。':''}</small>
  {error&&<p role="alert" className="error">{error}</p>}
  <div className="row wrap">
   {item&&<button type="button" className="btn" disabled={busy} onClick={remove}>{item.group==='マイジャンル'?<><Trash2 size={14}/>削除</>:<><RotateCcw size={14}/>標準に戻す</>}</button>}
   <span className="grow"/>
   <button type="button" className="btn" onClick={onCancel}>キャンセル</button>
   <button className="primary" disabled={busy||!v.name.trim()}>{item?'変更を保存':'作成'}</button>
  </div>
 </form>
}

export function GenreDialog({panel,genres,shelf,active,jump,close,news}){
 const {ids=[]}=panel
 const [edit,open]=useState(panel.mode==='new'?'new':panel.id||'')
 const [q,search]=useState(''),[filter,select]=useState('all'),[busy,lock]=useState(false)
 const shown=genres.filter(g=>(filter==='all'||(filter==='pin'?g.pinned:g.group==='マイジャンル'))&&
  [g.name,g.terms,g.group,g.hint].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
 const current=genres.find(g=>g.id===edit)
 async function act(g,action,value){
  if(busy)return
  lock(true)
  const updated=await shelf.change('genre',{id:g.id,action,ids:action==='pin'?[]:ids,value})
  lock(false)
  if(updated&&action!=='pin')notice('「'+g.name+'」'+({include:'に登録しました。',exclude:'から外しました。',auto:'の自動分類に戻しました。'})[action])
 }
 function go(id){jump('genre',id);close()}
 const title=edit?(current?'ジャンルを編集':'ジャンルを追加'):ids.length?ids.length+'件のジャンルを整理':'ジャンル管理'
 return <Modal title={title} close={close}>
  {edit?<GenreForm item={current} genres={genres} change={shelf.change} ids={ids}
    onSave={id=>ids.length?open(''):go(id)} onCancel={()=>panel.mode==='new'||panel.id?close():open('')}
    onDelete={id=>{if(id===active)jump('all');close()}}/>:
   <div className="genre-dialog stack">
    <div className="row">
     <label className="search grow"><Search size={16}/><input type="search" aria-label="ジャンルを検索" value={q} onChange={e=>search(e.target.value)} placeholder="名前・キーワードで検索"/></label>
     <button className="primary" onClick={()=>open('new')}><Plus size={15}/>追加</button>
    </div>
    <div className="genre-switch">{[['all','すべて'],['pin','固定中'],['mine','マイジャンル']].map(([k,label])=><button key={k} aria-pressed={filter===k} onClick={()=>select(k)}>{label}</button>)}</div>
    <p className="hint">{ids.length?'複数のジャンルに登録できます。「外す」はキーワードに一致しても対象外にします。自動に戻すと手動の指定を解除します。':'名前を押すと該当する文献を表示します。ピンで左欄に固定、鉛筆で検索語を変更できます。'}</p>
    <div className="genre-catalog scroll">
     {grouped(shown).map(([group,items])=><section key={group}>
      <h4><i className="dot" style={{background:items[0].color}}/>{group}</h4>
      {items.map(g=>{
       const count=ids.filter(uid=>g.members.has(uid)).length
       const overridden=ids.some(uid=>g.include.includes(uid)||g.exclude.includes(uid))
       return <div className="genre-item row" key={g.id}>
        <button className="grow genre-title" onClick={()=>go(g.id)} title={g.terms}><span className="cut">{g.name}</span><small>{g.members.size}件</small><small className="cut">{g.terms}</small></button>
        {ids.length?<div className="genre-assign">
         {count<ids.length&&<button disabled={busy} onClick={()=>act(g,'include')}><Plus size={13}/>登録</button>}
         {count>0&&<button disabled={busy} onClick={()=>act(g,'exclude')}><Check size={13}/>{count>1?count+'件':''}外す</button>}
         {overridden&&<button disabled={busy} onClick={()=>act(g,'auto')}>自動に戻す</button>}
        </div>:<>
         <button className="icon" title={g.name+' の新着を取得'} onClick={()=>news(g.id)}><Sparkles size={15}/></button>
         <button className="icon" title={g.name+' を編集'} onClick={()=>open(g.id)}><Pencil size={15}/></button>
         <button className="icon" title={g.name+(g.pinned?' の固定を解除':' を左に固定')} aria-pressed={g.pinned} disabled={busy} onClick={()=>act(g,'pin',!g.pinned)}><Pin size={15} fill={g.pinned?'currentColor':'none'}/></button>
        </>}
       </div>
      })}
     </section>)}
     {!shown.length&&<div className="empty">該当するジャンルがありません。</div>}
    </div>
    <div className="row between"><small>{shown.length} / {genres.length} ジャンル</small><button className="btn" onClick={close}>完了</button></div>
   </div>}
 </Modal>
}
export function GenreBar({g,filter,setFilter,news,edit,judge}){
 return <div className="genre-bar row wrap">
  <select aria-label="ジャンルの分類方法" value={filter} onChange={e=>setFilter(e.target.value)}>
   <option value="">すべての分類</option>
   {Object.entries(sources).map(([k,label])=><option key={k} value={k}>{label}（{Object.values(g.origin).filter(v=>v===k).length}）</option>)}
  </select>
  <button className="genre-edit" title={g.terms} onClick={edit}><SlidersHorizontal size={14}/>条件を編集</button>
  <span className="grow"/>
  <button onClick={judge}><Sparkles size={14}/>蔵書をAI判定</button>
  <button className="genre-new" onClick={news}><BookOpen size={14}/>新着を取得</button>
 </div>
}
export function GenreTags({paper,groups,manage,jump}){
 return <div className="genre-tags">
  <button className="genre-add" onClick={()=>manage({ids:[paper.uid]})} title="この文献のジャンルを整理"><Tags size={13}/>ジャンル<Plus size={12}/></button>
  {groups.map(g=><button key={g.id} title={g.name+' · '+sources[g.origin[paper.uid]]+(g.decisions[paper.uid]?.accepted?'　'+g.decisions[paper.uid].why:'')} onClick={()=>jump('genre',g.id)}>
   <i className="dot" style={{background:g.color}}/>{g.name}
  </button>)}
 </div>
}
export function JudgeDialog({g,chosen,all,shelf,close}){
 const [scope,set]=useState(chosen.length?'chosen':'unknown'),[min,threshold]=useState(60)
 const auto=all.filter(p=>!g.exclude.includes(p.uid)&&!g.include.includes(p.uid))
 const ids=scope==='chosen'?chosen:auto.filter(p=>scope==='all'||!g.decisions[p.uid]).map(p=>p.uid)
 return <Modal title={g.name+' のAI判定'} close={close}><div className="genre-form stack">
  <p className="hint">ローカルAIが保存済み文献のタイトルと抄録を読み、検索語を含まない文献も判定します。キーワードでの分類と手動の登録・除外は維持します。</p>
  <label>判定対象<select value={scope} onChange={e=>set(e.target.value)}>
   {!!chosen.length&&<option value="chosen">チェックした文献（{chosen.length}件）</option>}
   <option value="unknown">まだAI判定していない文献</option><option value="all">手動で指定した文献を除く全件を再判定</option>
  </select></label>
  <label>AI判定の下限（1〜100点）<input type="number" value={min} min="1" max="100" onChange={e=>threshold(Number(e.target.value))}/></label>
  <small>{g.hint||g.name}　全件判定は時間がかかります。一覧上部で進み具合を確認し、途中で停止できます。</small>
  <button className="primary" disabled={shelf.status.running||!ids.length||!Number.isInteger(min)||min<1||min>100} onClick={async()=>{if(await shelf.classify(g.id,ids,min))close()}}>{ids.length}件を判定する</button>
 </div></Modal>
}

export function SubjectPicker({genres,ids,change,edit}){
 const available=grouped(genres.filter(g=>!ids.includes(g.id)))
 return <div className="subject-pick">
  <div className="row">
   <select aria-label="取得するジャンル" value="" className="grow" onChange={e=>{if(e.target.value)change([...ids,e.target.value])}}>
    <option value="">ジャンルを選択（複数可）</option>
    {available.map(([name,items])=><optgroup key={name} label={name}>{items.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</optgroup>)}
   </select>
   <button className="btn" onClick={()=>edit('new')}><Plus size={14}/>新規作成</button>
  </div>
  <div className="genre-tags">
   {ids.map(id=>{const g=genres.find(x=>x.id===id)
    return g&&<span key={id} className="subject-chip">
     <button onClick={()=>edit(id)} title="検索語と判定基準を編集">{g.name}<Pencil size={11}/></button>
     <button aria-label={g.name+' を取得対象から外す'} onClick={()=>change(ids.filter(i=>i!==id))}><X size={13}/></button>
    </span>})}
  </div>
  {ids.length===1&&<small className="subject-terms">{genres.find(g=>g.id===ids[0])?.terms}</small>}
 </div>
}

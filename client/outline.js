const outline=(()=>{
 let shown=false,task=null,data={},status='',scope='full',target=0,form='tree',redo=false
 let marker=get('folio.marker','number'),density=get('folio.density','normal')
 const enabled=()=>shown
 const busy=()=>!!task
 const key=()=> 'outline-v1:'+idKey()
 const textFor=r=>(custom?imp.translated(r):r.j)?r.j:readable.text(r)
 const split=text=>{
  const chunks=Array.from(new Intl.Segmenter('ja',{granularity:'sentence'}).segment(text),x=>x.segment)
  const out=[]
  for(const s of chunks){
   if(!s.trim()&&out.length||out.length&&/\b(?:figs?|e\.g|i\.e|et al|dr|sp|vs|eq|[A-Z])\.\s*$/i.test(out.at(-1)))out[out.length-1]+=s
   else out.push(s)
  }
  if(out.join('')!==text)throw Error('文の照合に失敗しました。')
  return out
 }
 // Structure is optional. The source of every sentence stays on the client.
 function simple(text){
  const lines=split(text)
  return {simple:true,title:'本文順',lines,levels:lines.map(()=>1)}
 }
 const valid=(a,count)=>typeof a?.title==='string'&&a.title.trim().length>0&&a.title.length<=240&&
   Array.isArray(a.levels)&&a.levels.length===count&&a.levels.every(n=>n===1||n===2)
 function record(i,source=false){
  if(!readable.text(rows[i]))return
  const a=data[(source?'src:':'read:')+i]
  const r=rows[i],value=source?readable.text(r):textFor(r)
  if(!source&&custom&&!imp.translated(r))return
  const matches=a?.text===value&&Array.isArray(a.levels)&&(!a.lines||Array.isArray(a.lines)&&a.lines.join('')===value)&&valid(a,(a.lines||split(value)).length)
  if(matches&&(!r.combined||!r.at||a.at>=r.at))return a
  if(!source&&r.j===value&&Array.isArray(r.combined?.lines)&&r.combined.lines.join('')===value&&valid(r.combined,r.combined.lines.length))return {...r.combined,text:value,model:r.model}
  return matches?a:undefined
 }
 async function load(){
  data={};shown=false;status='';scope='full';target=0;form='tree';redo=false
  if(offline)return
  const k=key()
  try{
   const [v]=await imp.access(['translations'],'readonly',g=>[g('translations').get(k)])
   if(k===key())data=v||{}
  }catch{}
 }
 function items(i,source=false){
  const a=record(i,source)
  if(!a)return null
  const sentences=a.lines||split(a.text)
  if(sentences.length!==a.levels.length)return null
  return {title:a.title,simple:!!a.simple||!!a.flat,flat:!!a.flat,model:a.model,lines:sentences.map((text,j)=>({text,depth:a.flat?1:a.levels[j]}))}
 }
 function view(r,i){
  if(!shown)return
  const a=items(i,mode===2)
  if(!a)return
  const entries=custom?typeset.bullets(r,a.lines):a.lines
  let html='<div class="ob">',sub=false,open=false,titled=false
  function closeList(){
   if(open)html+=(sub?'</ol>':'')+'</li></ol>'
   sub=open=false
  }
  for(const l of entries){
   if(l.heading){closeList();html+=l.heading;continue}
   if(!titled&&!a.flat){html+='<div class="obTitle">'+(a.simple?'<small class="simpleOrder" title="AIの階層を確認できなかったため、すべての文を本文順に表示しています。">本文順</small>':'<strong>'+scholar.inline(a.title)+'</strong>')+cite(r.p,r.end)+'</div>';titled=true}
   const nested=open&&l.depth===2
   if(!open)html+='<ol type="a">'
   if(nested&&!sub){html+='<ol type="i">';sub=true}
   if(!nested&&sub){html+='</ol>';sub=false}
   if(!nested&&open)html+='</li>'
   open=true
   html+='<li><span class="obSentence">'+scholar.inline(l.text)+'</span>'+(nested?'</li>':'')
  }
  closeList()
  if(a.flat)html+=flow28.citeFor(r)
  html+='</div>'
  return (mode===1?'<div class="tx">'+format(readable.text(r))+'</div>':'')+html
 }
 function bar(){
   return offline?'':'<div id="obBar" hidden></div>'
 }
 function eligible(){
   return rows.flatMap((r,i)=>(custom?imp.translated(r):i>=3&&r.j)&&readable.text(r)&&r.j.trim()?[i]:[])
 }
 function indices(ids){
   if(scope==='full')return ids
   const value=i=>scope==='page'?rows[i].p:i
   if(!ids.some(i=>value(i)===target))target=ids.length?value(ids[0]):0
   return ids.filter(i=>value(i)===target)
 }
 function formatting(){
   page.dataset.marker=marker
   page.dataset.density=density
 }
 function refresh(){
   const el=$('obBar')
   if(!el)return
   el.hidden=!shown
   if(!shown){el.replaceChildren();return}
   formatting()
   const all=eligible(),ids=indices(all),plain=form==='plain'
   const have=ids.filter(i=>record(i)).length
   const left=ids.filter(i=>needed(i,plain,redo)).length
   const lock=imp.busy()?' disabled':''
   const select=(id,title,options,value)=>'<label class="toolSelect"><span>'+title+'</span><select id="'+id+'"'+lock+'>'+options.map(([k,v])=>'<option value="'+k+'"'+(k===value?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>'
   const pages=[...new Set(all.map(i=>rows[i].p))]
   const range=select('obScope','対象',[['full','訳文すべて'],['page','ページ指定'],['one','段落指定']],scope)
   const pick=scope==='full'||!all.length?'':select('obTarget',scope==='page'?'ページ':'段落',scope==='page'?pages.map(n=>[n,'p. '+n]):all.map(i=>[i,'p. '+rows[i].p+'　'+rows[i].j.slice(0,28)]),target)
   const structure=select('obForm','構成',[['tree','見出し・階層つき'],['plain','本文順（1文ずつ）']],form)
   const model=plain?'<div class="toolModel"><span>整形方法</span><div class="plainMode">@align-left@ この端末で整形 <small>AIなし</small></div></div>':modelControl('箇条書きモデル',lock,'obModel')
   const action=task?'<button class="secondary toolAction" onclick="outline.stop()">@square@ 停止</button>':
     '<button class="primary toolAction" id="obStart"'+(!left||lock?' disabled':'')+'>@list@ 箇条書きに変更</button>'
   const note=task?status:!all.length?'翻訳済みの本文がありません。':status
   el.innerHTML='<div class="toolDeck" aria-label="箇条書き設定"><div class="toolsTitle"><span>箇条書き <b>'+have+' / '+ids.length+' 区分</b></span>'+
     (!all.length?'<button onclick="topMode(0)">全文訳へ @arrow-right@</button>':'')+'</div>'+
     '<div class="toolsMain">'+model+'<div class="toolPair">'+range+structure+'</div>'+action+'</div>'+
     '<div class="toolsBottom">'+pick+select('obMarker','記号',[['number','番号'],['dot','黒丸'],['dash','ダッシュ']],marker)+
     select('obDensity','行間',[['normal','標準'],['tight','狭め'],['wide','広め']],density)+
     (!plain&&have?'<label class="toolCheck"><input type="checkbox" id="obRedo"'+(redo?' checked':'')+lock+'>作成済みも再生成</label>':'')+'</div>'+
     (note?'<ul role="status" class="toolNotices"><li>'+esc(note)+'</li></ul>':'')+'</div>'
   const change=(id,fn)=>{
     const field=$(id)
     if(field)field.onchange=()=>{fn(field);status='';refresh();$(id)?.focus({preventScroll:true})}
   }
   change('obScope',f=>{scope=f.value;target=scope==='page'?rows[active]?.p:active;redo=false})
   change('obTarget',f=>{target=Number(f.value);redo=false})
   change('obForm',f=>{form=f.value;redo=false})
   change('obRedo',f=>redo=f.checked)
   change('obMarker',f=>{marker=f.value;store('folio.marker',marker)})
   change('obDensity',f=>{density=f.value;store('folio.density',density)})
   if($('obStart'))$('obStart').onclick=()=>run()
 }
 function needed(i,plain,again){
   const a=record(i)
   return !a||(plain?!a.flat:!!a.flat||again)
 }
 function summary(){
   const count=rows.reduce((n,r,i)=>n+(record(i,mode===2)?.simple?1:0),0)
   return count?'　'+count+' 区分は階層を付けず、本文順に全ての文を表示しています。':''
 }
 async function make(i,src,signal,args,name){
     const k=key(),r=rows[i]
     if(!readable.text(r)||!src&&custom&&!imp.translated(r))return
     const text=src?readable.text(r):textFor(r),sentences=split(text)
     signal.throwIfAborted()
     let structure
     if(sentences.length<=250&&text.length<=10000){
       const response=await credits.send('/outline',{method:'POST',headers:{'Content-Type':'application/json'},signal,body:JSON.stringify({...args,sentences})})
       const result=await response.json().catch(()=>null)
       signal.throwIfAborted()
       // Only a malformed outline can fall back. Do not mask provider,
       // authorization, network, cancellation, budget or refusal errors.
       const mismatch=response.status===422&&/見出しまたは文数|階層を確認/.test(result?.error||'')
       if(!response.ok&&!mismatch)throw Error(result?.error||'箇条書きを取得できませんでした。')
       if(response.ok&&valid(result,sentences.length)){
         structure={title:result.title.trim(),levels:[1,...result.levels.slice(1)],lines:sentences}
       }
     }
     if(!structure){
       const existing=record(i,src)
       if(existing&&!existing.simple)return
       structure=simple(text)
     }
     signal.throwIfAborted()
     if(k!==key()||text!==(src?readable.text(r):textFor(r)))throw Error('本文が変わりました。')
     let next
     await imp.access(['translations'],'readwrite',g=>{
       const table=g('translations'),read=table.get(k)
       read.onsuccess=()=>{
         next={...read.result,[(src?'src:':'read:')+i]:{text,...structure,model:name,at:Date.now()}}
         table.put(next,k)
       }
     })
     data=next;updateUnit(i)

 }
 function display(on,nextMode=mode){shown=on;setMode(nextMode)}
 // Keep a previous AI hierarchy when switching to a flat list. Both layouts
 // are bound to the saved translation, never the extracted source text.
 async function layout(i,plain,signal){
   const k=key(),text=rows[i].j,a=record(i)
   const value={...(a||simple(text)),text,flat:plain,at:Date.now()}
   signal.throwIfAborted()
   let next
   await imp.access(['translations'],'readwrite',g=>{
     const table=g('translations'),read=table.get(k)
     read.onsuccess=()=>{next={...read.result,['read:'+i]:value};table.put(next,k)}
   })
   if(k===key()){data=next;updateUnit(i)}
 }
 async function run(saved){
   const plain=saved?.plain??(form==='plain'),again=saved?.again??redo
   const available=eligible(),ids=saved?.ids??indices(available)
   const k=key(),done=new Set(saved?.done||[])
   const targets=ids.filter(i=>available.includes(i)&&!done.has(i)&&needed(i,plain,again))
   if(imp.busy()||!targets.length)return refresh()
   const requests=targets.filter(i=>!plain&&(again||!record(i)||record(i).simple))
   const name=requests.length?modelTitle():'この端末'
   if(requests.length){
     if(pendingAI()){status='モデルの使用中です。';refresh();return}
     if(!await allowModel('outline')||imp.busy()||pendingAI()||key()!==k)return
     if(!isLocalModel()&&!confirm(name+' に訳文 '+requests.length+' 区分を送ります。\n'+(chosenModel==='codex'?'Codex 利用枠を使います。':credits.estimate(chosenModel,requests.map(i=>rows[i].j),requests.length)+'\n'+credits.state())+'\n開始しますか？'))return
   }
   const args=requests.length?modelParams():null
   const resume=()=>{if(k===key())return run({ids,again,plain,done:[...done]})}
   const ctrl=task=new AbortController()
   form=plain?'plain':'tree'
   if(!shown||sheets.current())display(true,0)
   jobs.clear(true)
   let n=ids.length-targets.length,idx=targets[0]
   const track=jobs.add('outline','箇条書き',name,ids.length,n,'実行中',resume)
   try{
     for(const i of targets){
       idx=i;ctrl.signal.throwIfAborted()
       if(k!==key()||(custom&&!imp.translated(rows[i])))throw Error('訳文が変わりました。')
       status='作成中　'+n+' / '+ids.length+'　p. '+rows[i].p
       refresh()
       if(requests.includes(i))await make(i,false,ctrl.signal,args,name)
       else await layout(i,plain,ctrl.signal)
       done.add(i);track(++n)
     }
     redo=false;status=''
   }catch(e){
     const phase=ctrl.signal.aborted?(ctrl.paused?'一時停止':'停止'):'エラー'
     status=phase+'　p. '+rows[idx].p+(ctrl.signal.aborted?'':'　'+e.message)
     track(n,phase,ctrl.signal.aborted?'':status)
   }finally{
     task=null;refresh();imp.refresh()
   }
 }
 function stop(pause=false){if(task){task.paused=pause;task.abort()}}
 const retry=i=>run({ids:[i],plain:false,again:true})
 return {make,simple,summary,retry,display,load,enabled,busy,items,view,bar,refresh,stop}
})()

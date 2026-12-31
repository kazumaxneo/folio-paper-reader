const outline=(()=>{
 let shown=false,task=null,data={},status='',scope='full',target=0,form='tree',redo=false,short=false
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
 // Regular outlines always use the exact translation, including whitespace.
 function simple(text){
  const lines=split(text)
  return {simple:true,title:'本文順',lines,levels:lines.map(()=>1)}
 }
 const valid=(a,count)=>typeof a?.title==='string'&&a.title.trim().length>0&&a.title.length<=240&&
   Array.isArray(a.levels)&&a.levels.length===count&&a.levels.every(n=>n===1||n===2)
 function record(i,source=false,brief=false){
  if(!readable.text(rows[i]))return
  const a=data[(source?'src:':brief?'short:':'read:')+i]
  const r=rows[i],value=source?readable.text(r):textFor(r)
  if(!source&&custom&&!imp.translated(r))return
  const matches=a?.text===value&&Array.isArray(a.levels)&&(!a.lines||Array.isArray(a.lines)&&a.lines.join('')===value)&&valid(a,(a.lines||split(value)).length)
  if(brief)return matches&&Array.isArray(a.shortened)&&a.shortened.length===a.levels.length?a:undefined
  if(matches&&(!r.combined||!r.at||a.at>=r.at))return a
  if(!source&&r.j===value&&Array.isArray(r.combined?.lines)&&r.combined.lines.join('')===value&&valid(r.combined,r.combined.lines.length))return {...r.combined,text:value,model:r.model}
  return matches?a:undefined
 }
 async function load(){
  data={};shown=false;status='';scope='full';target=0;form='tree';redo=false;short=false
  if(offline)return
  const k=key()
  try{
   const [v]=await imp.access(['translations'],'readonly',g=>[g('translations').get(k)])
   if(k===key()){
     data=v||{}
     short=get('folio.short.'+idKey(),false)&&rows.some((_,i)=>record(i,false,true))
   }
  }catch{}
 }
 // Batch jobs and translation progress always consume the full-length version.
 function items(i,source=false,brief=false){
  const reduced=brief&&!source?record(i,false,true):null
  const a=reduced||record(i,source)
  if(!a)return null
  const sentences=reduced?.shortened||a.lines||split(a.text)
  if(sentences.length!==a.levels.length)return null
  return {title:a.title,simple:!!a.simple||!!a.flat,flat:!!a.flat,brief:!!reduced,model:a.model,lines:sentences.map((text,j)=>({text,depth:a.flat?1:a.levels[j]}))}
 }
 const visibleItems=(i,source=false)=>items(i,source,short)
 function setShort(value){
   if(short===value)return
   short=value
   store('folio.short.'+idKey(),short)
   if(shown)rows.forEach((_,i)=>{if(data['short:'+i])updateUnit(i)})
 }
 function view(r,i){
  if(!shown)return
  const a=visibleItems(i,mode===2)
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
   const saved=ids.map(i=>record(i,false,short)).filter(Boolean)
   const have=saved.length
   const left=ids.filter(i=>needed(i,plain,redo,short)).length
   const lock=imp.busy()?' disabled':''
   const select=(id,title,options,value)=>'<label class="toolSelect"><span>'+title+'</span><select id="'+id+'"'+lock+'>'+options.map(([k,v])=>'<option value="'+k+'"'+(k===value?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>'
   const pages=[...new Set(all.map(i=>rows[i].p))]
   const range=select('obScope','対象',[['full','訳文すべて'],['page','ページ指定'],['one','段落指定']],scope)
   const pick=scope==='full'||!all.length?'':select('obTarget',scope==='page'?'ページ':'段落',scope==='page'?pages.map(n=>[n,'p. '+n]):all.map(i=>[i,'p. '+rows[i].p+'　'+rows[i].j.slice(0,28)]),target)
   const structure=select('obForm','構成',[['tree','見出し・階層つき'],['plain','本文順（1文ずつ）']],form)
   const model=plain?'<div class="toolModel"><span>整形方法</span><div class="plainMode">@align-left@ この端末で整形 <small>AIなし</small></div></div>':modelControl('箇条書きモデル',lock,'obModel')
   const variants=plain?'':'<div class="obVariants" role="group" aria-label="箇条書きの情報量">'+
     '<button type="button" id="obFull" aria-pressed="'+!short+'"'+lock+'>そのまま</button>'+
     '<button type="button" id="obShort" aria-pressed="'+short+'"'+lock+'>@list-minus@ 少し短く</button></div>'
   const action=task?'<button class="secondary toolAction" onclick="outline.stop()">@square@ 停止</button>':
     '<button class="primary toolAction" id="obStart"'+(!left||lock?' disabled':'')+'>@list@ '+(short?'短めにまとめる':'箇条書きに変更')+'</button>'
   let hint=''
   if(short){
     const rejected=saved.filter(a=>a.unverified).length
     if(rejected)hint=rejected+' 区分は照合できない箇所の訳文をそのまま残しました。'
     else if(left)hint='結果・数値・条件を残し、重複や長い表現を中心に1〜2割の短縮を目指します。'
   }
   const note=task?status:!all.length?'翻訳済みの本文がありません。':!plain&&translationOnly(chosenModel)?'箇条書きには Qwen3 などの汎用モデルか Codex を選択してください。':status||hint
   el.innerHTML='<div class="toolDeck" aria-label="箇条書き設定"><div class="toolsTitle"><span>箇条書き <b>'+have+' / '+ids.length+' 区分</b></span>'+
     (short&&have?'<span class="obReduction" title="作成済みの本文の文字数で比較">'+reduction(saved)+'</span>':'')+
     (!all.length?'<button onclick="topMode(0)">全文訳へ @arrow-right@</button>':'')+'</div>'+
     '<div class="toolsMain">'+model+'<div class="toolPair">'+range+structure+'</div>'+action+'</div>'+
     '<div class="toolsBottom">'+variants+pick+select('obMarker','記号',[['number','番号'],['dot','黒丸'],['dash','ダッシュ']],marker)+
     select('obDensity','行間',[['normal','標準'],['tight','狭め'],['wide','広め']],density)+
     (!plain&&have?'<label class="toolCheck"><input type="checkbox" id="obRedo"'+(redo?' checked':'')+lock+'>作成済みも再生成</label>':'')+'</div>'+
     (note?'<ul role="status" class="toolNotices"><li>'+esc(note)+'</li></ul>':'')+'</div>'
   const change=(id,fn)=>{
     const field=$(id)
     if(field)field.onchange=()=>{fn(field);status='';refresh();$(id)?.focus({preventScroll:true})}
   }
   change('obScope',f=>{scope=f.value;target=scope==='page'?rows[active]?.p:active;redo=false})
   change('obTarget',f=>{target=Number(f.value);redo=false})
   change('obForm',f=>{form=f.value;redo=false;if(form==='plain')setShort(false)})
   for(const id of ['obFull','obShort'])if($(id))$(id).onclick=()=>{
     if(imp.busy()||short===(id==='obShort'))return
     status='';redo=false;setShort(id==='obShort');refresh();$(id)?.focus({preventScroll:true})
   }
   change('obRedo',f=>redo=f.checked)
   change('obMarker',f=>{marker=f.value;store('folio.marker',marker)})
   change('obDensity',f=>{density=f.value;store('folio.density',density)})
   if($('obStart'))$('obStart').onclick=()=>run()
 }
 function reduction(saved){
   let before=0,after=0
   for(const a of saved){before+=a.before;after+=a.after}
   const percent=before?Math.round(100*(before-after)/before):0
   return percent?'本文を '+percent+'% 短縮':'元の文量を維持'
 }
 function needed(i,plain,again,brief){
   const a=record(i,false,brief)
   return !a||(plain?!a.flat:!!a.flat||again)
 }
 function summary(){
   const count=rows.reduce((n,r,i)=>n+(record(i,mode===2)?.simple?1:0),0)
   return count?'　'+count+' 区分は階層を付けず、本文順に全ての文を表示しています。':''
 }
 // Shortening needs more output tokens than hierarchy alone. Send groups
 // bounded by sentence breaks, retaining the original row as the save unit.
 function packs(sentences,brief){
   if(!brief)return [sentences]
   const list=[]
   let part=[],size=0
   for(const s of sentences){
     if(part.length&&(size+s.length>1400||part.length>=24)){list.push(part);part=[];size=0}
     part.push(s);size+=s.length
   }
   if(part.length)list.push(part)
   return list
 }
 const sendable=(part,brief)=>part.length<=250&&part.join('').length<=(brief?2200:10000)
 const lengthOf=text=>Array.from(text.replace(/\s/gu,'')).length
 async function request(part,brief,signal,args){
   if(!sendable(part,brief))return
   const body={...args,sentences:part}
   if(brief)body.concise=true
   const response=await credits.send('/outline',{method:'POST',headers:{'Content-Type':'application/json'},signal,body:JSON.stringify(body)})
   const result=await response.json().catch(()=>null)
   signal.throwIfAborted()
   // Only a malformed outline can fall back. Do not mask provider,
   // authorization, network, cancellation, budget or refusal errors.
   const mismatch=response.status===422&&/見出しまたは文数|階層を確認/.test(result?.error||'')
   if(!response.ok&&!mismatch)throw Error(result?.error||'箇条書きを取得できませんでした。')
   if(!response.ok||!valid(result,part.length))return
   if(brief){
     const out=result.lines
     if(!Array.isArray(out)||out.length!==part.length||
       out.some((s,i)=>typeof s!=='string'||(!s.trim()&&part[i].trim())||lengthOf(s)>lengthOf(part[i]))||
       lengthOf(out.join(''))<lengthOf(part.join(''))*.8)return
   }
   return {title:result.title.trim(),levels:[1,...result.levels.slice(1)],lines:brief?result.lines:part}
 }
 async function make(i,src,signal,args,name,brief=false){
   const k=key(),r=rows[i]
   if(!readable.text(r)||!src&&custom&&!imp.translated(r))return
   const text=src?readable.text(r):textFor(r),sentences=split(text)
   const levels=[],shortened=[]
   let title='',unverified=false
   for(const part of packs(sentences,brief)){
     signal.throwIfAborted()
     const result=await request(part,brief,signal,args)
     if(!result)unverified=true
     if(!title&&result)title=result.title
     levels.push(...(result?.levels||part.map(()=>1)))
     if(brief)shortened.push(...(result?.lines||part))
   }
   signal.throwIfAborted()
   if(k!==key()||text!==(src?readable.text(r):textFor(r)))throw Error('本文が変わりました。')
   const old=record(i,src,brief)
   if(unverified&&old&&!old.simple&&!old.unverified)return
   const base={text,model:name,at:Date.now(),...(title?{title,levels,lines:sentences}:simple(text))}
   const changes={}
   if(brief){
     changes['short:'+i]={...base,shortened,unverified,before:lengthOf(text),after:lengthOf(shortened.join(''))}
   }else changes[(src?'src:':'read:')+i]=base
   // First run in short mode also supplies a full-length hierarchy. Never
   // overwrite a previously saved layout, translation or combined outline.
   const supplyFull=brief&&!record(i)
   let next
   await imp.access(['translations'],'readwrite',g=>{
     const table=g('translations'),read=table.get(k)
     read.onsuccess=()=>{
       if(signal.aborted||k!==key())return
       next={...read.result,...changes}
       if(supplyFull&&next['read:'+i]?.text!==text)next['read:'+i]=base
       table.put(next,k)
     }
   })
   signal.throwIfAborted()
   if(k===key()&&next){data=next;updateUnit(i)}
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
   const brief=!plain&&(saved?.brief??short)
   const available=eligible(),ids=saved?.ids??indices(available)
   const k=key(),done=new Set(saved?.done||[])
   const targets=ids.filter(i=>available.includes(i)&&!done.has(i)&&needed(i,plain,again,brief))
   if(imp.busy()||!targets.length)return refresh()
   const requests=targets.filter(i=>!plain&&(brief||again||!record(i)||record(i).simple))
   const name=requests.length?modelTitle():'この端末'
   if(requests.length){
     if(pendingAI()){status='モデルの使用中です。';refresh();return}
     if(!await allowModel('outline')||imp.busy()||pendingAI()||key()!==k)return
     if(!isLocalModel()){
       const texts=requests.map(i=>rows[i].j)
       const calls=brief?texts.reduce((n,t)=>n+packs(split(t),true).filter(part=>sendable(part,true)).length,0):requests.length
       if(calls&&!confirm(name+' に訳文 '+requests.length+' 区分を送ります。'+(brief?'（短めの箇条書き・'+calls+' 回）':'')+'\n'+(chosenModel==='codex'?'Codex 利用枠を使います。':credits.estimate(chosenModel,texts,calls)+'\n'+credits.state())+'\n開始しますか？'))return
     }
   }
   const args=requests.length?modelParams():null
   const resume=()=>{if(k===key())return run({ids,again,plain,brief,done:[...done]})}
   const ctrl=task=new AbortController()
   form=plain?'plain':'tree'
   setShort(brief)
   if(!shown||sheets.current())display(true,0)
   jobs.clear(true)
   let n=ids.length-targets.length,idx=targets[0]
   const track=jobs.add('outline',brief?'短めの箇条書き':'箇条書き',name,ids.length,n,'実行中',resume)
   try{
     for(const i of targets){
       idx=i;ctrl.signal.throwIfAborted()
       if(k!==key()||(custom&&!imp.translated(rows[i])))throw Error('訳文が変わりました。')
       status='作成中　'+n+' / '+ids.length+'　p. '+rows[i].p
       refresh()
       if(requests.includes(i))await make(i,false,ctrl.signal,args,name,brief)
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
 return {make,simple,summary,retry,display,load,enabled,busy,items,visibleItems,view,bar,refresh,stop}
})()

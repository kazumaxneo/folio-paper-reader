const batchHome=(()=>{
 const key='folio.studyQueue.v1',lock='folio.batchQueue.owner'
 const stamp=()=>{
   const d=new Date()
   return d.getFullYear()+fmt(d.getMonth()+1)+fmt(d.getDate())+'-'+fmt(d.getHours())+fmt(d.getMinutes())+fmt(d.getSeconds())+'-'+crypto.randomUUID().replaceAll('-','').slice(0,12)
 }
 const fresh=()=>({id:stamp(),jobs:[],model:'',art:'saved',from:'en',to:'ja',bullets:false,lesson:false})
 let state=get(key,null)||fresh(),ctrl=null,staging=false,other=false,view='read',work=false,now=null
 const busy=()=>staging||work||other
 const saved=j=>!!j.filename
 const size=n=>(n/1048576).toFixed(1)+' MB'
 const message=(s='')=>{if($('bMessage')){$('bMessage').textContent=s;$('bMessage').hidden=!s}}
 function persist(){
   try{localStorage.setItem(key,JSON.stringify(state))}
   catch{throw Error('ブラウザの空き容量を確認してください。進捗を保存できません。')}
 }
 function normalize(){
   for(const j of state.jobs)if(j.state==='active'){j.state='paused';j.label='中断 · 再開できます'}
 }
 normalize()
 async function exclusive(fn){
   if(busy())return
   await navigator.locks.request(lock,{ifAvailable:true},async l=>{
     if(!l){other=true;paint();message('別のタブで処理中です。そちらで停止・再開できます。');watch();return}
     try{await fn()}catch(e){message(imp.showError(e))}
     finally{staging=false;work=false;ctrl=null;now=null;if($('bModel'))guide();paint()}
   })
 }
 function rawFile(j,read=false,blob){
   return imp.access(['source'],read?'readonly':'readwrite',g=>{
     const t=g('source'),k='queue:'+j.sha
     return [read?t.get(k):blob?t.put(blob,k):t.delete(k)]
   }).then(r=>r[0])
 }
 async function addFiles(files){
   if(busy())return
   switchView('batch')
   const pdf=Array.from(files).filter(f=>/\.pdf$/i.test(f.name)||f.type==='application/pdf')
   if(!pdf.length)return message('PDFファイルまたはPDFを含むフォルダを選択してください。')
   await exclusive(async()=>{
     staging=true;ctrl=new AbortController();paint()
     let duplicates=0,added=0
     try{
       for(const f of pdf){
         if(ctrl.signal.aborted)break
         message('PDFを登録中　'+(added+duplicates+1)+' / '+pdf.length)
         const bytes=await f.arrayBuffer()
         const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')
         if(state.jobs.some(j=>j.sha===sha)){duplicates++;continue}
         if(ctrl.signal.aborted)break
         const j={n:(state.jobs.at(-1)?.n||0)+1,name:f.name,sha,bytes:bytes.byteLength,state:'ready',percent:0,label:'待機中'}
         await rawFile(j,false,new File([bytes],f.name,{type:'application/pdf'}))
         state.jobs.push(j);added++;persist();paint()
       }
       message((ctrl.signal.aborted?'追加を停止しました。':'')+added+' 本を追加しました。'+(duplicates?'同じPDF '+duplicates+' 本を除きました。':''))
     }finally{refreshBooks()}
   })
 }
 async function collect(entry){
   if(entry.isFile)return [await new Promise((ok,no)=>entry.file(ok,no))]
   if(!entry.isDirectory)return []
   const read=entry.createReader(),list=[]
   while(true){
     const chunk=await new Promise((ok,no)=>read.readEntries(ok,no))
     if(!chunk.length)return list
     for(const child of chunk)list.push(...await collect(child))
   }
 }
 async function dropped(e){
   e.preventDefault();$('bDrop')?.classList.remove('hover')
   if(busy())return
   const files=Array.from(e.dataTransfer.files)
   const items=Array.from(e.dataTransfer.items||[]).map(i=>i.webkitGetAsEntry?.()).filter(Boolean)
   try{await addFiles(items.length?(await Promise.all(items.map(collect))).flat():files)}
   catch(e){message(imp.showError(e))}
 }
 async function remove(n){
   if(busy())return
   const selected=state.jobs.filter(j=>!n||j.n===n)
   if(!selected.length||!n&&!confirm('この一覧を空にしますか？ 保存済みのHTML、ライブラリのPDF、訳文、図解は残ります。'))return
   await exclusive(async()=>{
     if(n)state.jobs=state.jobs.filter(j=>j.n!==n)
     else state=fresh()
     if(!state.jobs.length)state=fresh()
     if(!state.jobs.some(j=>j.book||j.filename))state.jobs.forEach((j,i)=>j.n=i+1)
     persist()
     for(const j of selected)await rawFile(j)
     message()
   })
 }
 function row(j){
   const el=document.createElement('div')
   el.className='bJob';el.id='bItem'+j.n
   el.innerHTML='<div class="bNo">'+fmt(j.n)+'</div><div class="bCore"><div class="bTitle"><b></b><span></span></div><div class="bMini"><i></i></div><div class="bInfo"></div><div class="bWarn"></div></div><div class="bActs"></div>'
   el.querySelector('b').textContent=j.name.replace(/\.pdf$/i,'').replace(/^\d{2}[_-]/,'')
   el.querySelector('b').title=j.name
   const progress=el.querySelector('.bMini')
   progress.setAttribute('role','progressbar');progress.setAttribute('aria-label',j.name)
   progress.setAttribute('aria-valuemin','0');progress.setAttribute('aria-valuemax','100')
   return el
 }
 function renderJob(j){
   const el=$('bItem'+j.n)
   el.dataset.state=j.state
   el.querySelector('.bTitle span').textContent=j.percent+'%'
   el.querySelector('.bMini i').style.width=j.percent+'%'
   el.querySelector('.bMini').setAttribute('aria-valuenow',j.percent)
   const text=j.total?'訳 '+j.translated+'/'+j.total+(j.listed!=null?'　箇条書き '+j.listed+'/'+j.total:'')+(j.artTotal?'　AI図 '+j.artDone+'/'+j.artTotal:''):size(j.bytes)
   el.querySelector('.bInfo').textContent=j.label+'　·　'+text+(j.size?'　·　HTML '+size(j.size):'')
   el.querySelector('.bWarn').textContent=j.error||(j.warnings||[]).join('　')
   const acts=el.querySelector('.bActs')
   const controls=(saved(j)?'<button data-op="read" title="静的HTMLを開く">@book-open@ 読む</button><button data-op="mail" title="この論文を自分にメール">@mail@</button>':'')+
   (!busy()&&(j.state==='error'||j.retry||j.state==='paused')?'<button data-op="retry" title="この論文の未処理部分を再試行">@rotate-cw@ 再試行</button>':'')+
   (!busy()&&!saved(j)?'<button data-op="remove" title="一覧から外す">@x@</button>':'')
   if(acts.dataset.op!==controls){acts.dataset.op=controls;acts.innerHTML=controls}
 }
 function paint(){
   if(!$('bList'))return
   const list=state.jobs,n=list.length,done=list.filter(j=>j.state==='done').length
   const files=list.filter(saved),errors=list.filter(j=>j.state==='error').length
   const more=list.filter(j=>j.state!=='done').length,review=list.filter(j=>j.retry).length
   const warnings=list.filter(j=>j.retry||j.missing).length
   $('bList').classList.toggle('dense',n>=5);const tab=$('batchTab')
   tab.querySelector('small').textContent=n?done+' / '+n:''
   tab.querySelector('small').hidden=!n
   $('bCount').textContent=done+' / '+n+' 本'
   $('bHeadline').textContent=other?'別のタブで実行中':staging?'PDFを登録中':work?(ctrl?.signal.aborted?'停止しています…':'バッチ処理中'):errors?'要確認 '+errors+' 本':n&&!more?(warnings?'保存完了 · 要確認 '+warnings+' 本':'保存完了'):list.some(j=>j.state==='paused')?'停止中':n?'開始できます':'バッチ処理'
   $('bSection').hidden=!n
   $('bDrop').classList.toggle('small',!!n)
   $('bChoose').disabled=$('bFolder').disabled=$('bModel').disabled=$('bArt').disabled=$('bToken').disabled=busy()
   $('readTab').disabled=busy()
   $('bReset').hidden=busy()||!n
   $('bStart').hidden=busy()||!n||(!more&&!review)
   $('bStart').innerHTML=(!more&&review?'@rotate-cw@ 要確認分を再試行':list.some(j=>j.state==='paused'||j.state==='error')?'@play@ 続きから再開':'@play@ '+more+' 本を開始')
   $('bStop').hidden=!ctrl
   $('bStop').disabled=!!ctrl?.signal.aborted
   $('bFolderOpen').hidden=$('bMail').hidden=!files.length
   $('bMail').title='保存した '+files.length+' 本を添付'
   $('bWhere').textContent=state.folder||'保存先　ドキュメント / Folio / バッチ出力'
   const holder=$('bList')
   if(holder.children.length!==n||list.some((j,k)=>holder.children[k]?.id!=='bItem'+j.n||holder.children[k]?.querySelector('b').title!==j.name))holder.replaceChildren(...list.map(row))
   const meter=$('bMeter')
   meter.setAttribute('aria-valuemax',Math.max(n,1));meter.setAttribute('aria-valuenow',done)
   if(meter.children.length!==n)meter.replaceChildren(...list.map(()=>document.createElement('i')))
   list.forEach((j,i)=>{meter.children[i].dataset.state=j.state;meter.children[i].title=j.name+' · '+j.label;renderJob(j)})
   $('bHeadline').classList.toggle('live',!!work)
   $('bOptions').hidden=busy()
   $('bDrop').hidden=busy()
   $('bGuide').hidden=busy()
   $('bHow').hidden=busy()||n>0
   $('bMessage').hidden=!$('bMessage').textContent
 }
 function switchView(mode){
   if(mode==='read'&&busy())return
   view=mode
   $('bArea').hidden=mode!=='batch';$('bLibrary').hidden=mode==='batch'
   $('readTab').setAttribute('aria-pressed',mode==='read')
   $('batchTab').setAttribute('aria-pressed',mode==='batch')
   modal.scrollTop=0
   if(mode==='batch')paint()
 }
 function refreshBooks(){
   if(!$('bArea'))return
   $('bMessage').hidden=!$('bMessage').textContent
 }
 function options(){
   if(!$('bModel')||busy())return
   const target=$('bModel'),prev=state.model||chosenModel
   target.replaceChildren()
   for(const [id,name] of localChoices)if(installedModels.includes(id))target.add(new Option(name+(translationOnly(id)?' · 翻訳専用':' · この端末'),id))
   if(codexState==='ready')target.add(new Option('Codex · ChatGPT 契約','codex'))
   for(const [id,name] of apiChoices)target.add(new Option(name+' · API',id))
   if([...target.options].some(o=>o.value===prev))target.value=prev
   else{
     target.add(new Option('モデルを選択してください',''),0);target.value=''
   }
   $('bArt').value=state.art||'saved'
   $('bFrom').value=state.from||'en';$('bTo').value=state.to||'ja'
   $('bBullets').checked=!!state.bullets;$('bLesson').checked=!!state.lesson
   guide()
 }
 function guide(){
   const model=$('bModel').value,art=$('bArt').value
   const specialized=translationOnly(model)
   for(const id of ['bBullets','bLesson']){
     const field=$(id)
     field.disabled=specialized
     if(specialized)field.checked=false
   }
   const api=!!model&&!isLocalModel(model)&&model!=='codex'||art==='openai'
   $('bToken').hidden=!api||!!apiSessionKey||envKey
   $('bBudget').hidden=!api
   $('bGuide').textContent=(art==='saved'?'原図・原表と作成済みの図解を収録。':'概要図、全体像5枚、序論、検出した各図の解説図を生成。'+(art==='codex'?'Codex の契約枠を使用。':'GPT Image のAPI予算を使用。'))+
   (api?' '+credits.state():'')+(art!=='saved'&&isLocalModel(model)?' 翻訳と並行して作図します。':'')
   if(specialized)$('bGuide').textContent='翻訳専用です。箇条書き・先生の解説には汎用モデルを選択してください。 '+$('bGuide').textContent
 }
 async function start(n){
   if(busy()||imp.busy()||pending||imp.artBusy()||modelSetup.busy())return message('モデルの準備と読書画面のAI処理が終わってから開始してください。')
   const more=state.jobs.some(j=>j.state!=='done')
   let tasks=state.jobs.filter(j=>n?j.n===n:more?j.state!=='done':j.retry)
   if(!tasks.length)return
   await modelsReady
   const model=$('bModel').value,art=$('bArt').value
   const options={art,from:$('bFrom').value,to:$('bTo').value,bullets:$('bBullets').checked,lesson:$('bLesson').checked}
   if(options.from===options.to)return message('翻訳元と翻訳先に別の言語を選択してください。')
   if(!model||isLocalModel(model)&&!installedModels.includes(model))return message('利用可能なモデルを選択してください。')
   if((model==='codex'||art==='codex')&&codexState!=='ready')return message('Codex に接続できません。設定を確認するか、作図方法を変更してください。')
   const api=!!model&&!isLocalModel(model)&&model!=='codex'||art==='openai'
   const token=$('bToken').value.trim()||apiSessionKey
   if(api&&(keyProblem(token)||!envKey&&!token))return message(keyProblem(token)||'API キーが必要です。')
   const disclosure=[
     tasks.length+' 本を順に処理します。訳文と図は保存済みのものを再利用します。',
     imp.languages[options.from]+' → '+imp.languages[options.to]+'　全文訳'+(options.bullets?' ＋ 箇条書き':'')+(options.lesson?' ＋ 先生の解説（日本語）':''),
     '翻訳モデル　'+modelTitle(model)+(isLocalModel(model)?'（この端末）':'（本文をクラウドに送信）'),
     art==='saved'?'追加の作図なし':'作図　'+(art==='codex'?'Codex の利用枠':'OpenAI API')+'。新規の論文1本につき概要1枚＋全体像5枚＋序論・各図の枚数分。題名、本文抜粋、図の説明文、原図の切り抜きをクラウドに送ります。',
     api?'送信前に対象全体の概算を表示します。'+credits.state():'','保存先　ドキュメント / Folio / バッチ出力',api?'まずこの端末で概算を計算しますか？':'メールは送信しません。開始しますか？'
   ].filter(Boolean).join('\n')
   if(!confirm(disclosure))return
   if(api&&!await credits.setup())return
   await exclusive(async()=>{
     const before={model:chosenModel,api:apiSessionKey}
     ctrl=new AbortController();work=true
     const signal=ctrl.signal
     document.body.classList.add('welcome')
     chosenModel=model
     if(api)apiSessionKey=token
     $('bToken').value=''
     Object.assign(state,options,{model,started:true})
     message();jobs.clear();paint()
     let interrupted=false
     try{
       if(api){
         // Estimate from extracted text and missing artwork in a local pass.
         // No files are submitted until the combined amount has been shown.
         const cost={count:0,calls:0,bytes:0,images:0},ready=[]
         for(const job of tasks){
           if(signal.aborted)break
           now=job
           const previous=job.state
           job.state='active';job.label='概算を計算中';job.error=''
           persist();paint()
           try{
             const file=job.book?null:await rawFile(job,true)
             if(!job.book&&!file)throw Error('登録元のPDFを再度追加してください。')
             const part=await batchRun.execute(job,state.id,file,options,signal,next=>{
               job.label='概算を計算中　'+next.label
               if(next.book){job.book=next.book;persist()}
               renderJob(job)
             },true)
             for(const k of Object.keys(cost))cost[k]+=part[k]
             ready.push(job)
             job.state=previous==='done'?'done':'ready';job.label='概算済み'
           }catch(e){
             if(signal.aborted){job.state='paused';job.label='停止中';break}
             job.state='error';job.label='要確認';job.error=imp.showError(e)
           }finally{persist();paint()}
         }
         tasks=ready
         if(!signal.aborted&&tasks.length){
           const summary=[tasks.length+' 本分の見積もり',cost.count?credits.estimateSize(model,cost.bytes,cost.count,cost.calls):'',cost.images?credits.images(cost.images,true):'',credits.state(),'この予算内で上から順に実行しますか？'].filter(Boolean).join('\n')
           if(!confirm(summary)){message('処理開始を取り消しました。APIには送信していません。');return}
         }
       }
       for(const job of tasks){
         if(signal.aborted)break
         now=job
         job.state='active';job.label='準備中';job.error=''
         persist();paint()
         const holder=$('bList'),node=$('bItem'+job.n)
         if(node.offsetTop+node.offsetHeight>holder.scrollTop+holder.clientHeight||node.offsetTop<holder.scrollTop)holder.scrollTop=Math.max(0,node.offsetTop-30)
         let lastStamp=0
         const update=next=>{
           Object.assign(job,next);renderJob(job)
           if(Date.now()-lastStamp>950||next.book){persist();lastStamp=Date.now()}
         }
         try{
           const file=job.book?null:await rawFile(job,true)
           if(!job.book&&!file)throw Error('登録元のPDFを再度追加してください。')
           const result=await batchRun.execute(job,state.id,file,options,signal,update)
           Object.assign(job,result,{state:'done'})
           state.folder=result.folder
         }catch(e){
           if(signal.aborted){job.state='paused';job.label='停止中';break}
           job.state='error';job.label='要確認';job.error=imp.showError(e)
           if(batchRun.needSetup(e)){interrupted=true;message('モデル・接続・予算を確認してから再開してください。');break}
         }finally{
           if(job.book)radarProgress.end(job.book,job.state==='done'?'完了':job.state==='error'?'エラー':'停止')
           if(job.book)await rawFile(job).catch(()=>{})
           persist();paint()
         }
       }
       if(signal.aborted)message('停止しました。保存した区分と図を引き継いで再開できます。')
       else if(!interrupted)message(state.jobs.some(j=>j.state==='error')?'正常な論文は保存しました。要確認の論文は個別に再試行できます。':'保存したHTMLはFolioを終了しても開けます。')
     }finally{
       originals.reset()
       chosenModel=before.model;apiSessionKey=before.api;modelIndicator()
       state.started=false;persist()
     }
   })
 }
 function stop(){
   ctrl?.abort()
   if(now&&now.state==='active')now.label='停止しています…'
   paint()
 }
 function download(blob,name){
   const link=document.createElement('a')
   link.href=URL.createObjectURL(blob);link.download=name;link.click()
   setTimeout(()=>URL.revokeObjectURL(link.href),60000)
 }
 async function read(job){
   const blob=await batchRun.shelf({op:'read',id:state.id,file:job.filename},null,true)
   const url=URL.createObjectURL(blob.slice(0,blob.size,'text/html;charset=utf-8'))
   const d=document.createElement('dialog');d.className='batchPreview'
   d.innerHTML='<div class="bRow"><strong>保存したHTML</strong><button class="secondary">@download@ 保存</button><button class="square" title="閉じる">@x@</button></div><iframe title="静的HTML" sandbox=""></iframe>'
   d.querySelector('iframe').src=url
   d.querySelector('.secondary').onclick=()=>download(blob,job.filename)
   d.querySelector('.square').onclick=()=>d.close()
   modal.append(d);d.onclose=()=>{URL.revokeObjectURL(url);d.remove()};d.showModal()
 }
 async function mail(list){
   const id=state.id,files=list.filter(saved).map(j=>j.filename)
   const {groups,to}=await batchRun.shelf({op:'plan',id,files})
   const dlg=document.createElement('dialog');dlg.className='batchMail'
   dlg.innerHTML='<div class="bRow"><h3>自分にメール</h3><button class="square" title="閉じる">@x@</button></div><p>保存済みのHTMLを添付します。17 MBを超える場合は、組ごとに送れます。</p>'+
     '<div class="modelForm"><label>宛先・送信元<input type="email" autocomplete="off" class="bAddress"></label><label>添付する論文<select></select></label><div class="bFiles"></div>'+
     '<button class="secondary draft">@mail@ 添付済み下書きを保存（.eml）</button><details><summary>Gmail から自分に送る</summary><label>Google アプリパスワード<input autocomplete="off" type="password" placeholder="16文字・保存しません"></label><button class="primary deliver">@send@ この組を送信</button></details><small role="status"></small></div>'
   const select=dlg.querySelector('select'),address=dlg.querySelector('.bAddress'),pass=dlg.querySelector('[type=password]'),info=dlg.querySelector('small')
   address.value=to;address.readOnly=!!to
   groups.forEach((g,i)=>select.add(new Option((i+1)+' / '+groups.length+' 組　 · 　'+g.files.length+' 本　 · 　'+size(g.size),String(i))))
   select.onchange=()=>{dlg.querySelector('.bFiles').textContent=groups[+select.value].files.join('\n');info.textContent=''}
   select.onchange()
   let sending=false
   async function run(op){
     if(sending)return
     const g=groups[+select.value],dest=address.value.trim(),idx=+select.value
     if(!dest||!address.checkValidity()){info.textContent='自分のメールアドレスを入力してください。';return}
     if(op==='send'&&!confirm('宛先　'+dest+'\n下記のHTMLを添付して送信しますか？\n'+g.files.join('\n')))return
     sending=true;select.disabled=true;info.textContent='処理中…'
     try{
       const body={op,id,files:g.files,to:dest}
       if(op==='send'){body.confirmed=true;body.password=pass.value.replace(/\s+/g,'');pass.value=''}
       const result=await batchRun.shelf(body,null,op==='draft')
       if(op==='draft')download(result,'Folio-'+(idx+1)+'.eml')
       info.textContent=op==='draft'?'添付済み下書きを保存しました。未送信です。':'送信しました。'
       select.options[idx].textContent=select.options[idx].textContent.replace(/　✓.*/,'')+(op==='draft'?'　✓ 下書き':'　✓ 送信済み')
     }catch(e){info.textContent=imp.showError(e)}
     finally{sending=false;select.disabled=false}
   }
   dlg.querySelector('.draft').onclick=()=>run('draft')
   dlg.querySelector('.deliver').onclick=()=>run('send')
   dlg.querySelector('.square').onclick=()=>{if(!sending)dlg.close()}
   dlg.oncancel=e=>{if(sending)e.preventDefault()}
   dlg.onclose=()=>{pass.value='';dlg.remove()}
   modal.append(dlg);dlg.showModal()
 }
 const act=fn=>()=>Promise.resolve().then(fn).catch(e=>message(imp.showError(e)))
 function attach(home){
   const lib=document.createElement('div')
   lib.id='bLibrary'
   lib.append(...Array.from(content.childNodes))
   content.append(lib)
   content.insertAdjacentHTML('afterbegin','<div class="bTabs"><button id="readTab">@book-open@ 1本ずつ読む</button><button id="batchTab">@layers@ バッチモード <small hidden></small></button></div>')
   content.insertAdjacentHTML('beforeend','<div id="bArea" hidden>'+
   '<div id="bDrop"><div class="bDropTitle">@files@ PDFをここにドロップ</div><span>複数ファイル・フォルダに対応</span><div><button class="primary" id="bChoose">@file-plus-2@ PDFを選択</button><button class="secondary" id="bFolder">@folder-open@ フォルダを選択</button></div></div>'+
   '<input type="file" id="bPDFs" accept=".pdf,application/pdf" multiple hidden><input type="file" id="bDir" webkitdirectory multiple hidden>'+
   '<p id="bHow">同じ設定でPDFを上から順に翻訳します。論文ごとに、訳文と原文を切り替えられるHTMLを保存します。</p>'+
   '<div id="bOptions"><label>翻訳モデル<select id="bModel"></select></label><label>AI作図<select id="bArt"><option value="codex">すべて生成 · Codex</option><option value="openai">すべて生成 · OpenAI API</option><option value="saved">新規生成なし</option></select></label>'+
   '<label>翻訳元<select id="bFrom"></select></label><label>翻訳先<select id="bTo"></select></label>'+
   '<div class="bExtras"><label><input id="bBullets" type="checkbox">箇条書きも作成</label><label><input id="bLesson" type="checkbox">先生の解説を追加（日本語）</label></div><button class="secondary" id="bBudget" hidden>@wallet@ API予算を確認・設定</button><input type="password" id="bToken" hidden autocomplete="off" placeholder="OpenAI API キー · 保存しません"></div>'+
   '<p id="bGuide"></p><div id="bSection" hidden><div class="bRow"><b id="bHeadline"></b><strong id="bCount"></strong><button id="bReset" class="secondary" title="保存済みのHTMLは残します">一覧を空にする</button><button id="bStart" class="primary"></button><button id="bStop" hidden>@square@ 途中で停止</button></div>'+
   '<div id="bMeter" role="progressbar" aria-label="完了した論文数" aria-valuemin="0"></div><div id="bList"></div></div>'+
   '<div id="bMessage" role="status"></div><div class="bBottom"><small id="bWhere"></small><div><button id="bFolderOpen" class="secondary" hidden>@folder-open@ 保存先を開く</button><button id="bMail" class="secondary" hidden>@mail@ まとめて自分にメール</button></div></div>'+
   '<small class="bTip">@info@ 処理中はこのタブを開いたままにしてください。停止しても、同じブラウザで続きから再開できます。</small></div>')
   $('content').insertAdjacentHTML('afterbegin','<button class="nav" id="studyBack" onclick="home222()">@arrow-left@ 本棚・メール付きバッチに戻る</button>')
   $('readTab').onclick=()=>{if(!busy()){view='manual';imp.library()}}
   $('batchTab').onclick=()=>{if(!imp.busy()&&!imp.artBusy()&&!pending)switchView('batch');else $('impStatus').textContent='読書画面の処理を停止してから開いてください。'}
   $('bChoose').onclick=()=>$('bPDFs').click()
   $('bFolder').onclick=()=>$('bDir').click()
   for(const id of ['bPDFs','bDir'])$(id).onchange=e=>{const files=[...e.target.files];e.target.value='';if(files.length)addFiles(files)}
   content.ondragover=e=>{if($('bDrop')){e.preventDefault();if(!busy())$('bDrop').classList.add('hover')}}
   content.ondragleave=e=>{if(!content.contains(e.relatedTarget))$('bDrop')?.classList.remove('hover')}
   content.ondrop=e=>{if($('bDrop')&&!imp.busy()&&!pending&&!imp.artBusy())dropped(e);else e.preventDefault()}
   for(const [id,name] of Object.entries(imp.languages)){
     $('bFrom').add(new Option(name,id))
     if(id!=='auto')$('bTo').add(new Option(name,id))
   }
   $('bFrom').onchange=$('bTo').onchange=$('bBullets').onchange=$('bLesson').onchange=$('bModel').onchange=$('bArt').onchange=()=>{
     if(busy())return
     state.from=$('bFrom').value;state.to=$('bTo').value
     state.bullets=$('bBullets').checked;state.lesson=$('bLesson').checked
     state.model=$('bModel').value;state.art=$('bArt').value;guide()
   }
   $('bBudget').onclick=act(async()=>{await credits.setup(true);guide()})
   $('bStart').onclick=act(()=>start())
   $('bStop').onclick=stop
   $('bReset').onclick=act(()=>remove())
   $('bMail').onclick=act(()=>mail(state.jobs))
   $('bFolderOpen').onclick=act(()=>batchRun.shelf({op:'folder',id:state.id}))
   $('bList').onclick=e=>{
     const b=e.target.closest('button[data-op]');if(!b)return
     const j=state.jobs.find(j=>'bItem'+j.n===b.closest('.bJob').id)
     act(()=>({read:()=>read(j),mail:()=>mail([j]),retry:()=>start(j.n),remove:()=>remove(j.n)})[b.dataset.op]())()
   }
   options();modelsReady.then(options)
   switchView(home&&(state.jobs.some(j=>j.state!=='done'||j.retry)||location.hash==='#batch')&&view!=='manual'?'batch':'read');paint()
   navigator.locks.query().then(l=>{
     if(!busy()&&l.held.some(x=>x.name===lock)){
       other=true;paint();message('別のタブで処理中です。');watch()
     }
   })
 }
 let checking=false
 function watch(){
   if(checking)return
   checking=true
   navigator.locks.request(lock,()=>{
     checking=false
     if(!other||ctrl)return
     state=get(key,null)||fresh();normalize();other=false;options();paint();message()
   })
 }
 addEventListener('storage',e=>{
   if(e.key!==key||ctrl)return
   state=get(key,null)||fresh();other=!!state.started
   if(!other){normalize();options()}else watch()
   paint()
 })
 addEventListener('pagehide',()=>ctrl?.abort())
 return {attach,addFiles,options,busy,async enqueue(files){
  if(busy()||imp.busy()||imp.artBusy()||pending)throw Error('実行中の処理を終了してください。')
  if(!modal.open||!$('bArea'))await imp.library()
  await addFiles(files)
  return state.jobs.map(j=>j.sha)
 }}
})()

const modelSetup=(()=>{
 const memory=n=>+(n/1024).toFixed(2)+' GB'
 const size=n=>n>=1e9?(n/1e9).toFixed(2)+' GB':Math.ceil(n/1e6)+' MB'
 const safe=s=>esc(String(s))
 let task=null,last='',data=null,view={},special=null,more=false,seq=0
 let changing=null,folderMessage='',picked='',savingLimit=false
 const busy=()=>!!(task||changing||savingLimit)
 async function load(){
   const serial=++seq
   const result=await fetch('/models',{cache:'no-store'})
   if(!result.ok)throw Error('モデル情報を取得できません。')
   const state=await result.json()
   if(serial!==seq)return
   applyState(state)
 }
 function applyState(state){
   data=state
   // This endpoint is local and independent of cloud login checks.
   const previous=installedModels.join()
   installedModels=state.engineReady?state.models.filter(m=>m.installed).map(m=>m.id):[]
   if(questionOverride&&isLocalModel(questionOverride.id)&&!installedModels.includes(questionOverride.id))questionOverride=null
   if(isLocalModel()&&!installedModels.includes(chosenModel)){
     const saved=get('folio.localModel','')
     chosenModel=installedModels.includes(saved)?saved:''
   }
   if(!state.engineReady||!chosenModel||task){
     if($('modelSetup'))$('modelSetup').open=true
   }
   modelIndicator()
   if(previous!==installedModels.join()&&$('modelPick')){
     $('modelPick').dispatchEvent(new Event('capabilities'))
     $('modelPick').onchange()
   }
   batchHome.options()
 }
 function note(text){
   last=text
   if($('setupNote')){$('setupNote').textContent=text;$('setupNote').hidden=!text}
 }
 function progress(){
   const label=$('filePct'),bar=$('fileProgress')
   if(!task||!bar||!label)return
   const {phase,bytes,total}=task.status
   const names={verify:'ファイルを確認中',engine:'エンジンを取得中',extract:'展開・動作確認中',model:'モデルを取得中',activate:'モデルを起動中'}
   const pct=total?Math.min(99,Math.floor(bytes*100/total)):null
   if(pct===null)bar.removeAttribute('value')
   else bar.value=pct
   label.textContent=(names[phase]||'準備中')+(pct===null?'':' '+pct+'%')
 }
 function fileLink(m){
   return m?.installed&&m.file?'<button type="button" class="modelFile" data-reveal="'+m.id+'" title="ファイルをフォルダ内で表示">'+safe(m.file)+' @arrow-up-right@</button>':''
 }
 function folderNote(msg){
   folderMessage=msg
   if($('folderNote'))$('folderNote').textContent=msg
 }
 function selectPath(){
   const range=document.createRange()
   range.selectNodeContents($('modelPath'))
   const selection=getSelection()
   selection.removeAllRanges()
   selection.addRange(range)
 }
 async function folderAction(request){
   const change=['choose','default','release'].includes(request.op)
   if(change&&(busy()||imp.busy()||pending||batchHome.busy()))return folderNote('処理が終わってから変更してください。')
   const ctrl=new AbortController()
   if(change){
     changing=ctrl
     folderNote(request.op==='choose'?'フォルダを選択中…':'変更中…')
     draw()
   }
   try{
     const res=await fetch('/models/folder',{method:'POST',signal:ctrl.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(request)})
     const result=await res.json()
     if(!res.ok)throw Error(result.error)
     if(result.changed||result.released){
       ++capabilitiesRequest
       if(result.changed){special=null;picked=''}
       note('')
       folderNote('モデルを確認中…')
       await load()
     }
     folderNote(result.changed?'保存先を変更しました。以前のファイルは元の場所に残ります。':result.released?'メモリから解放しました。':'')
   }catch(e){folderNote(ctrl.signal.aborted?'':e.message)}
   finally{
     if(changing===ctrl){changing=null;draw()}
   }
 }
 function drawFolder(){
   const box=$('modelFolder'),pick=$('modelPick'),f=data?.folder
   if(!box)return
   box.hidden=!f||!!pick&&!isLocalModel(pick.value)
   if(box.hidden)return
   const lock=busy()?' disabled':''
   const active=data.models.find(m=>m.id===data.active?.model)
   const path=(f.path||'保存先を選択してください').split(/(?<=[\\/])/).map(safe).join('<wbr>')
   box.innerHTML='<div class="setupTitle">@folder@ モデルの保存先</div>'+
     '<code id="modelPath" tabindex="0" role="textbox" aria-readonly="true" aria-label="モデルの保存先" dir="ltr">'+path+'</code>'+
     '<div class="folderActions">'+
     '<button type="button" id="copyFolder"'+(!f.path?' disabled':'')+'>@copy@ コピー</button>'+
     '<button type="button" data-folder="open"'+(!f.available?' disabled':'')+'>@folder-open@ 開く</button>'+
     '<button type="button" data-folder="choose"'+lock+'>変更…</button></div>'+
     (f.isDefault?'':'<button type="button" data-folder="default"'+lock+'>@rotate-ccw@ 標準に戻す</button>')+
     (!f.available?'<div class="setupReason">保存先が見つかりません。ドライブを接続するか、保存先を変更してください。</div>':'')+
     (pick?fileLink(data.models.find(m=>m.id===pick.value)):'')+
     (active?'<button type="button" data-folder="release"'+lock+'>'+safe(active.name)+' をメモリから解放</button>':'')+
     '<div id="folderNote" role="status">'+safe(folderMessage)+'</div>'
   $('modelPath').onclick=$('modelPath').onfocus=selectPath
   $('copyFolder').onclick=async()=>{
     try{await navigator.clipboard.writeText(f.path);folderNote('保存先をコピーしました。')}
     catch{$('modelPath').focus();selectPath();folderNote('選択したパスをコピーしてください。')}
   }
   box.querySelectorAll('[data-folder]').forEach(b=>b.onclick=()=>folderAction({op:b.dataset.folder}))
   for(const b of ($('setupBody')||box).querySelectorAll('[data-reveal]'))b.onclick=()=>folderAction({reveal:b.dataset.reveal})
 }
 function appliedId(){
   return view.askOnly?questionChoice():chosenModel
 }
 function selectable(m){
   return m.installed||m.canDownload
 }
 function row(m,lock){
   const active=data.active?.model===m.id
   const tag=m.installed?'<span class="setupTag">@check@ '+(active?'起動中':'保存済み')+'</span>':''
   return '<div class="setupModel">'+
    '<input type="radio" name="setupChoice" id="choice-'+m.id+'" value="'+m.id+'" aria-describedby="desc-'+m.id+' meta-'+m.id+'"'+(picked===m.id?' checked':'')+lock+'>'+
    '<label for="choice-'+m.id+'"><strong>'+safe(m.name)+'</strong>'+tag+'</label>'+
    '<span class="modelDesc" id="desc-'+m.id+'">'+safe(m.description)+'</span>'+
    '<div class="modelMeta" id="meta-'+m.id+'"><span>@hard-drive@ '+size(m.size)+'</span><span>@cpu@ GPU '+memory(m.min)+' 以上</span></div>'+
    fileLink(m)+'</div>'
 }
 function gpuPanel(lock){
   const {device,total,limit}=data
   const steps=[...new Set([total,limit,2048,3072,4096,5120,6144,7168,8192,10240,12288,16384,24576,32768,49152].filter(n=>n&&n<=total))].sort((a,b)=>b-a)
   return '<div class="setupTitle">@cpu@ GPUメモリ</div>'+
    '<div class="setupDevice"><span>'+safe(device||'GPUを確認できません')+'</span><span>'+(total?memory(total):'')+'</span></div>'+
    (total?'<div class="setupCap"><label for="gpuLimit">使用上限</label><span><select id="gpuLimit"'+lock+'>'+
     (limit?'':'<option value="0" disabled selected>上限を選択</option>')+
     steps.map(n=>'<option value="'+n+'"'+(n===limit?' selected':'')+'>'+memory(n)+'</option>').join('')+
     '</select>@chevron-down@</span></div>'+
     '<div id="setupMeter" aria-hidden="true"><i></i></div><div class="setupMetric"><span id="setupNeed"></span><b id="setupMemory"></b></div>':
     '<div class="setupReason">新規ダウンロードは無効です。保存済みのモデルは利用できます。</div>')
 }
 // A radio choice is just a candidate. Only a successful prepare commits it.
 function updateChoice(){
   const m=data.models.find(item=>item.id===picked)
   const {engineReady,runtime,total,limit}=data
   const live=m&&appliedId()===m.id&&data.active?.model===m.id&&!view.fromPicker
   if($('setupMeter')){
     const need=m?.min||0
     const over=need>limit
     const meter=$('setupMeter')
     meter.style.setProperty('--cap',(limit/total*100)+'%')
     meter.style.setProperty('--need',(Math.min(need,limit)/total*100)+'%')
     meter.classList.toggle('over',over)
     $('setupNeed').textContent=over?'目安が上限を超えています':'選択モデルの目安'
     $('setupMemory').textContent=m?memory(need)+' / '+memory(limit):'—'
   }
   $('setupPicked').textContent=m?.name||'未選択'
   $('setupState').textContent=task?'準備中':live?'使用中':'選択中'
   const button=$('setupUse')
   if(!button)return
   button.disabled=busy()||!m||!selectable(m)||(!engineReady&&!runtime)||live
   button.dataset.install=m?.id||''
   button.innerHTML=!m?'モデルを選択':live?'@check@ 使用中':!m.installed?'@download@ ダウンロードして使う':
     !engineReady?'@download@ 導入して使う':'このモデルを使う @arrow-right@'
 }
 function draw(){
   const box=$('setupBody')
   if(!box||!data)return drawFolder()
   const {models,engineReady,runtime}=data
   const selected=models.find(m=>m.id===appliedId()&&m.installed&&engineReady)
   $('setupSelected').textContent=task?'準備中…':selected?.name||'未選択'
   $('setupEngine').innerHTML=engineReady?'@circle-check@ 実行エンジン準備完了':runtime?'@download@ 初回に実行エンジンも導入（'+size(runtime.size)+'）':'この端末では llama-server が必要です。'
   const lock=busy()?' disabled':''
   if($('backToModels'))$('backToModels').disabled=busy()
   const preferred=models.find(m=>m.id===appliedId())||models.find(m=>m.installed)
   const showSpecial=task?translationOnly(task.id):view.generalOnly?false:(special??preferred?.translationOnly??true)
   const list=models.filter(m=>m.translationOnly===showSpecial)
   const shown=list.filter(selectable).sort((a,b)=>Number(b.installed)-Number(a.installed))
   const unavailable=list.filter(m=>!selectable(m))
   const onlyLimit=unavailable.every(m=>m.reason==='GPUメモリの上限を超えます')
   if(task)picked=task.id
   else if(!shown.some(m=>m.id===picked))picked=shown.find(m=>m.id===selected?.id)?.id||shown[0]?.id||''
   const tabs=view.generalOnly&&!task?'<div class="setupKind">@messages-square@ 質問・箇条書きに対応するモデル</div>':
     '<div class="setupTabs" role="group" aria-label="モデルの用途">'+
     ['@languages@ 翻訳専用','@messages-square@ 翻訳・質問・箇条書き'].map((label,i)=>'<button type="button" data-family="'+i+'" aria-pressed="'+(showSpecial===(i===0))+'"'+lock+'>'+label+'</button>').join('')+'</div>'
   const other=unavailable.map(m=>'<div class="setupBlocked"><b>'+safe(m.name)+'</b><span>'+
     (onlyLimit?'GPU '+memory(m.min)+' 以上':safe(m.reason||'保存先を確認してください'))+'</span></div>').join('')
   box.innerHTML='<div class="setupSelection">'+tabs+
     '<div class="setupList" role="radiogroup" aria-label="使用するモデル">'+shown.map(m=>row(m,lock)).join('')+'</div>'+
     (unavailable.length?'<details id="setupMore"'+(more||!shown.length?' open':'')+'><summary>@lock-keyhole@ '+(onlyLimit?'上限を超えるモデル':'取得できないモデル')+'（'+unavailable.length+'）@chevron-down@</summary>'+other+'</details>':'')+
     '</div><div class="setupFoot">'+
     '<div class="setupSummary"><span id="setupState"></span><strong id="setupPicked"></strong></div>'+
     (task?'<div class="setupProgress" role="status"><progress id="fileProgress" aria-label="モデルの準備" max="100"></progress><span id="filePct"></span></div><button type="button" id="setupStop">@square@ 停止</button>':
       '<button type="button" id="setupUse"></button>')+
     '<span id="setupNote" role="status"></span></div>'+
     '<div class="setupSide"><div class="setupHardware">'+gpuPanel(lock)+'</div><div class="setupStorage">'+
     '<div id="modelFolder"></div><button type="button" id="setupRefresh"'+lock+'>@refresh-cw@ 再確認</button></div></div>'
   updateChoice();note(last);progress();drawFolder()
   if($('setupMore'))$('setupMore').ontoggle=e=>{if(e.target.isConnected)more=e.target.open}
   $('setupRefresh').onclick=refresh
   if($('setupStop'))$('setupStop').onclick=()=>task?.ctrl.abort()
   if($('setupUse'))$('setupUse').onclick=()=>install(picked)
   if($('gpuLimit'))$('gpuLimit').onchange=async e=>{
     const mib=Number(e.target.value)
     const serial=++seq
     savingLimit=true
     draw()
     try{
       const res=await fetch('/models/limit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mib})})
       const next=await res.json()
       if(!res.ok)throw Error(next.error)
       if(serial===seq){note('');applyState(next)}
     }catch(e){note(e.message)}
     finally{
       savingLimit=false
       if(serial!==seq)await refresh()
       else draw()
       if(box.isConnected)$('gpuLimit')?.focus({preventScroll:true})
     }
   }
   box.querySelectorAll('[data-family]').forEach(b=>b.onclick=()=>{
     if(b.getAttribute('aria-pressed')==='true')return
     special=b.dataset.family==='0';more=false;note('');draw()
     box.querySelector('[data-family="'+b.dataset.family+'"]')?.focus({preventScroll:true})
   })
   box.querySelectorAll('.setupModel').forEach(option=>{
     const radio=option.querySelector('input')
     radio.onchange=()=>{picked=radio.value;note('');updateChoice()}
     option.onclick=e=>{
       if(radio.disabled||e.target.closest('button,label,input'))return
       radio.focus({preventScroll:true})
       radio.click()
     }
   })
 }
 async function refresh(){
   try{note('');await load()}
   catch{
     if($('setupBody')){
       $('setupBody').innerHTML='<button id="setupRefresh">モデル情報を再取得</button>'
       $('setupRefresh').onclick=refresh
     }
   }
 }
 async function prepare(id,installModel,installEngine,signal,update=()=>{}){
   const res=await fetch('/models/prepare',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({id,installModel,installEngine})})
   const reader=res.body.pipeThrough(new TextDecoderStream()).getReader()
   let buffer='',result
   for(;;){
     const {value,done}=await reader.read()
     buffer+=value||''
     const list=buffer.split('\n')
     buffer=done?'':list.pop()
     for(const raw of list){
       if(!raw.trim())continue
       const state=JSON.parse(raw)
       if(state.error)throw Error(state.error)
       if(state.done)result=state
       else update(state)
     }
     if(done)break
   }
   if(!res.ok||result?.model!==id)throw Error('モデルを起動できません。再確認してください。')
   return result
 }
 async function install(id){
   const m=data.models.find(v=>v.id===id)
   if(busy()||!m||!selectable(m)||(view.generalOnly&&m.translationOnly))return
   if(imp.busy()||pending||batchHome.busy())return note('処理を停止してから切り替えてください。')
   const files=[]
   if(!data.engineReady){
     if(!data.runtime)return note('この端末では実行エンジンの自動導入に対応していません。')
     files.push('実行エンジン llama.cpp（GitHub · '+size(data.runtime.size)+'）')
   }
   if(!m.installed)files.push(m.name+'（Hugging Face · '+size(m.size)+'）')
   if(!m.installed&&data.folder?.path)files.push('保存先　'+data.folder.path)
   if(files.length&&!confirm(files.join('\n')+'\n\nこの端末にダウンロードして、'+m.name+' を起動しますか？'))return
   const origin=view
   const current=task={id,ctrl:new AbortController(),status:{phase:'verify'}}
   note('');draw()
   try{
     const signal=current.ctrl.signal
     const result=await prepare(id,!m.installed,!data.engineReady,signal,s=>{current.status=s;progress()})
     signal.throwIfAborted()
     ++capabilitiesRequest
     if(!installedModels.includes(id))installedModels.push(id)
     if(origin.askOnly){
       questionOverride={id,title:m.name,params:{provider:'local',model:id}}
     }else{
       chosenModel=id
       store('folio.localModel',id)
     }
     data.engineReady=true
     data.active=result
     m.installed=true
     m.canDownload=false
     task=null
     note(m.name+' を起動しました（'+result.device+'）')
     modelIndicator()
     if(origin.fromPicker&&view===origin&&$('setupBody')){
       modal.close()
       if(typeof origin.afterApply==='function')origin.afterApply()
     }
   }catch(e){note(current.ctrl.signal.aborted?'準備を停止しました。':e.message)}
   finally{
     if(task===current)task=null
     try{await load()}catch{}
     draw()
     batchHome.options()
   }
 }
 function attach(options={}){
   if(location.protocol==='file:'||!$('impStatus'))return
   view=options
   if(!changing)folderMessage=''
   more=false
   picked=task?.id||''
   special=task?translationOnly(task.id):null
   $('impStatus').insertAdjacentHTML('beforebegin','<details id="modelSetup"><summary><span class="setupHeading">ローカルモデル<span class="setupSuffix">の設定</span></span><span id="setupEngine"></span><span id="setupSelected"></span>@chevron-down@</summary><div id="setupBody">この端末を確認中…</div></details>')
   $('modelSetup').open=!!options.fromPicker||!!task||!get('folio.localModel','')
   if(data)draw()
   refresh()
 }
 function open(options={}){
   voice.abort()
   document.body.classList.remove('open')
   if(task||document.body.classList.contains('welcome')){
     lib()
     if($('modelSetup')){$('modelSetup').open=true;$('modelSetup').scrollIntoView({block:'nearest'})}
     return
   }
   popup(options.askOnly?'質問用モデル':'AIモデル','<div id="impStatus"></div><button id="backToModels" class="secondary">@arrow-left@ モデル選択に戻る</button>')
   attach({...options,fromPicker:true})
   $('backToModels').onclick=()=>{if(!task)modelSettings(options.afterApply,options.askOnly)}
 }
 const nav=$('toggleLeft')
 nav.insertAdjacentHTML('afterend','<button type="button" id="openAnother" title="別のPDFを開く" aria-label="別のPDFを開く">@file-plus-2@<span>PDFを開く</span></button>')
 $('openAnother').onclick=()=>{voice.abort();document.body.classList.remove('open');lib()}
 addEventListener('pagehide',()=>{task?.ctrl.abort();changing?.abort()})
 return {attach,draw,drawFolder,refresh,open,prepare,busy}
})()

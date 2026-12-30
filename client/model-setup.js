const modelSetup=(()=>{
 const memory=n=>+(n/1024).toFixed(2)+' GB'
 let task=null,last='',data=null
 const safe=s=>esc(String(s))
 async function load(){
   const result=await fetch('/models',{cache:'no-store'})
   if(!result.ok)throw Error('モデル情報を取得できません。')
   data=await result.json()
   return data
 }
 function note(text){
   last=text
   if($('setupNote')){$('setupNote').textContent=text;$('setupNote').hidden=!text}
 }
 function draw(){
   const box=$('setupBody')
   if(!box||!data)return
   const {device,total,limit,models,engineReady}=data
   const selected=models.find(m=>m.id===chosenModel&&m.installed&&engineReady)
   $('setupSelected').textContent=selected?.name||'未選択'
   const steps=[...new Set([total,limit,2048,3072,4096,5120,6144,7168,8192,10240,12288,16384,24576,32768,49152].filter(n=>n&&n<=total))].sort((a,b)=>b-a)
   const lock=task?' disabled':''
   box.innerHTML='<div class="setupDevice"><div>@cpu@ <span>'+safe(device||'GPUを確認できません')+'</span><b>'+(total?memory(total):'')+'</b></div>'+
    (total?'<label>GPU上限 <select id="gpuLimit"'+lock+'>'+steps.map(n=>'<option value="'+n+'"'+(n===limit?' selected':'')+'>'+memory(n)+'</option>').join('')+'</select></label>':'')+'</div>'+
    '<div class="setupList">'+models.map(m=>{
      const active=task?.id===m.id,can=engineReady&&m.installed
      const info=m.installed?'保存済み':(m.size/1e9).toFixed(2)+' GB ・ GPU '+memory(m.min)+'以上'
      return '<div class="setupModel'+(can&&chosenModel===m.id?' current':'')+'"><div><b>'+safe(m.name)+'</b><small>'+info+'</small>'+
       (m.reason?'<small class="setupReason">'+safe(m.reason)+'</small>':'')+'</div>'+
       (active?'<button id="setupStop">@square@ 停止</button>':m.installed?'<button type="button" data-use="'+m.id+'"'+(can&&chosenModel!==m.id?lock:' disabled')+'>'+(can&&chosenModel===m.id?'@check@ 選択中':'使う')+'</button>':
       '<button type="button" data-install="'+m.id+'"'+(m.canDownload?lock:' disabled')+'>@download@ ダウンロード</button>')+
       (active?'<div class="setupProgress"><progress id="fileProgress" max="100" value="'+task.pct+'"></progress><span id="filePct">'+task.pct+'%</span></div>':'')+'</div>'
    }).join('')+'</div>'+
    (engineReady?'':'<div class="setupReason">利用には llama-server が必要です。準備後に再確認してください。</div>')+
    '<div class="setupFoot"><span id="setupNote" role="status"></span><button id="setupRefresh"'+lock+'>@refresh-cw@ 再確認</button></div>'
   note(last)
   $('setupRefresh').onclick=async()=>{await refresh();await initModels();draw()}
   if($('setupStop'))$('setupStop').onclick=()=>task?.ctrl.abort()
   if($('gpuLimit'))$('gpuLimit').onchange=async e=>{
     box.inert=true
     try{
       const res=await fetch('/models/limit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mib:+e.target.value})})
       const next=await res.json()
       if(!res.ok)throw Error(next.error)
       data=next;note('')
     }catch(e){note(e.message)}
     finally{box.inert=false;draw()}
   }
   box.querySelectorAll('[data-install]').forEach(b=>b.onclick=()=>install(b.dataset.install))
   box.querySelectorAll('[data-use]').forEach(b=>b.onclick=()=>{
     if(imp.busy()||pending||task)return note('処理を停止してから切り替えてください。')
     const id=b.dataset.use
     if(!data.engineReady||!data.models.some(m=>m.id===id&&m.installed))return
     if(!installedModels.includes(id))installedModels.push(id)
     chosenModel=id;store('folio.localModel',id)
     modelIndicator();if(typeof batchHome!=='undefined')batchHome.options()
     note('');draw()
   })
 }
 async function refresh(){
   try{note('');await load();draw()}
   catch{
     if($('setupBody')){
       $('setupBody').innerHTML='<button id="setupRefresh">モデル情報を再取得</button>'
       $('setupRefresh').onclick=refresh
     }
   }
 }
 async function install(id){
   const m=data.models.find(v=>v.id===id)
   if(task||!m?.canDownload)return
   if(!confirm(m.name+'（'+(m.size/1e9).toFixed(2)+' GB）を Hugging Face からこの端末に保存しますか？'))return
   const current=task={id,ctrl:new AbortController(),pct:0}
   note('');draw()
   try{
     const res=await fetch('/models/download',{method:'POST',signal:current.ctrl.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({id})})
     const reader=res.body.pipeThrough(new TextDecoderStream()).getReader()
     let buffer='',saved=false
     for(;;){
       const {value,done}=await reader.read()
       buffer+=value||''
       const list=buffer.split('\n')
       buffer=done?'':list.pop()
       for(const raw of list){
         if(!raw.trim())continue
         const state=JSON.parse(raw)
         if(state.error)throw Error(state.error)
         if(state.done){saved=true;continue}
         current.pct=Math.min(99,Math.floor(state.bytes*100/state.total))
         if($('fileProgress')){
           $('fileProgress').value=current.pct
           $('filePct').textContent=current.pct+'%'
         }
       }
       if(done)break
     }
     if(!saved)throw Error('接続が切れました。再度ダウンロードしてください。')
     note('保存完了。「使う」で選択できます。')
     await initModels()
   }catch(e){note(current.ctrl.signal.aborted?'ダウンロードを停止しました。':e.message)}
   finally{
     task=null
     try{await load()}catch{}
     draw()
     if(typeof batchHome!=='undefined')batchHome.options()
   }
 }
 function attach(){
   if(location.protocol==='file:'||!$('impStatus'))return
   $('impStatus').insertAdjacentHTML('beforebegin','<details id="modelSetup"><summary>@cpu@ ローカルモデルの設定 <span id="setupSelected"></span>@chevron-down@</summary><div id="setupBody">この端末を確認中…</div></details>')
   $('modelSetup').open=!!task||!get('folio.localModel','')
   if(data)draw()
   load().then(()=>{
     if(!$('modelSetup'))return
     const saved=get('folio.localModel','')
     if(!data.models.some(m=>m.id===saved&&m.installed))$('modelSetup').open=true
     if(data.engineReady&&data.models.some(m=>m.id===saved&&m.installed)&&!chosenModel){
       if(!installedModels.includes(saved))installedModels.push(saved)
       chosenModel=saved;modelIndicator()
     }
     draw()
   }).catch(()=>refresh())
 }
 function open(){
   voice.abort()
   document.body.classList.remove('open')
   lib()
   if($('modelSetup')){$('modelSetup').open=true;$('modelSetup').scrollIntoView({block:'nearest'})}
 }
 const nav=$('toggleLeft')
 nav.insertAdjacentHTML('afterend','<button type="button" id="openAnother" title="別のPDFを開く" aria-label="別のPDFを開く">@file-plus-2@<span>PDFを開く</span></button>')
 $('openAnother').onclick=()=>{voice.abort();document.body.classList.remove('open');lib()}
 addEventListener('pagehide',()=>task?.ctrl.abort())
 return {attach,draw,open}
})()

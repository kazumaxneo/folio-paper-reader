const jobs=(()=>{
 const list=new Map()
 let ticker
 const live=x=>['実行中','待機中','停止中'].includes(x.state)
 function clock(){
   for(const t of document.querySelectorAll('#jobs [data-since]')){
     const s=Math.floor((Date.now()-Number(t.dataset.since))/1000)
     t.textContent=Math.floor(s/60)+'分'+String(s%60).padStart(2,'0')+'秒'
   }
 }
 function draw(){
   const box=$('jobs')
   if(!box)return
   const all=[...list.values()],active=all.filter(x=>x.state==='実行中')
   const focus=box.contains(document.activeElement)?document.activeElement.id:''
   const scroll=box.scrollTop
   box.hidden=!all.length
   box.innerHTML='<div class="jobsTitle"><button data-collapse onclick="compact.flip(&quot;jobs&quot;)">@chevron-down@ 処理状況'+(active.length?'　'+active.length+' 件実行中':'')+'</button><button id="clearJobs" onclick="jobs.clear()" title="終了した項目を非表示">整理</button></div>'+all.map(x=>{
     const done=x.state==='完了',fail=x.state==='エラー',run=x.state==='実行中',waiting=x.state==='待機中'
     const percent=done?100:x.total?Math.min(99,Math.floor(100*x.done/x.total)):null
     const wait=active.find(a=>['translate','outline'].includes(a.key))
     const label=waiting&&wait?wait.title+'の完了待ち':x.state
     const resume=!live(x)&&!done&&x.resume&&!all.some(y=>y!==x&&y.resume===x.resume&&['エラー','一時停止'].includes(y.state)&&x.state==='停止')
     const stop=run||waiting||fail||x.state==='一時停止'
     const icon=run?'<i class="pulse" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></i>':fail?'@circle-alert@':done?'@circle-check@':waiting?'@clock-3@':'@pause@'
     const action=(method,content,css,title)=>'<button type="button" id="'+method+'-'+x.key+'" class="'+css+'" title="'+title+'" data-'+method+'="'+x.key+'" onclick="jobs.'+method+'(this.dataset.'+method+')">'+content+'</button>'
     const buttons=(run&&x.resume?action('pause','@pause@','pauseBtn','一時停止'):'')+
       (stop?action('stop','@square@ 停止','jobCancel',live(x)?'処理を停止':'保存した訳を残してこの処理を終了'):'')
     const pct=percent===null?'':'<b class="jobPercent'+(x.previous!=null&&x.previous!==percent?' bump':'')+'">'+percent+'<em>%</em></b>'
     if(x.previous!==percent){x.startPct=x.previous??0;x.changed=Date.now()}
     const previous=Date.now()-x.changed<150?x.startPct:percent
     x.previous=percent
     return '<div class="jobEntry '+(run?'inFlight':fail?'jobFailed':waiting?'jobWaiting':'settled')+'" data-job="'+x.key+'">'+
      '<div class="jobTop">'+icon+'<b>'+esc(x.title)+'</b><span>'+esc(label)+'</span></div>'+
      '<div class="jobFigures">'+pct+(x.total?'<small>'+x.done+' / '+x.total+' '+(['images','atlas'].includes(x.key)?'枚':'区分')+'</small>':'')+'</div>'+
      '<div class="jobSegments'+(percent==null&&run?' unknown':'')+'" role="progressbar" aria-label="'+esc(x.title)+'" aria-valuemin="0" aria-valuemax="100" '+(percent==null?'':'aria-valuenow="'+percent+'"')+' style="--now:'+(percent||0)+'%;--prev:'+previous+'%"><i></i></div>'+
      '<div class="jobTools"><small>'+esc(x.state==='停止'&&x.key==='translate'&&x.resume?'再開時　'+currentModelTitle():x.model)+'</small>'+(run?'<small title="応答を待っている時間" data-since="'+x.since+'"></small>':'')+buttons+'</div>'+
      (x.note?'<p class="jobNote" role="status">'+esc(x.note)+'</p>':'')+
      (resume?'<div class="jobResume">'+action('resume','@play@ 再開','retryBtn','未処理の続きから再開')+(x.allowOne?action('serial','1区分ずつ再開','retryOne','今回だけ並列数を1にして再開'):'')+'</div>':'')+'</div>'
   }).join('')
   compact.update('jobs')
   if(focus)$(focus)?.focus({preventScroll:true})
   box.scrollTop=scroll
   clearInterval(ticker);if(active.length){clock();ticker=setInterval(clock,1000)}
   $('toggleLeft')?.classList.toggle('working',active.length>0)
   $('toggleLeft')?.classList.toggle('failed',all.some(x=>x.state==='エラー'))
 }
 function add(key,title,model,total=0,done=0,state='実行中',resume=null,allowOne=false){
   const job={book:custom?.id,key,title,model,total,done,state,wasActive:state==='実行中',since:Date.now(),resume,allowOne}
   list.set(key,job);radarProgress.job(job);draw()
   return (n,phase='実行中',note='')=>{
     if(job.skipped||list.get(key)!==job)return
     if(phase==='実行中')job.since=Date.now()
     job.done=n??job.done
     job.state=phase!=='エラー'&&job.total&&job.done>=job.total?'完了':phase
     job.note=note
     radarProgress.job(job)
     if(phase==='停止'&&key!=='translate'&&!job.wasActive)job.resume=null
     if(phase==='実行中')job.wasActive=true
     draw()
     if(job.state==='エラー'&&$('jobs').classList.contains('collapsed'))compact.flip('jobs')
     if(job.state==='エラー')$('jobs').scrollTop=$('jobs').querySelector('[data-job="'+key+'"]').offsetTop-$('jobs').offsetTop-24
   }
 }
 function clear(docOnly=false){
   for(const [k,x] of list)if(!live(x)&&!(x.skipped&&imp.busy()&&!docOnly)&&(!docOnly||['translate','outline'].includes(k)))list.delete(k)
   draw()
 }
 function stop(key,pause=false){
   const job=list.get(key)
   if(!job)return
   if(!live(job)){
     if(job.state==='エラー'||job.state==='一時停止'){
       job.state='停止';job.note='';radarProgress.job(job);draw()
       if(['translate','outline'].includes(key)&&job.resume&&custom&&!imp.busy())imp.dismiss()
     }
     return
   }
   if(job.state==='待機中'&&key!=='translate'){
     job.state='停止';job.skipped=true;job.resume=null;radarProgress.job(job);draw();return
   }
   if(key==='atlas')atlas.stop(pause)
   else if(key==='images')imp.stopImages(pause)
   else if(key==='ask')pending?.abort()
   else if(key==='studio')artJob?.abort()
   else if(outline.busy())outline.stop(pause)
   else imp.pause(!pause)
 }
 function resume(key,serial=false){
   const job=list.get(key)
   if(!job||live(job))return
   if(['images','atlas'].includes(key)){
     if(imp.drawingBlocked())return alert('別の作図かクラウドでの翻訳が進行中です。')
   }else{
     if(imp.busy())return alert('翻訳または箇条書きが進行中です。')
     if(imp.artBusy()&&!isLocalModel()){
       modelSettings(()=>{if(isLocalModel()||!imp.artBusy())resume(key,serial)})
       if($('modelProblem'))$('modelProblem').textContent='作図と並行して再開するには、ローカルのモデルを選んでください。'
       return
     }
   }
   job.resume?.(serial)
 }
 return {waiting:key=>list.get(key)?.state==='待機中',draw,add,clear,stop,resume,pause:key=>stop(key,true),serial:key=>resume(key,true),skipped:key=>!!list.get(key)?.skipped}
})()
function stopFolioJobs(){imp.pause();imp.stopImages();outline.stop();pending?.abort();artJob?.abort()}
addEventListener('pagehide',stopFolioJobs)
addEventListener('pageshow',e=>{if(e.persisted)location.reload()})

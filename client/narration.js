const narration=(()=>{
 const engine=window.speechSynthesis, japanese=s=>/[ぁ-ヿ一-龥]/.test(s)
 const segmenter=new Intl.Segmenter('ja',{granularity:'sentence'})
 let dock,lines=[],at=0,voice=null,playing=false,paused=false
 const positionKey=()=> 'folio.audio.v1.'+idKey()
 const cost=s=>japanese(s)?s.length/5.4:s.trim().split(/\s+/).length/2.45
 function script(mode,passages=folioTransfer.passages()){
   const parts=passages.filter(p=>!p.isHeading&&!p.isReference&&!/謝辞|研究資金|申告事項|補足情報|著者の貢献|利益相反|免責事項|データの利用|その他の情報|巻末の図/.test(p.section))
   const implicit=!parts.some(p=>p.section.startsWith('結果'))&&parts.some(p=>p.section.startsWith('考察'))
   const topics=[[/要旨|抄録|序論|背景|abstract|introduction|background/i,'まず、研究の問いです。',95],
    [/方法|method/i,'どのように調べたかを確認しましょう。',75],
    [/結果|result|finding/i,'報告された結果です。比較対象と数値に注目してください。',215],
    [/考察|結論|議論|discussion|conclusion/i,'最後に、著者の解釈と研究の限界を見ていきます。',145]]
   const group=topics.map(()=>[]),all=[]
   for(const p of parts){
     if(mode==='findings'&&!/結果|考察|議論|results?|findings|discussion/i.test(p.section)&&!(implicit&&p.section.startsWith('本文 › ')))continue
     const source=(mode==='digest'&&(p.brief||p.outline))||p.translation||p.original
     const k=topics.findIndex(([re])=>re.test(p.section))
     for(const {segment} of segmenter.segment(source)){
       const text=segment.replace(/^[\s•・-]+/,'').replaceAll('*','').trim()
       if(!text)continue
       const entry={text,page:p.page,id:p.sourceID,section:p.section}
       group[k<0?2:k].push(entry)
       all.push(entry)
     }
   }
   if(mode!=='digest')return all
   const out=[],sum=a=>a.reduce((v,s)=>v+s,0),durations=group.map(a=>sum(a.map(s=>cost(s.text))))
   const budgets=durations.map((n,i)=>Math.min(topics[i][2],n)),need=sum(durations)-sum(budgets)
   const portion=need>0?Math.min(1,Math.max(0,535-sum(budgets))/need):0
   group.forEach((a,i)=>{
     if(!a.length)return
     const budget=budgets[i]+portion*(durations[i]-budgets[i])
     let used=0,elapsed=0
     out.push({...a[0],text:i===2&&a.length===all.length?'本文の要点を順にたどります。':topics[i][1]})
     for(const line of a){
       const duration=cost(line.text)
       if(used<=elapsed*budget/durations[i]+.01&&used+duration<=budget+.01){out.push(line);used+=duration}
       elapsed+=duration
     }
   })
   return out
 }
 function stop(){
   const previous=voice
   voice=null;playing=paused=false
   if(previous){engine.cancel();if(engine.paused)engine.resume()}
   if(dock)paint()
 }
 function close(){
   stop()
   dock?.remove();dock=null
   document.querySelectorAll('.listeningNow').forEach(u=>u.classList.remove('listeningNow'))
 }
 function paint(){
   if(!dock)return
   const item=lines[at],rate=+$('listenRate').value
   $('readAloud').textContent=playing?'一時停止':paused?'再開':'再生'
   $('listenText').textContent=item?.text||'この範囲の本文が見つかりません。'
   $('listenPage').textContent=item?item.section+'　p. '+item.page:''
   $('listenTime').textContent=item?(at+1)+' / '+lines.length+'　約 '+Math.ceil(lines.reduce((s,x)=>s+cost(x.text),0)/rate/60)+' 分':''
   $('listenSeek').max=Math.max(1,lines.length-1)
   $('listenSeek').value=at
   for(const b of dock.querySelectorAll('[data-requires-text]'))b.disabled=!item
   document.querySelectorAll('.listeningNow').forEach(u=>u.classList.remove('listeningNow'))
   if(!item)return
   const u=$('u'+item.id)
   u?.classList.add('listeningNow')
   if(playing&&$('listenFollow').checked&&u&&(u.getBoundingClientRect().top<90||u.getBoundingClientRect().top>innerHeight-235))jump(item.id)
   store(positionKey(),{mode:$('listenRange').value,rate,at})
 }
 function play(){
   if(!lines[at])return
   const item=lines[at],lang=japanese(item.text)?'ja':'en'
   const local=engine?.getVoices().find(v=>v.localService&&v.lang.toLowerCase().startsWith(lang))
   if(!local){$('listenError').textContent='端末の'+(lang==='ja'?'日本語':'英語')+'音声が見つかりません。OSの音声設定で追加してください。';return}
   $('listenError').textContent=''
   const u=new SpeechSynthesisUtterance(item.text)
   voice=u;u.voice=local;u.lang=local.lang;u.rate=+$('listenRate').value
   u.onend=()=>{
     if(voice!==u)return
     voice=null;playing=false
     if(at+1<lines.length){at++;play()}
     else{at=0;paint();$('listenError').textContent='再生が終わりました。'}
   }
   u.onerror=()=>{if(voice===u){stop();$('listenError').textContent='音声を開始できません。端末の音声設定をご確認ください。'}}
   u.onboundary=e=>{
     if(voice!==u||!e.charLength)return
     const a=e.charIndex,b=a+e.charLength
     $('listenText').innerHTML=esc(item.text.slice(0,a))+'<mark>'+esc(item.text.slice(a,b))+'</mark>'+esc(item.text.slice(b))
   }
   playing=true;paused=false;paint()
   engine.speak(u)
 }
 function move(n){
   const running=playing
   stop()
   at=Math.max(0,Math.min(n,lines.length-1))
   paint()
   if(running)play()
 }
 function open(){
   if(dock){dock.querySelector('select').focus();return}
   if(document.body.classList.contains('open'))side()
   const pref=get(positionKey(),{})
   dock=document.createElement('section')
   dock.id='audioDock'
   dock.setAttribute('aria-label','論文を聞く')
   dock.innerHTML='<div class="studyRow"><strong>@headphones@ 論文を聞く</strong><select aria-label="範囲" id="listenRange"><option value="all">全文</option><option value="findings">結果・考察</option><option value="digest">約10分の解説</option></select>'+
    '<select aria-label="再生速度" id="listenRate">'+[0.75,1,1.15,1.25,1.5,1.75,2].map(n=>'<option value="'+n+'" '+(n===(pref.rate||1)?'selected':'')+'>'+n+'×</option>').join('')+'</select><button id="listenClose" aria-label="閉じる">@x@</button></div>'+
    '<div id="listenText"></div><div class="studyRow"><button id="listenPage"></button><label><input id="listenFollow" type="checkbox" checked>本文を追う</label><small id="listenTime"></small></div>'+
    '<div class="studyRow"><button data-requires-text aria-label="前の文" id="listenBack">@skip-back@</button><button data-requires-text class="studyCTA" id="readAloud">再生</button><button data-requires-text aria-label="次の文" id="listenNext">@skip-forward@</button><input type="range" id="listenSeek" aria-label="再生位置" min="0" data-requires-text></div><small role="status" id="listenError"></small>'
   document.body.append(dock)
   const select=$('listenRange')
   select.value=pref.mode||'all'
   const change=i=>{
     stop();lines=script(select.value);at=Math.max(0,Math.min(lines.length-1,i));paint()
     $('listenError').textContent=select.value==='digest'?'保存済みの要点・本文から構成。短い論文は短めです。':'端末内で再生します。未訳の箇所は原文で読みます。'
   }
   change(pref.at||0)
   select.onchange=()=>change(0)
   $('listenClose').onclick=close
   $('listenPage').onclick=()=>{if(lines[at])jump(lines[at].id)}
   $('listenBack').onclick=()=>move(at-1)
   $('listenNext').onclick=()=>move(at+1)
   $('listenSeek').onchange=e=>move(+e.target.value)
   $('listenRate').onchange=()=>move(at)
   $('readAloud').onclick=()=>{
     if(playing){engine.pause();playing=false;paused=true;paint()}
     else if(paused){engine.resume();playing=true;paused=false;paint()}
     else play()
   }
   engine?.getVoices()
 }
 return {open,close,script}
})()

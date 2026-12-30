// Teacher and batch reading guides use the same page-grounded excerpts.
const teacher=(()=>{
 const topics=[
  ['intro','@lightbulb@','やさしく解説','この箇所の意味を、用語をほどきながら教えてください。'],
  ['map','@network@','関係を図解','主要な要素の関係を、短い語句と矢印の図にして説明してください。'],
  ['review','@scale@','根拠と限界','主張を批判的に読み、根拠、限界、別の解釈を教えてください。'],
  ['terms','@book-a@','用語を整理','重要な用語を3つ選び、原語・日本語・この研究での意味を教えてください。'],
  ['quiz','@circle-help@','理解度チェック','理解を確かめる問題を1問出してください。私が答えるまで正解は伏せてください。'],
  ['overview','@scan-text@','論文の要点','この論文は何を問い、何が分かり、何がまだ分かっていませんか。']
 ]
 const panel=document.createElement('div')
 panel.id='teacher'
 panel.innerHTML='<div class="tTabs"><button id="tOn">@graduation-cap@ 先生モード</button><button id="tOff">@messages-square@ 質問</button></div>'+
 '<div class="tSettings"><div class="tSelect"><select id="tScope" aria-label="解説する範囲"><option value="paper">論文全体</option><option value="passage">表示中の段落</option><option value="pick" disabled>選択した文章</option></select><select id="tLevel" aria-label="解説の詳しさ"><option value="basic">初学者向け</option><option value="standard">大学生向け</option><option value="advanced">研究者向け</option></select></div>'+
 '<details open id="tDetails"><summary>先生に聞いてみる</summary><div class="tIdeas">'+topics.map(([k,i,t])=>'<button data-topic="'+k+'">'+i+t+'</button>').join('')+'</div></details></div>'
 $('quote').before(panel)
 const scope=$('tScope'),level=$('tLevel'),menu=$('tDetails')
 let enabled=get('folio.teacher',true)!==false,task='explain',selection=false
 level.value=['basic','standard','advanced'].includes(get('folio.teacherLevel'))?get('folio.teacherLevel'):'basic'
 function update(){
   panel.classList.toggle('isOn',enabled)
   $('tOn').setAttribute('aria-pressed',enabled)
   $('tOff').setAttribute('aria-pressed',!enabled)
   desk.classList.toggle('tutor',enabled)
   $('quote').hidden=enabled&&!picked
   input.placeholder=enabled?(task==='quiz'&&historyText?'問題の答えを入力…':'先生に質問する…'):'さらに掘り下げる…'
   scope.options[2].disabled=!selection
   if(enabled&&selection)scope.value='pick'
   panel.querySelectorAll('button,select').forEach(b=>b.disabled=!!pending)
 }
 function select(on){
   if(pending)return
   enabled=on;store('folio.teacher',on)
   if(!selection){picked='';original='';$('quote').textContent='文章を選択するか、表示中の段落について質問してください。'}
   historyText='';task='explain';menu.open=true;update()
 }
 $('tOn').onclick=()=>select(true);$('tOff').onclick=()=>select(false)
 level.onchange=()=>store('folio.teacherLevel',level.value)
 scope.onchange=()=>{
   if(pending)return
   if(scope.value!=='pick'){selection=false;picked='';original='';CSS.highlights?.clear()}
   historyText='';task='explain';update()
 }
 for(const b of panel.querySelectorAll('[data-topic]'))b.onclick=()=>{
   if(pending)return
   historyText=''
   task=b.dataset.topic
   if(task==='overview'){scope.value='paper';scope.onchange();task='overview'}
   const data=topics.find(x=>x[0]===task)
   const q=scope.value==='paper'&&task==='intro'?'この研究のねらいと発見を、身近なたとえで教えてください。':data[3]
   ask(q,null,'')
 }
 function reset(){
   selection=false;task='explain';scope.value='paper';menu.open=true;update()
 }
 function pick(){selection=true;scope.value='pick';task='explain';update()}
 function start(){
   if(!enabled)return
   if(!selection&&scope.value==='passage'&&!historyText){picked='';original=''}
   menu.open=false
 }
 function bind(){
   if(!enabled)return
   if(scope.value==='paper'){
     anchor=custom?0:3;ref=rows[anchor]?.p||1;original=''
     picked='論文全体　·　'+title().slice(0,210)
   }else if(!picked){
     let i=active
     if(!readable.text(rows[i]))i=rows.findIndex((r,j)=>j>=active&&readable.text(r))
     anchor=i<0?0:i;ref=rows[anchor].p
     original=readable.text(rows[anchor]).slice(0,1300)
     picked=(rows[anchor].j||original||'p. '+ref).slice(0,1500)
   }
   $('quote').textContent=picked;update()
 }
 const title=()=>custom?(typeset.documentTitle()||custom.title):paper[0].e
 const clean=s=>s.replace(/\S+@\S+\.\w+/g,'').replace(/\s+/g,' ').trim()
 function material(q,action,area,difficulty){
   const words=[...new Set((q+' '+(area==='paper'?'':picked)).toLowerCase().match(/[a-z][a-z0-9-]{3,}|[ァ-ヺー]{3,}|[一-龥]{2,}/g)||[])].slice(0,36)
   const group=[]
   for(const [i,r] of rows.entries()){
     if(!custom&&i<3)continue
     const t=clean(readable.text(r))
     if(t.length<30)continue
     const low=(t+' '+(r.j||'')).toLowerCase()
     const score=words.reduce((n,w)=>n+(low.includes(w)?Math.min(9,w.length):0),0)
     group.push({i,p:r.p,t,score})
   }
   const refs=[],used=new Set()
   function add(v){
     if(!v||used.has(v.i)||refs.length>=6)return
     used.add(v.i)
     const ix=v.t.search(/abstract\b|discussion\b|conclusions?\b|要旨|考察|結論/i)
     const start=ix>0?ix:0
     refs.push({p:v.p,block:v.t.slice(start,start+735)})
   }
   if(area!=='paper'){
     const at=group.findIndex(v=>v.i===anchor)
     if(at>=0){add(group[at]);add(group[at-1]);add(group[at+1])}
   }
   const ranked=[...group].sort((a,b)=>b.score-a.score)
   add(ranked.find(x=>x.score>0))
   add(group.find(x=>/\babstract\b|要旨|抄録/i.test(x.t))||group.find(x=>x.t.length>=220))
   add(group.find(x=>/\bresults?\b|結果/i.test(x.t)&&x.t.length>=120))
   add(group.findLast(x=>/\b(?:conclusions?|in summary|in conclusion|limitations?|we conclude|discussion)\b|結論|考察/i.test(x.t)))
   add(ranked.find(x=>x.score>0&&!used.has(x.i)))
   for(const frac of [.54,.74,.25,.91,0])add(group[Math.floor(group.length*frac)])
   return {title:clean(title()).slice(0,400),level:difficulty,scope:area,task:action,refs}
 }
 function payload(q,prior){
   if(!enabled||q===tasks[2])return {}
   const action=prior?(task==='quiz'?'grade':'follow'):task
   return {tutor:material(q,action,scope.value,level.value)}
 }
 function answered(action){
   if(action==='grade')task='explain'
 }
 async function summary(signal){
   const question=topics[5][3],tutor=material(question,'overview','paper','standard')
   const res=await credits.send('/ask',{method:'POST',headers:{'Content-Type':'application/json'},signal,body:JSON.stringify({...modelParams(),question,quote:tutor.title,custom:true,tutor})})
   const raw=await res.text()
   signal.throwIfAborted()
   let answer='',done=false,pages=[]
   for(const line of raw.split('\n').filter(Boolean)){
     const m=JSON.parse(line)
     if(m.error)throw Error(m.error)
     if(m.token)answer+=m.token
     if(m.pages)pages=m.pages
     if(m.done)done=true
   }
   if(!res.ok||!done||!answer.trim()||answer.includes('長さの上限に達しました'))throw Error('先生の解説を取得できませんでした。')
   return {text:answer.replace(/\*\*/g,''),pages,model:modelTitle()}
 }
 update()
 return {update,pick,reset,start,bind,payload,answered,summary,enabled:()=>enabled}
})()

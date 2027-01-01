// Evidence is selected from local passages. A model can comment on a passage,
// but it cannot supply a citation target or replace the author's words.
const appraisal=(()=>{
 const rubric=[
  ['著者の主張','どの対象に、どんな条件で成り立つ結論でしょうか。',/要旨|抄録|結論|考察|abstract|conclusion/i,/示唆|を示す|を示した|結論|明らかに|支持|重要と考え|わかった|suggest|conclud|demonstrat|we show that|we find that|our (results|findings)/i],
  ['主張を支える結果','何と何を比較し、どの方向にどれだけ差がありましたか。',/結果|result|finding/i,/認め|有意|観察|増加|減少|見え|比較|observed|increased|decreased|compared|found|higher|lower/i],
  ['データから直接言えないこと','測定した範囲を超えた一般化や、相関から因果への飛躍はありませんか。',/考察|結論|discussion/i,/のみ|ない|限界|制約|不明|因果|cannot|could not|limitation|causal|unclear|uncertain|restricted/i],
  ['統計解析の注意点','標本数、独立した反復、効果量や信頼区間を確認できますか。',/方法|結果|統計|method|results/i,/\bp\s*[=<>]|95%|信頼区間|標準偏差|中央値|\d+人|標本|回帰|有意|補正|分散|統計|interval|significan|\bmean\b|sample|regression|replicat|bootstrap/i],
  ['別の解釈','測定の偏り、背景条件の差、別の仕組みでも同じ結果になるでしょうか。',/考察|結果|discussion|results/i,/可能性|一方|別の|かもしれ|交絡|could|however|might|alternative|confound|bias|perhaps/i],
  ['次に必要な検証','どの条件を変え、何を比べると競合する説明を見分けられますか。',/考察|結論|conclusion|discussion/i,/今後|必要|課題|検証|未解決|明らかでない|future|needed|test whether|further|remain/i]
 ]
 let current=[],controller=null
 const key=()=> 'folio.appraisal.v1.'+idKey()
 const cancel=()=>{controller?.abort();controller=null}
 const saved=()=>get(key(),[])
 const update=(i,patch)=>{
   const a=saved(),c=current[i]
   a[i]={sourceID:c.sourceID,quote:c.quote,analysis:c.analysis,note:c.note,pinned:c.pinned,...patch}
   store(key(),a)
   Object.assign(c,patch)
 }
 const decoder=new Intl.Segmenter('ja',{granularity:'sentence'})
 function figuresAt(p,quote,list){
   const mentions=(s,f)=>{
     const n=f.n??String(f.title).match(/\d+/)?.[0]
     if(!/^\d+$/.test(n))return false
     const prefix=f.table?'table|表':'fig(?:ure)?s?\\.?|図'
     return new RegExp('(?:'+prefix+')\\s*'+n+'(?!\\d)','i').test(s)
   }
   const direct=list.filter(f=>f.i===p.sourceID||mentions(quote,f))
   return (direct.length?direct:list.filter(f=>mentions(p.original,f))).slice(0,4).map(f=>f.key)
 }
 function cards(passages=folioTransfer.passages()){
   const list=folioTransfer.figures(),memory=saved(),used=new Set(),candidates=[]
   for(const p of passages){
     if(p.isHeading||p.isReference||/利益相反|著者の貢献|謝辞|免責事項|データの利用|その他の情報|巻末の図/.test(p.section))continue
     for(const {segment} of decoder.segment(p.translation||p.original)){
       const quote=segment.trim().slice(0,580)
       if(quote.length>=8)candidates.push({p,quote})
     }
   }
   if(!candidates.length)return []
   return rubric.map(([title,question,sections,terms],i)=>{
     const score=({p,quote})=>(terms.test(quote)?6:0)+(sections.test(p.section)?4:0)
        +([1,3].includes(i)&&/\d/.test(quote)?2:0)+(p.translation?1:0)
        -(used.has(quote)?3:0)-(quote.length<27?2:0)
     let best=candidates[0],value=-Infinity
     for(const c of candidates){
       const n=score(c)
       if(n>value){value=n;best=c}
     }
     const old=memory[i]
     const choice=old?.pinned&&candidates.find(({p,quote})=>p.sourceID===old.sourceID&&quote===old.quote)
     const {p,quote}=choice||best,same=old?.quote===quote&&old.sourceID===p.sourceID
     used.add(quote)
     return {title,question,quote,page:p.page,sourceID:p.sourceID,figures:figuresAt(p,quote,list),
       analysis:same?old.analysis||'':'',note:old?.note||'',weak:!terms.test(quote),section:p.section,translated:!!p.translation,pinned:!!choice}
   })
 }
 function selectQuote(i){
   const all=folioTransfer.passages().filter(p=>!p.isHeading&&!p.isReference),choices=[]
   for(const p of all)for(const {segment} of decoder.segment(p.translation||p.original)){
     const quote=segment.trim().slice(0,580)
     if(quote.length>=8&&!/利益相反|著者の貢献|謝辞|免責事項|データの利用|その他の情報|巻末の図/.test(p.section))choices.push({p,quote})
   }
   popup('根拠を選ぶ　·　'+current[i].title,'<div class="studyBox"><div class="studyRow"><button id="reviewBack">@arrow-left@ 戻る</button><button id="reviewAuto">自動選択に戻す</button><small>変更時にこの観点のAIの見解をリセットします。</small></div>'+
    '<div class="studyRow evidenceSearch"><input type="search" id="evidenceTerm" placeholder="本文を検索" aria-label="本文を検索"><select id="evidencePage" aria-label="ページ"><option value="0">すべてのページ</option>'+
    Array.from(new Set(all.map(p=>p.page)),n=>'<option value="'+n+'">p. '+n+'</option>').join('')+'</select></div><div id="quoteList"></div></div>',true)
   $('reviewBack').onclick=()=>open(i)
   $('reviewAuto').onclick=()=>{update(i,{pinned:false,analysis:''});open(i)}
   function draw(){
     const term=$('evidenceTerm').value.trim().toLowerCase(),page=+$('evidencePage').value
     const list=$('quoteList')
     list.replaceChildren()
     let count=0
     for(const {p,quote} of choices){
       if(page&&p.page!==page||term&&!quote.toLowerCase().includes(term))continue
       const b=document.createElement('button')
       b.innerHTML='<small>p. '+p.page+'　'+esc(p.section)+'</small>'+esc(quote)
       b.onclick=()=>{update(i,{pinned:true,sourceID:p.sourceID,quote,analysis:''});open(i)}
       list.append(b)
       if(++count>=120){list.append('続きはページかキーワードで絞り込めます。');break}
     }
     if(!count)list.textContent='該当する文がありません。'
   }
   $('evidenceTerm').oninput=$('evidencePage').onchange=draw
   draw()
 }
 function open(focus=0){
   current=cards()
   if(!current.length)return popup('批判的に読む','<p>採用できる本文がありません。原本PDFをご確認ください。</p>')
   const list=folioTransfer.figures()
   const fields=current.map((c,i)=>'<article id="evidence'+i+'"><div class="studyTag">0'+(i+1)+'　'+esc(c.section)+'</div><h3>'+c.title+'</h3><p>'+c.question+'</p>'+
     '<blockquote>'+esc(c.quote)+'</blockquote><div class="studyRow"><span>'+(c.translated?'訳文':'原文')+(c.pinned?' · 選択済み':c.weak?' · 関連候補':'')+'</span><button data-pickquote="'+i+'">根拠を選ぶ</button>'+
     '<button onclick="jump('+c.sourceID+')">本文へ @arrow-up-right@</button>'+cite(c.page)+
     list.map((f,n)=>c.figures.includes(f.key)?'<button data-visual="'+n+'">@image@ '+esc(f.title)+'</button>':'').join('')+'</div>'+
     '<div class="reviewResult" id="reviewResult'+i+'" '+(c.analysis?'':'hidden')+'><b>AIの見解</b><p>'+esc(c.analysis)+'</p></div>'+
     '<div class="studyRow"><button class="askFacet" data-facet="'+i+'">@sparkles@ '+(c.analysis?'再検討':'AIで検討')+'</button>'+
     '<details '+(c.note?'open':'')+'><summary>自分のメモ</summary><textarea rows="2" data-comment="'+i+'" aria-label="'+c.title+'のメモ" placeholder="判断の理由や疑問点">'+esc(c.note)+'</textarea></details></div></article>').join('')
   popup('批判的に読む','<div class="studyBox reviewGrid"><nav>'+current.map((c,i)=>'<button data-nav="'+i+'">0'+(i+1)+'　'+c.title+'</button>').join('')+
    '<div class="reviewModel"><small>質問モデル</small><button onclick="modelSettings(null,true)">'+esc(questionTitle())+' @chevron-down@</button></div>'+
    '<p class="studyHint">本文からの抜粋候補です。研究の妥当性は原本で確認してください。</p></nav><div class="studyCards">'+fields+'</div></div>',true)
   const scroll=i=>{
     content.querySelectorAll('[data-nav]').forEach(b=>b.setAttribute('aria-current',String(+b.dataset.nav===i)))
     if(i!==0||modal.scrollTop)$('evidence'+i).scrollIntoView({block:'start'})
   }
   for(const button of content.querySelectorAll('[data-nav]'))button.onclick=()=>scroll(+button.dataset.nav)
   for(const button of content.querySelectorAll('[data-visual]'))button.onclick=()=>figureReader.open(list[+button.dataset.visual].key)
   for(const button of content.querySelectorAll('[data-facet]'))button.onclick=()=>ask(+button.dataset.facet,button)
   for(const button of content.querySelectorAll('[data-pickquote]'))button.onclick=()=>{if(!controller)selectQuote(+button.dataset.pickquote)}
   for(const box of content.querySelectorAll('[data-comment]'))box.oninput=()=>update(+box.dataset.comment,{note:box.value})
   scroll(focus)
 }
 async function ask(i,button){
   if(controller){cancel();return}
   const book=custom,c=current[i]
   if(!await allowModel('ask')||!button.isConnected||book!==custom)return
   const args=questionParams(),title=(typeset.documentTitle()||custom?.title||'論文').slice(0,400)
   const question='「'+c.title+'」に絞って検討。'+c.question+' 最初の抜粋が対象。明記された結果と、あなたの推論・提案をはっきり分けてください。資料が足りなければ何が不足かを明記。ページや図番号を創作せず、未提示の図を見たとせず、200字程度の日本語で。'
   const refs=[...new Set([c,current[0],current[1]])].map(x=>({p:x.page,block:x.quote}))
   const cost=args.provider==='openai'?credits.estimate(questionChoice(),refs.map(a=>a.block).concat(question),1):''
   if(!confirm(questionTitle()+' に抜粋 '+refs.length+' 件と題名を送り、この観点を検討します。'+(cost?'\n'+cost:'')+'\n実行しますか？'))return
   const ctrl=new AbortController(),signal=ctrl.signal,box=$('reviewResult'+i),para=box.querySelector('p')
   controller=ctrl
   const buttons=content.querySelectorAll('[data-facet]')
   for(const b of buttons)b.disabled=b!==button
   button.textContent='停止'
   box.hidden=false
   para.textContent='検討中…'
   try{
     const res=await credits.send('/ask',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({
       ...args,question,quote:title,custom:true,tutor:{title,level:'advanced',task:'review',scope:'paper',refs}
     })})
     const raw=await res.text()
     let answer='',done=false
     for(const line of raw.split('\n').filter(Boolean)){
       const part=JSON.parse(line)
       if(part.error)throw Error(part.error.message||part.error)
       if(part.token)answer+=part.token
       done||=part.done
     }
     signal.throwIfAborted()
     if(!res.ok||!done||!answer.trim())throw Error('回答を取得できませんでした。')
     if(book!==custom||!button.isConnected)return
     const analysis=answer.trim()
     update(i,{analysis})
     folioTransfer.remember({sel:c.quote,q:question,answer:analysis,pages:refs.map(r=>r.p),idx:c.sourceID})
     para.textContent=analysis
   }catch(e){para.textContent=[c.analysis,signal.aborted?'処理を停止しました。':e.message].filter(Boolean).join('\n')}
   finally{
     if(controller===ctrl)controller=null
     for(const b of buttons)b.disabled=false
     button.textContent=c.analysis?'AIで再検討':'AIで検討'
   }
 }
 modal.addEventListener('close',cancel)
 return {open,cards,cancel}
})()

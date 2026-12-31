// One evidence-bound illustration per question. Planning uses local text only.
const atlas=(()=>{
 const themes=[
   ['研究の問い','どの現象を説明する研究か','既存の説明と未解決の観察を対置し、どの対象の何を比較すると仮説を区別できるか、論文の答えまで示す。','概観'],
   ['対象と構造','何と何が、どのように関係するか','主要な対象を大きく描き、注目部分を同じ向きで拡大する。構成要素の名称と境界を正確に示す。系統や集団を扱う場合は、原文に明記された分類と包含関係に焦点を当てる。','詳細図'],
   ['主要な観察','何を観察し、どの差を確認したか','焦点となる原図から重要な観察を一つ選び、根拠となる部分を大きく示す。図中の記号、群名、方向や対応関係を凡例と対にする。観察と解釈を区別する。','結果の詳細'],
   ['結果の比較','共通点と例外をどう見分けるか','同じ視点と凡例で対象を並べ、差が生じる位置と共通部分を対応づける。本文で支持された例外も示す。直接比較できない場合は別の観察の詳細を示す。','比較図'],
   ['論文のモデル','著者のモデルは何を説明できるか','著者の提案モデルを一枚の研究図として描く。各要素の名称、位置、関係の向きと解釈の根拠を示す。観察で支持された関係は実線、仮説は破線で区別し、凡例と未解決点を添える。提案モデルがない場合は確認された関係だけを描く。','統合・考察'],
   ['研究の背景','既存の説明では何が分からなかったか','研究の前提となる観察と未解決の問題を分け、今回の研究で絞り込めた部分を明示。','背景'],
   ['比較の設計','何を基準に比較したか','資料に記された群・尺度・評価指標の関係を示す。再現用の工程ではなく、結果の読み取りに必要な比較の枠組みを描く。','設計'],
   ['別の観察','主な結果を支える別の証拠は何か','主要な観察と異なる指標や別の集団に着目し、どこまで結果を支持するか図示する。','補足'],
   ['例外と限界','どこまで一般化できるか','適用範囲、例外、不確実性を、関連する観察と対応させる。記載のない批判を加えない。','限界'],
   ['残る問い','ほかにどんな解釈がありうるか','本文で論じた代替解釈や未解決点を主張に対応づける。仮説を事実扱いしない。','考察']
 ]
 // Match captions to the relevant passages locally.
 function selectEvidence(groups){
   const figs=custom?[...customFigs.values()].flat().filter(f=>!f.ext&&f.body?.length>35).sort((a,b)=>a.n-b.n):
     Object.values(after).filter(i=>i<8).map(i=>({...artSlots.get('f'+i),n:i+1,embedded:i}))
   const passages=[...groups.result,...groups.end].map(v=>({
     v,main:v.text.replace(/(?:supplementary|supplemental|suppl\.?|extended\s+data)\s+fig(?:ure)?s?\.?|(?:補足|補助|拡張データ)\s*図/gi,'')
   }))
   const role=[null,/structure|overview|phylogen|architecture|morphology|locali[sz]ation|distribution|構造|系統|分布/i,
     /observ|effect|association|result|dynamics|response|change|measurement|観察|変化|効果/i,
     /compar|correlat|versus|contrast|different|conserved|variation|across|比較|相関|変異/i,
     /(?:proposed|conceptual|working|evolutionary|hypothetical|integrated|unifying) model|model for|mechanism|scenario|schematic|模式|機構|モデル/i]
   const used=new Set(),focus=[]
   for(const j of [4,1,3,2]){
     const ranked=figs.map((f,i)=>{
       const match=new RegExp('(?:\\bFig(?:ure)?s?\\.?\\s*|図\\s*)'+f.n+'(?!\\d)','i')
       const mentions=passages.filter(({main})=>match.test(main)).map(({v})=>v)
       const score=(used.has(f)?-18:0)+(role[j].test(f.body.slice(0,220))?10:0)+(role[j].test(f.body)?2:0)+Math.min(3,mentions.length)+(j===4?i:-i)/figs.length
       return {f,score,mentions}
     }).sort((a,b)=>b.score-a.score)
     const best=ranked[0]
     if(!best)continue
     if(j===4&&!role[4].test(best.f.body)&&!best.mentions.length)continue
     used.add(best.f);focus[j]=best
   }
   return focus
 }
 const strip=s=>s.replace(/\S+@\S+\.\w+/g,'').replace(/https?:\/\/\S+/g,'').replace(/\s+/g,' ').trim()
 const summaryKey=(amount,style,index)=>amount===5&&style==='detail'?'atlas'+index:'atlas-'+amount+'-'+style+'-'+index
 const easyQuestions=[
   '何を知りたかったの？','何を調べたの？','どこを見るとわかるの？','どこが同じで、どこが違うの？','研究した人はどう考えたの？',
   'どうして調べたの？','何と比べたの？','ほかに何が見えたの？','どこまでは言えるの？','何がまだわからないの？'
 ]
 const order=[
   [],[4],[0,4],[0,2,4],[0,2,3,4],[0,1,2,3,4],[0,1,6,2,3,4],[0,1,6,2,3,8,4],
   [0,1,6,2,7,3,8,4],[0,5,1,6,2,7,3,8,4],[0,5,1,6,2,7,3,8,9,4]
 ]
 function series(amount=5,style='detail'){
   const groups={intro:[],result:[],end:[],caption:[],other:[]}
   let section='intro'
   const all=[]
   for(const [i,r] of rows.entries()){
     if(!custom&&i<3||custom&&plates29.caption(i))continue
     const s=readable.text(r)
     if(!s)continue
     for(const line of (custom?s:r.s+'\n'+s).split(/\n+/)){
       const v=strip(line).replace(/^\d+(?:\.\d+)*[.)]?\s+/,'')
       if(/^(?:abstract|summary|introduction|background|序論|要旨|緒言|背景|はじめに)$/i.test(v))section='intro'
       if(/^(?:materials? (?:and|&) methods?|methods?|methodology|experimental procedures|材料と方法|方法|実験方法)$/i.test(v))section='other'
       if(/^(?:results?(?: and discussion)?|結果(?:と考察)?)$/i.test(v))section='result'
       if(/^(?:discussion|conclusions?|concluding remarks|考察|結論)$/i.test(v))section='end'
       if(/^(?:acknowledg(?:e)?ments?|references|funding|declarations|supplementary information|author contributions?|data availability|謝辞|参考文献|著者の貢献|利益相反|研究資金|データの利用)/i.test(v))section='skip'
       if(section==='skip'||section==='other'||v.length<35||/^(?:copyright|publisher['’]s note|©|keywords?|table\s+\d|表\s*\d|received\b|open access|correspondence|.*university.+department)/i.test(v))continue
       const node={i,p:r.p,text:strip(line)}
       all.push(node)
       groups[/^(?:fig(?:ure)?\.?|図)\s*\d+/i.test(v)?'caption':section].push(node)
     }
   }
   const {intro,result,caption,end}=groups,mid=Math.floor(result.length*.55)
   const fallback=all.filter(n=>n.text.length>60)
   const head=intro[0]||fallback[0]
   const choices=[
    [...intro.slice(0,3),...intro.slice(-3)],
    [...intro.slice(1,5),...caption.slice(0,1),...result.slice(0,2)],
    [...result.slice(0,4),...caption.slice(0,2)],
    [...result.slice(mid,mid+3),...caption.slice(-2),...end.slice(0,1)],
    [...end.slice(-5),...result.slice(-2),...intro.slice(1,3)],
    intro.slice(1,6),
    [...result.slice(0,2),...caption.slice(0,2),...intro.slice(-2)],
    [...result.slice(-4),...caption.slice(-2)],
    [...end.slice(-4),...result.slice(-3)],
    [...end.slice(0,3),...end.slice(-2),...intro.slice(-1)]
   ]
   const evidence=selectEvidence(groups)
   if(amount===1)choices[4]=[head,...result.slice(0,2),...end.slice(-2),...intro.slice(-1)]
   return order[amount].map((j,index)=>{
     const [title,topic,detail,level]=amount===1?
       ['研究の全体像','この研究は何を明らかにしたか','研究の問い、対象、主要な結果、著者の解釈と限界を、根拠が追える1枚の図に統合する。','総括']:themes[j]
     const simple=style==='easy'
     const question=simple?(amount===1?'この研究で何がわかったの？':easyQuestions[j]):topic
     const brief=simple?'この問いに絞り、資料中の具体例を一つだけ絵で説明する。図は単独で読めるようにする。':detail
     const key=summaryKey(amount,style,index)
     const idx=Math.floor(index*Math.max(fallback.length-3,0)/Math.max(1,amount-1))
     const focus=evidence[j],figure=focus?.f,lead=[]
     if(figure){
       const full=strip(figure.body),short=full.slice(0,2450),last=short.lastIndexOf('. ')
       const text=full.length<=2450?full:short.slice(0,last>1000?last+1:short.length)+'…'
       lead.push({p:figure.captionPage||figure.p,text,i:figure.i},...focus.mentions.slice(0,2))
     }
     const parts=[...new Set([...lead,...choices[j].slice(0,4),head,...choices[j].slice(4),...fallback.slice(idx,idx+3)].filter(Boolean))]
     const refs=[],used=new Set()
     let body=''
     for(const n of parts){
       if(used.has(n.text))continue
       const part='[p. '+n.p+'] '+(n.text.length>2400?n.text.slice(0,2400)+'…':n.text)+'\n'
       if(body.length+part.length>4500)continue
       body+=part;used.add(n.text);refs.push(n)
       if(used.size>=6)break
     }
     const name=custom?typeset.documentTitle():paper[0].e
     const prompt=(styleBrief(style,imp.targetLanguage())+'全'+amount+'図の第'+(index+1)+'図「'+title+'」'+question+(simple?'　':'。')+brief+
       (figure?' Fig. '+figure.n+' の該当パネルと本文を対応づける。':'')+
       (simple?'先行研究と本研究を区別し、答えが不明な点はそのまま伝える。':(['先行研究と本研究を混同しない。','全体と拡大部に共通の座標・記号を置く。','観察値と解釈を別の注釈に分ける。','共通尺度で差の大きさと例外が読めるようにする。','複数の観察結果をモデルの各関係に結び、代替説明が残る箇所を明示。'][j]||''))+
       '\n資料\n'+strip(name).slice(0,290)+'\n'+body).slice(0,6500)
     const slot={key,style,title,question,brief,level,figure,body,p:refs[0]?.p||1,refs,prompt,summarySize:amount,summaryIndex:index}
     artSlots.set(key,slot)
     return slot
   })
 }
 let view,configs,sources,slots,selected,preview,expanded,showPlate,loaded,method,active,ctrl=null
 const busy=()=>!!ctrl
 const prefKey=v=>'folio.plates.v1.'+idKey()+'.'+v
 const count=plan=>plan.filter(x=>artURLs.has(x.key)).length
 function reset(){
   view=5;configs={};sources=null;slots=[];selected=0;preview=null;expanded=showPlate=loaded=false;method='codex';active=null
 }
 reset()
 function config(v){
   if(configs[v])return configs[v]
   const saved=get(prefKey(v),{})
   const amount=Number.isInteger(saved.amount)&&order[saved.amount]?.length?saved.amount:5
   if(v===6)sources=supplementSources()
   const keys=v===6?sources.filter(s=>Array.isArray(saved.keys)?saved.keys.includes(s.key):
     !s.table&&!s.ext&&!s.topic&&s.key!=='cover').map(s=>s.key):[]
   const styles=(v===6&&keys.some(k=>tables.lookup(k))?allStyles:plateStyles).map(s=>s[0]).filter(id=>saved.styles?.includes(id))
   if(v===5&&styles.length>1)styles.length=1
   return configs[v]={styles:styles.length?styles:['detail'],amount,keys,status:''}
 }
 function chosen(v){
   const c=config(v)
   return c.styles.flatMap(style=>v===5?series(c.amount,style):sources.filter(s=>c.keys.includes(s.key)&&(!tableOnly(style)||s.table)).map(s=>makeSupplement(s,style)))
 }
 function updateBadge(){
   const b=$('atlasOpen'),c=config(5)
   if(!b)return
   const total=c.amount*c.styles.length
   let n=0
   for(const style of c.styles)for(let j=0;j<c.amount;j++){
     if(artURLs.has(summaryKey(c.amount,style,j)))n++
   }
   b.title='論文要約の可視化　'+n+' / '+total+' 枚'
   b.classList.toggle('drawing',active?.view===5)
   const badge=b.querySelector('small')
   if(badge)badge.textContent=n||active?.view===5?n+'/'+total:''
   $('supplementOpen')?.classList.toggle('drawing',active?.view===6)
 }
 function open(which=5){
   if(sheets.current()!==which)return sheets.show(which)
   view=which
   const c=config(view),extra=view===6
   const choices=items=>items.map(([id,title,desc])=>
     '<label><input type="'+(extra?'checkbox':'radio')+'" name="plateStyle" value="'+id+'" '+(c.styles.includes(id)?'checked':'')+'><span>'+title+'</span><small>'+desc+'</small></label>').join('')
   const styleInputs=choices(plateStyles)+(extra&&sources.some(s=>s.table)?'<div id="tableStyles"><strong>表専用</strong>'+choices(tableStyles)+'</div>':'')
   const sourceInputs=extra?sources.map(s=>'<label><input type="checkbox" name="plateSource" value="'+s.key+'" '+(c.keys.includes(s.key)?'checked':'')+'><span>'+esc(s.topic?'序論 · '+s.topic:s.title)+'</span><small>p. '+s.p+'</small></label>').join(''):''
   const amount='<label class="plateAmount">枚数<select id="atlasAmount" aria-label="要約図の枚数">'+order.slice(1).map((a,i)=>'<option value="'+(i+1)+'" '+(i+1===c.amount?'selected':'')+'>'+(i+1)+' 枚</option>').join('')+'</select></label>'
   $('sheetView').innerHTML='<div id="atlas"><div class="summaryTop"><div class="summaryTitle">'+(extra?'@image@ 補足図生成':'@gallery-horizontal-end@ 論文要約の可視化')+' <small id="summaryCount"></small></div>'+
    '<div id="atlasOptions">'+(extra?'':amount)+'<select id="atlasMethod" aria-label="作図方法"><option value="codex">Codex · ChatGPT 契約</option><option value="openai">OpenAI API · GPT Image</option></select><input id="atlasSecret" autocomplete="off" type="password" placeholder="OpenAI API キー" aria-label="作図用の API キー" hidden><div id="atlasControls"></div></div></div>'+
    '<h1>'+(custom?typeset.titleHTML():esc(paper[0].e))+'</h1>'+
    '<div id="plateChoices">'+(extra?'<fieldset class="sourceOptions"><legend>対象</legend><div class="sourceTools"><button data-group="main">要旨と本文の図</button>'+(sources.some(s=>s.table)?'<button data-group="tables">表を選択</button>':'')+'<button data-group="none">全解除</button></div><div class="plateList">'+sourceInputs+'</div></fieldset>':'')+
    '<fieldset class="styleOptions"><legend>スタイル'+(extra?' <small>複数選択可</small>':'')+'</legend><div class="plateList">'+styleInputs+'</div></fieldset></div>'+
    '<div id="atlasState" role="status"></div><nav id="atlasRail" aria-label="作図一覧"></nav><div id="atlasStage" hidden></div></div>'
   $('atlasMethod').value=method
   $('atlasMethod').onchange=e=>{method=e.target.value;c.status='';draw()}
   $('plateChoices').onchange=change
   if(!extra)$('atlasAmount').onchange=change
   for(const btn of $('plateChoices').querySelectorAll('button'))btn.onclick=()=>{
     const items=$('plateChoices').querySelectorAll('[name=plateSource]')
     const allTables=sources.every((s,i)=>!s.table||items[i].checked)
     items.forEach((box,i)=>{
       const s=sources[i]
       if(btn.dataset.group==='tables'){
         if(s.table)box.checked=!allTables
         return
       }
       box.checked=btn.dataset.group==='main'&&!s.table&&!s.ext&&!s.topic&&s.key!=='cover'
     })
     change()
     if(btn.dataset.group==='tables')items[sources.findIndex(s=>s.table)]?.scrollIntoView({block:'nearest'})
     else $('plateChoices').querySelector('.sourceOptions .plateList').scrollTop=0
   }
   planView()
 }
 function change(){
   const c=config(view)
   const checked=name=>[...$('plateChoices').querySelectorAll('[name='+name+']:checked')].map(e=>e.value)
   c.styles=checked('plateStyle')
   if(view===6){
     c.keys=checked('plateSource')
     if(!c.keys.some(k=>tables.lookup(k))){
       c.styles=c.styles.filter(id=>!tableOnly(id))
       for(const box of $('plateChoices').querySelectorAll('#tableStyles input'))box.checked=false
     }
   }
   else c.amount=Number($('atlasAmount').value)
   c.status=''
   store(prefKey(view),{amount:c.amount,styles:c.styles,keys:c.keys})
   planView()
 }
 function planView(){
   selected=0;preview=null;expanded=showPlate=false
   slots=chosen(view);draw()
 }
 function compare(){showPlate=!showPlate;draw()}
 const shown=()=>preview||slots[selected]
 const onStage=k=>expanded&&sheets.current()===view&&shown()?.key===k
 // Looking at a saved alternative must not change the queued jobs or their price.
 function showVersion(from,k){
   if(!onStage(from)||!artURLs.has(k))return
   const i=slots.findIndex(s=>s.key===k)
   if(i>=0){selected=i;preview=null}
   else{
     const alt=artSlots.get(k)
     if(!alt)return
     preview=alt.topic&&!alt.prompt?makeSupplement(sources.find(s=>s.key===k),'detail'):alt
   }
   showPlate=false;draw()
 }
 function readyKeys(){
   if(view===5){
     const {summarySize,style}=shown()
     return slots.map((s,i)=>summaryKey(summarySize,style,i)).filter(k=>artURLs.has(k))
   }
   return slots.map(s=>s.key).filter(k=>artURLs.has(k))
 }
 function pager(key,zoom=false){
   if(!onStage(key))return ''
   const keys=readyKeys(),pos=keys.indexOf(key)
   if(pos<0||keys.length<2)return ''
   return '<div class="platePager" role="group" aria-label="生成した図をめくる">'+
     '<button aria-label="前の図" onclick="atlas.step(-1,'+zoom+')">@chevron-left@</button>'+
     '<span aria-live="polite">'+(pos+1)+' / '+keys.length+'</span>'+
     '<button aria-label="次の図" onclick="atlas.step(1,'+zoom+')">@chevron-right@</button></div>'
 }
 function step(delta,zoom){
   const keys=readyKeys(),i=keys.indexOf(shown().key)
   if(i<0||keys.length<2)return
   const k=keys[(i+delta+keys.length)%keys.length]
   selected=view===5?artSlots.get(k).summaryIndex:slots.findIndex(s=>s.key===k)
   preview=slots[selected].key===k?null:artSlots.get(k)
   if(view===6)rememberSupplement(k)
   showPlate=false;draw()
   if(zoom)seeArt(k)
   const root=zoom?content:$('atlasStage')
   root.querySelector('.platePager button:'+(delta<0?'first':'last')+'-child')?.focus({preventScroll:true})
 }
 function pick(i){
   if(!slots[i])return
   expanded=i!==selected||!expanded||!!preview
   if(expanded&&view===6)rememberSupplement(slots[i].key)
   preview=null;showPlate=false;selected=i;draw()
   const btn=$('atlasRail').children[i]
   btn.focus({preventScroll:true})
   btn.scrollIntoView({block:'nearest',inline:'nearest'})
   if(expanded){
     const stage=$('atlasStage')
     if(stage.getBoundingClientRect().top>innerHeight*.64)
       stage.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'})
   }
 }
 function collapse(){preview=null;expanded=showPlate=false;draw();$('atlasRail').children[selected]?.focus({preventScroll:true})}
 function draw(){
   updateBadge()
   if(!$('atlas'))return
   const toggle=$('plateChoices').querySelector('[data-group=tables]')
   if(toggle){
     const all=sources.every(s=>!s.table||config(view).keys.includes(s.key))
     toggle.setAttribute('aria-pressed',String(all))
     toggle.textContent=all?'表を解除':'表を選択'
     $('tableStyles').hidden=!config(view).keys.some(k=>tables.lookup(k))
   }
   const c=config(view),running=active?.view===view,remaining=slots.filter(x=>!artURLs.has(x.key)),left=remaining.length
   $('summaryCount').textContent=count(slots)+' / '+slots.length+' 枚'
   const rail=$('atlasRail'),keep=rail.scrollLeft
   const icons=['@search@','@network@','@chart-no-axes-combined@','@columns-2@','@workflow@']
   rail.innerHTML=slots.map((s,i)=>{
     const ready=artURLs.has(s.key),hot=active?.key===s.key,title=esc(s.topic||s.title)
     return '<button aria-label="'+(i+1)+' 枚目　'+title+'　'+styleTitle(s.style)+'" aria-controls="atlasStage" aria-expanded="'+(expanded&&i===selected)+'" onclick="atlas.pick('+i+')">'+
       '<span class="summaryPic">'+(ready?'<img alt="'+title+'" src="'+artURLs.get(s.key)+'">':hot?'@loader@':view===6?(s.table?'@table@':s.abstract?'@file-text@':'@image@'):icons[i%5])+'</span>'+
       '<b><em>'+fmt(i+1)+'</em>'+title+'</b>'+
       '<small>'+styleTitle(s.style)+(ready?' @expand@':hot?' · 作図中':running?' · 待機中':'')+'</small></button>'
   }).join('')
   rail.scrollLeft=keep
   const stage=$('atlasStage'),x=shown()
   stage.hidden=!expanded||!x
   if(stage.hidden)stage.replaceChildren()
   else{
     const url=artURLs.get(x.key),pages=[...new Set((x.refs||[x]).map(n=>n.p).concat(x.end||[]))]
     const original=showPlate&&x.figure
     const actions=(x.figure?'<button onclick="atlas.compare()">'+(original?'生成図に戻る':x.figure.table?'原表を見る':'原図を見る')+'</button>':'')+
       (url&&!artJob?'<button onclick="studio(&quot;'+x.key+'&quot;)">@wand-sparkles@ 描き直す</button>':'')
     const focus=original?(custom?originals.placeholder(original):'<div class="atlasImage"><img src="'+figs[original.embedded].src+'" alt="原図表"></div>'):url?'<div class="atlasImage">'+painting(x.key)+'</div>':
       '<div class="atlasBrief"><span>'+fmt(selected+1)+' / '+fmt(slots.length)+'</span><h3>'+esc(x.question||x.topic||x.title)+'</h3>'+(active?.key===x.key?'<b>作図中…</b>':'')+'</div>'
     stage.innerHTML='<div class="summaryActions"><b>'+fmt(selected+1)+'　'+esc(x.title)+' · '+styleTitle(x.style)+'</b>'+pages.map(n=>cite(n)).join('')+actions+
       '<button class="square" title="拡大表示を閉じる" onclick="atlas.collapse()">@x@</button></div>'+
       '<div class="versionControls">'+(url?versionBar(x.key,'stage'):pager(x.key)+(x.figure?figureReader.button(x.figure.key,x.figure.title):''))+'</div>'+focus+
       '<details><summary>作図指示・出典</summary><div class="atlasSource">'+scholar.inline(x.prompt)+'</div></details>'
     if(original&&custom)originals.fill(stage.querySelector('[data-pdf-original]'))
   }
   for(const item of $('plateChoices').querySelectorAll('input,button'))item.disabled=running
   if($('atlasAmount'))$('atlasAmount').disabled=running
   $('atlasMethod').disabled=busy()
   $('atlasSecret').hidden=method!=='openai'||!!envKey||!!apiSessionKey||!left||busy()
   const disabled=!loaded||!!artJob||!left||remaining.some(s=>!s.body)
   $('atlasControls').innerHTML=running?'<button class="secondary" onclick="atlas.stop()">@square@ 停止</button>':
     '<button class="primary" id="atlasGo" onclick="atlas.start()" '+(disabled||busy()?'disabled':'')+'>@wand-sparkles@ '+(!left?(slots.length?'生成済み':'生成する'):(left===slots.length?'':'残り')+left+'枚を生成')+'</button>'
   $('atlasState').textContent=c.status||(!loaded?'画像を読み込み中…':!c.styles.length?'スタイルを選んでください。':!slots.length?'対象を選んでください。':!left?'':busy()?'別のタブで作図中です。':disabled?'本文を取得できませんでした。':(method==='codex'?'GPT Image · Codex 利用枠':credits.images(left,true))+'　引用と取得できた原図表をクラウドに送信')
 }
 async function start(){
   if(busy()||!loaded||!$('atlas'))return
   const v=view,c=config(v),plan=slots,id=idKey(),provider=method,cx=provider==='codex'
   const todo=plan.filter(s=>!artURLs.has(s.key))
   if(!todo.length||todo.some(s=>!s.body))return
   if(imp.drawingBlocked()||pending){c.status='別の処理が終了してから作成してください。';draw();return}
   const key=$('atlasSecret').value.trim()||apiSessionKey
   if(!cx&&(keyProblem(key)||!key&&!envKey)){c.status=keyProblem(key)||'API キーを入力してください。';draw();return}
   const rate=cx?'ChatGPT 契約の Codex 利用枠を使います。':credits.images(todo.length,true)+'\n'+credits.state()
   if(!confirm('論文名・引用文・取得できた原図表の切り抜きをクラウドに送って、GPT Image で'+todo.length+'枚を順に生成します。\n'+rate+'\n開始しますか？'))return
   if(!cx&&!await credits.setup())return
   if(id!==idKey()||busy()||imp.drawingBlocked()||!$('atlas')||slots!==plan)return
   $('atlasSecret').value=''
   const saved={...c,status:''}
   const resume=()=>{
     if(id!==idKey())return
     configs[v]={...saved};method=provider;open(v);return start()
   }
   ctrl=artJob=new AbortController()
   active={view:v,key:null,paused:false}
   imp.refresh()
   const {signal}=ctrl
   const track=jobs.add(v===6?'images':'atlas',v===6?'補足図':'論文要約',cx?'Codex · GPT Image':'GPT Image 2.6 Flare',plan.length,count(plan),'実行中',resume)
   try{
     for(const slot of todo){
       signal.throwIfAborted()
       active.key=slot.key
       c.status=(count(plan)+1)+' / '+plan.length+' 枚目　'+slot.title+' · '+styleTitle(slot.style)
       draw()
       const prompt=slot.prompt
       const req=cx?{provider:'codex',prompt}:{provider:'openai',prompt,apiKey:key,imageModel:'gpt-image-2.6-flare'}
       const r=await sendResearchArt(req,slot.figure,signal)
       const result=await r.json().catch(()=>({}))
       signal.throwIfAborted()
       if(!r.ok||!result.image)throw Error(result.error||'画像が届きませんでした。')
       const blob=new Blob([bytesOf(result.image)],{type:'image/png'})
       const bmp=await createImageBitmap(blob);bmp.close();signal.throwIfAborted()
       if(id!==idKey())throw Error('論文が切り替わりました。')
       const range=slot.topic?{first:slot.first,last:slot.last}:undefined
       await artworkIO(id,slot.key,blob,range)
       placePainting(slot.key,blob,false,range)
       track(count(plan))
     }
     c.status=''
   }catch(e){
     const state=signal.aborted?(active.paused?'一時停止':'停止'):'エラー'
     c.status=signal.aborted?'作図を'+state+'しました。':e.message
     track(count(plan),state,c.status)
   }finally{
     active=ctrl=artJob=null;draw();imp.refresh()
   }
 }
 function stop(pause=false){if(active)active.paused=pause;ctrl?.abort()}
 function ready(){loaded=true;draw()}
 return {series,summaryKey,chosen,open,pick,collapse,compare,showVersion,step,pager,start,stop,busy,ready,reset,updateBadge,draw}
})()

const toolsBox=$('selection'),desk=$('desk'),chat=$('chat'),input=$('question')
let picked='',ref=1,anchor=0,historyText='',pending=null,lastRange,notes=[]
let original=''
const tasks=['選択箇所を詳しく解説してください。','初学者にも分かるように説明してください。','選択部分を英語なら日本語、日本語なら英語に訳してください。','この解釈の根拠と限界を分けて説明してください。','関係を短い語句と矢印で示し、各段階を説明してください。','これはどういうこと？']
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const aiTrigger=$('aiOpen')
aiTrigger.title='先生モード・論文に質問（選択して右クリック / Alt＋Enter）'
function pageSelection(){
const sel=getSelection()
if(location.protocol==='file:'||modal.open||!sel?.rangeCount||sel.isCollapsed||!page.contains(sel.anchorNode)||!page.contains(sel.focusNode)||!sel.toString().trim())return null
const range=sel.getRangeAt(0)
if([...page.querySelectorAll('[data-biblio]')].some(el=>range.intersectsNode(el)))return null
return range.cloneRange()
}
function selectedRange(){
const r=pageSelection()||lastRange
return r&&!r.collapsed&&page.contains(r.commonAncestorContainer)&&r.toString().trim()?r:null
}
function capture(){
toolsBox.hidden=true
const range=pageSelection()
if(!range)return
lastRange=range
const rect=range.getBoundingClientRect()
if(rect.bottom<70||rect.top>innerHeight)return
toolsBox.hidden=false
toolsBox.style.left=Math.max(8,Math.min(innerWidth-toolsBox.offsetWidth-8,rect.left+(rect.width-toolsBox.offsetWidth)/2))+'px'
const above=rect.top-toolsBox.offsetHeight-9
toolsBox.style.top=Math.max(5,above>=62?above:Math.min(rect.bottom+9,innerHeight-toolsBox.offsetHeight-8))+'px'
}
page.addEventListener('mouseup',e=>{if(e.button===0)setTimeout(capture,10)})
page.addEventListener('keyup',capture)
page.addEventListener('touchend',()=>setTimeout(capture,160))
// Keep a copy before moving focus to a button can collapse the browser selection.
for(const trigger of [toolsBox,aiTrigger]){
trigger.addEventListener('mousedown',e=>{if(e.button===0)e.preventDefault()})
}
addEventListener('scroll',()=>toolsBox.hidden=true)
document.addEventListener('pointerdown',e=>{
const control=toolsBox.contains(e.target)||aiTrigger.contains(e.target)
if(!control)toolsBox.hidden=true
const secondary=page.contains(e.target)&&(e.button===2||e.ctrlKey&&e.button===0)
lastRange=control||secondary?selectedRange():null
},true)
page.addEventListener('contextmenu',e=>{
if(modal.open||location.protocol==='file:'||!selectedRange())return
e.preventDefault()
begin(5)
})
addEventListener('keydown',e=>{
if(e.isComposing||modal.open||location.protocol==='file:'||e.target.closest?.('textarea,input,select,[contenteditable="true"]'))return
if(e.altKey&&e.key==='Enter'&&!e.repeat&&selectedRange()){e.preventDefault();begin(5)}
else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key)&&!e.shiftKey)lastRange=null
})
function openAI(){toolsBox.hidden=true;panes.ai(true)}
function showDesk(){if(selectedRange())begin(5);else{openAI();input.focus()}}
function closeDesk(){voice.abort();lastRange=null;panes.ai(false);CSS.highlights?.clear()}
function begin(i){
if(pending){openAI();return}
let r=selectedRange();if(!r)return
lastRange=null
let el=r.startContainer.nodeType===1?r.startContainer:r.startContainer.parentElement
picked=r.toString().trim().slice(0,1500)
const figureNode=el.closest('[data-fig]');anchor=Number(el.closest('[data-i]')?.dataset.i??figureNode?.previousElementSibling?.dataset.i??active);ref=Number(el.closest('[data-page]')?.dataset.page||rows[anchor]?.p||1);original=(figureNode?figs[+figureNode.dataset.fig].e:rows[anchor]?readable.text(rows[anchor]):'').slice(0,1300)
getSelection().removeAllRanges()
if(window.Highlight)CSS.highlights.set('pick',new Highlight(r))
chat.replaceChildren();refreshChat();historyText='';input.value=''
$('quote').textContent=picked+(r.toString().length>1500?'（先頭1,500字）':'')
teacher.pick();openAI()
if(i===-2)sourcePage(ref)
else if(i<0)input.focus()
else ask(tasks[i])
}
const historyBar=document.createElement('div')
historyBar.className='historyBar'
historyBar.innerHTML='<select aria-label="回答の表示" title="非表示の回答も同じ選択箇所の会話に含まれます"><option value="latest">最新のみ</option><option value="all">すべて表示</option></select><span></span><button type="button" title="この会話とAIに渡す履歴を消去。保存したメモは残ります">会話を消去</button>'
chat.before(historyBar)
const historyMode=historyBar.querySelector('select'),clearChat=historyBar.querySelector('button')
historyMode.value=get('folio.chatMode','latest')==='all'?'all':'latest'
function refreshChat(){
  const turns=Array.from(chat.children)
  turns.forEach((el,i)=>el.hidden=historyMode.value==='latest'&&i<turns.length-1)
  historyBar.querySelector('span').textContent=turns.length+'件'
  clearChat.disabled=!!pending||!turns.length
}
historyMode.onchange=()=>{store('folio.chatMode',historyMode.value);refreshChat();bottom()}
clearChat.onclick=()=>{
  if(pending||!confirm('この会話を消去しますか？ 保存したメモは残ります。'))return
  resetDesk()
}
refreshChat()
function addText(type,text){let el=document.createElement('div');el.className=type;el.textContent=text;(chat.lastElementChild||chat).append(el);return el}
function answerHTML(text){return esc(text).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>')}
function bottom(){chat.scrollTop=chat.scrollHeight}
function sharesGPU(id){return isLocalModel(id)&&isLocalModel()}
function pendingAI(){return (imp.artBusy()&&!isLocalModel())||!!(pending&&sharesGPU(questionChoice()))}
async function ask(q,compareId=null,prior=historyText.slice(-850),previous=null){
if(voice.active())voice.abort()
q=q.trim();if(!q||pending)return
if(imp.busy()&&sharesGPU(compareId||questionChoice())){input.value=q;modelSettings(null,true);$('modelProblem').textContent='同じGPUで処理中です。質問には別の端末のモデルかクラウドを選んでください。';return}
if(compareId&&(!installedModels.includes(compareId)||!isLocalModel(compareId)))return
if(!previous){teacher.start();teacher.bind()}
if(!previous&&!picked){anchor=active;ref=rows[active].p;original=readable.text(rows[active]).slice(0,1300);picked=(mode===2||biblio.part(rows[active])?original:rows[active].j||original).slice(0,1500);$('quote').textContent=picked}
const ctrl=pending=new AbortController();teacher.update()
let track,answeredBy='',out,answer='',pages=[],ok=false
try{
if(!compareId&&!await allowModel('ask'))return
if(ctrl.signal.aborted||pending!==ctrl)return
if(!compareId)input.value=''
const used=compareId||questionChoice()
const args=compareId?{provider:'local',model:compareId}:questionParams()
const turn=document.createElement('div')
turn.className='chatTurn'
chat.append(turn);refreshChat()
const context=previous?.context||teacher.payload(q,prior)
const request=previous||{picked,ref,anchor,original,context}
answeredBy=(context.tutor?'先生 · ':'')+(compareId?modelTitle(used):questionTitle());track=jobs.add('ask',context.tutor?'先生の解説':'質問',answeredBy);addText('userQ',q);addText('answerModel',answeredBy+(compareId?'　·　比較':''))
out=addText('reply','モデルを準備しています…')
$('send').innerHTML='@square@';$('send').title='停止';bottom()
const r=await credits.send('/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...args,...context,question:q,quote:request.picked,history:prior,page:request.ref,original:request.original,custom:!!custom}),signal:ctrl.signal})
if(!r.ok){
const problem=await r.json().catch(()=>null)
const message=typeof problem?.error==='string'?problem.error:problem?.error?.message
throw Error(message||(r.status===409?'別の回答を生成中です。少し待ってからお試しください。':'接続できません。Folio を起動してください。'))
}
const reader=r.body.pipeThrough(new TextDecoderStream()).getReader()
let buf=''
while(true){const chunk=await reader.read();if(chunk.done)break;buf+=chunk.value
const lines=buf.split('\n');buf=lines.pop()
for(let l of lines){if(!l)continue;let a=JSON.parse(l)
if(a.error)throw Error(a.error)
if(a.pages){pages=a.pages;out.textContent='原文を確認中　'+pages.map(n=>'p. '+n).join(' · ')}
if(a.token){answer+=a.token;out.textContent=answer}
if(a.done)ok=true}
if(chat.scrollHeight-chat.scrollTop-chat.clientHeight<130||!answer)bottom()
}
if(pending!==ctrl||ctrl.signal.aborted||!out.isConnected)return
if(!ok||!answer)throw Error('回答が中断されました。')
out.innerHTML=answerHTML(answer).replace(/(?:（|\()p\.\s*(\d+)(?:）|\))/gi,(v,n)=>pages.includes(+n)?cite(+n):v)
if(!compareId){historyText+='\n質問 '+q+'\n回答 '+answer;teacher.answered(context.tutor?.task)}
if(unitWarning(request.picked,answer))addText('note','単位を確認してください。選択部分と回答で「株」と「種」の表記が異なります。');let foot=addText('sources','')
foot.innerHTML='参照候補 '+pages.map(n=>cite(n)).join(' ')+'<button class="keep">@bookmark@ メモに保存</button>'
const sel=request.picked,idx=request.anchor
folioTransfer.remember({sel,q,answer,pages,idx,model:answeredBy})
foot.lastChild.onclick=function(){if(this.disabled)return;notes.unshift({sel,q,answer,pages,idx,model:answeredBy});store('notes.'+idKey(),notes);this.textContent='保存済み';this.disabled=true;inlineNotes()}
const alternatives=installedModels.filter(id=>id!==used&&!translationOnly(id))
if(alternatives.length){
 const block=document.createElement('div')
 block.className='compareReply'
 block.textContent='同じ質問を別のローカルモデルで試す'
 const buttons=document.createElement('div')
 for(const id of alternatives){
  const button=document.createElement('button')
  button.textContent=modelTitle(id)
  button.dataset.compare=id
  button.title='今回だけ '+modelTitle(id)+' に同じ文章と質問を送ります'
 button.onclick=()=>{if(!pending)ask(q,id,prior,request)}
  buttons.append(button)
 }
 block.append(buttons);foot.append(block)
}
}catch(err){if(pending!==ctrl)return;if(!out)out=addText('reply','');if(!out.isConnected)return;out.textContent=(answer?answer+'\n':'')+(ctrl.signal.aborted?'生成を停止しました。':err.message);if(!input.value)input.value=q}
finally{track?.(null,ctrl.signal.aborted?'停止':ok?'完了':'エラー');if(pending===ctrl){pending=null;teacher.update();refreshChat();$('send').innerHTML='@arrow-up@';$('send').title='送信';if(teacher.enabled()&&out?.isConnected)chat.scrollTop=out.parentElement.offsetTop-chat.offsetTop;else bottom()}}
}
function send(){if(voice.active()){voice.finish();return}if(pending)pending.abort();else ask(input.value)}
input.onkeydown=e=>{if(!e.isComposing&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();if(!pending)send()}}
function noteHTML(n){return '<details class="savedNote"><summary>AIメモ　'+esc(n.sel.slice(0,27))+'…</summary><small>'+esc(n.q)+(n.model?' · '+esc(n.model):'')+'</small><div class="reply">'+answerHTML(n.answer)+'</div>'+n.pages.map(n=>cite(n)).join(' ')+'</details>'}
function inlineNotes(){page.querySelectorAll('.savedNote').forEach(e=>e.remove());notes.forEach(n=>$('u'+Math.max(custom?0:3,n.idx))?.insertAdjacentHTML('afterend',noteHTML(n)))}
function allNotes(){popup('AIメモ',notes.map(noteHTML).join('')||'<p>回答の下にある「メモに保存」を押すと、ここで読み返せます。</p>')}
function resetDesk(){voice.abort();if(pending){pending.abort();pending=null;refreshChat();$('send').innerHTML='@arrow-up@';$('send').title='送信'}original='';CSS.highlights?.clear();picked='';historyText='';lastRange=null;input.value='';chat.replaceChildren();refreshChat();$('quote').textContent='文章を選択するか、表示中の段落について質問してください。';teacher.reset()}
addEventListener('keydown',e=>{if(e.key==='Escape'&&!modal.open&&!e.isComposing){toolsBox.hidden=true;panes.escape()}})


function unitWarning(sel,answer){
 const norm=s=>s.normalize('NFKC').replaceAll(',','').replace(/\s+/g,'').replace(/strains?/gi,'株').replace(/species/gi,'種')
 const a=norm(answer)
 return Array.from(norm(sel).matchAll(/(\d+)(株|種)/g)).some(([,n,u])=>a.includes(n+(u==='株'?'種':'株'))||a.includes(n+(u==='株'?'種':'株')+'類'))
}

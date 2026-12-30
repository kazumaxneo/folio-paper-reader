const toolsBox=$('selection'),desk=$('desk'),chat=$('chat'),input=$('question')
let picked='',ref=1,anchor=0,historyText='',pending=null,lastRange,notes=[]
let original=''
const tasks=['選択箇所を詳しく解説してください。','初学者にも分かるように説明してください。','選択部分を英語なら日本語、日本語なら英語に訳してください。','この解釈の根拠と限界を分けて説明してください。','関係を短い語句と矢印で示し、各段階を説明してください。','これはどういうこと？']
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const aiTrigger=$('aiOpen')
aiTrigger.title='選択した文章を解説（右クリック / Alt＋Enter）'
function pageSelection(){
const sel=getSelection()
if(location.protocol==='file:'||modal.open||!sel?.rangeCount||sel.isCollapsed||!page.contains(sel.anchorNode)||!page.contains(sel.focusNode)||!sel.toString().trim())return null
return sel.getRangeAt(0).cloneRange()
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
function openDesk(){toolsBox.hidden=true;panes.ai(true)}
function showDesk(){if(selectedRange())begin(5);else{openDesk();input.focus()}}
function closeDesk(){lastRange=null;panes.ai(false);CSS.highlights?.clear()}
function begin(i){
if(pending){openDesk();return}
let r=selectedRange();if(!r)return
lastRange=null
let el=r.startContainer.nodeType===1?r.startContainer:r.startContainer.parentElement
picked=r.toString().trim().slice(0,1500)
anchor=Number(el.closest('[data-i]')?.dataset.i??active);ref=rows[anchor]?.p||1;original=(rows[anchor]?.e||'').slice(0,1300)
getSelection().removeAllRanges()
if(window.Highlight)CSS.highlights.set('pick',new Highlight(r))
chat.replaceChildren();historyText='';input.value=''
$('quote').textContent=picked+(r.toString().length>1500?'（先頭1,500字）':'')
openDesk()
if(i===-2)sourcePage(ref)
else if(i<0)input.focus()
else ask(tasks[i])
}
function addText(type,text){let el=document.createElement('div');el.className=type;el.textContent=text;chat.append(el);return el}
function answerHTML(text){return esc(text).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>')}
function bottom(){chat.scrollTop=chat.scrollHeight}
async function ask(q,compareId=null,prior=historyText.slice(-850)){
q=q.trim();if(!q||pending)return
if(compareId&&(!installedModels.includes(compareId)||!isLocalModel(compareId)))return
if(!picked){anchor=active;ref=rows[active].p;original=rows[active].e.slice(0,1300);picked=(mode===2?rows[active].e:rows[active].j||rows[active].e).slice(0,1500);$('quote').textContent=picked}
const ctrl=pending=new AbortController()
let answeredBy='',out,answer='',pages=[],ok=false
try{
if(!compareId&&!await allowModel('ask'))return
if(ctrl.signal.aborted||pending!==ctrl)return
if(!compareId)input.value=''
const used=compareId||chosenModel
const args=compareId?{provider:'local',model:compareId}:modelParams()
answeredBy=modelTitle(used);addText('userQ',q);addText('answerModel',answeredBy+(compareId?'　·　比較':''))
out=addText('reply','モデルを準備しています…')
$('send').innerHTML='@square@';$('send').title='停止';bottom()
const r=await fetch('/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...args,question:q,quote:picked,history:prior,page:ref,original,custom:true}),signal:ctrl.signal})
if(!r.ok){
const problem=await r.json().catch(()=>null)
const message=typeof problem?.error==='string'?problem.error:problem?.error?.message
throw Error(message||(r.status===409?'別の回答を生成中です。少し待ってからお試しください。':'接続できません。ローカルサーバーを確認してください。'))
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
out.innerHTML=answerHTML(answer)
if(!compareId)historyText+='\n質問 '+q+'\n回答 '+answer
if(unitWarning(picked,answer))addText('note','単位を確認してください。選択部分と回答で「株」と「種」の表記が異なります。');let foot=addText('sources','')
foot.innerHTML=(custom.demo||!pages.length?'':'参照候補 '+pages.map(n=>cite(n)).join(' '))+'<button class="keep">@bookmark@ メモに保存</button>'
const sel=picked,idx=anchor
foot.lastChild.onclick=function(){if(this.disabled)return;notes.unshift({sel,q,answer,pages,idx,model:answeredBy});store('notes.'+idKey(),notes);this.textContent='保存済み';this.disabled=true;inlineNotes()}
const alternatives=installedModels.filter(id=>id!==used)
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
  button.onclick=()=>{if(!pending)ask(q,id,prior)}
  buttons.append(button)
 }
 block.append(buttons);foot.append(block)
}
}catch(err){if(pending!==ctrl)return;if(!out)out=addText('reply','');if(!out.isConnected)return;out.textContent=(answer?answer+'\n':'')+(ctrl.signal.aborted?'生成を停止しました。':err.message);if(!input.value)input.value=q}
finally{if(pending===ctrl){pending=null;$('send').innerHTML='@arrow-up@';$('send').title='送信';bottom()}}
}
function send(){if(pending)pending.abort();else ask(input.value)}
input.onkeydown=e=>{if(!e.isComposing&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();if(!pending)send()}}
function noteHTML(n){return '<details class="savedNote"><summary>AIメモ　'+esc(n.sel.slice(0,27))+'…</summary><small>'+esc(n.q)+(n.model?' · '+esc(n.model):'')+'</small><div class="reply">'+answerHTML(n.answer)+'</div>'+n.pages.map(n=>cite(n)).join(' ')+'</details>'}
function inlineNotes(){page.querySelectorAll('.savedNote').forEach(e=>e.remove());notes.forEach(n=>$('u'+Math.max(0,n.idx))?.insertAdjacentHTML('afterend',noteHTML(n)))}
function allNotes(){popup('AIメモ',notes.map(noteHTML).join('')||'<p>回答の下にある「メモに保存」を押すと、ここで読み返せます。</p>')}
function resetDesk(){if(pending){pending.abort();pending=null;$('send').innerHTML='@arrow-up@';$('send').title='送信'}original='';CSS.highlights?.clear();picked='';historyText='';lastRange=null;input.value='';chat.replaceChildren();$('quote').textContent='文章を選択するか、表示中の段落について質問してください。'}
addEventListener('keydown',e=>{if(e.key==='Escape'&&!modal.open&&!e.isComposing){toolsBox.hidden=true;panes.escape()}})


function unitWarning(sel,answer){
 const norm=s=>s.normalize('NFKC').replaceAll(',','').replace(/\s+/g,'').replace(/strains?/gi,'株').replace(/species/gi,'種')
 const a=norm(answer)
 return Array.from(norm(sel).matchAll(/(\d+)(株|種)/g)).some(([,n,u])=>a.includes(n+(u==='株'?'種':'株'))||a.includes(n+(u==='株'?'種':'株')+'類'))
}

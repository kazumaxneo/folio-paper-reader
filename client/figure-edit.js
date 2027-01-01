// Revisions belong to a specific local book/slot. Only the approved PNG is used for exports.
const artRecords=new Map(),editDrafts=new Map()
async function artworkIO(id,k,blob,range,options={}){
 const db=await artworkDB()
 try{
  const result=await new Promise((ok,fail)=>{
   const tx=db.transaction('paintings',k===undefined?'readonly':'readwrite'),s=tx.objectStore('paintings')
   let out,stale=false
   if(k===undefined){
    const read=s.getAll(IDBKeyRange.bound([id,''],[id,'\uffff']))
    read.onsuccess=()=>out=read.result
   }else{
    const read=s.get([id,k])
    read.onsuccess=()=>{
     const prior=read.result
     if('expected' in options&&(!prior||options.expected!==prior.rev)){stale=true;tx.abort();return}
     const history=(prior?.history||[]).slice()
     if(prior){
      const {history:discard,...last}=prior
      history.unshift(last)
      if(history.length>6)history.splice(5,history.length-6)
     }
     out={k,blob,range,history,pins:options.pins||[],rev:crypto.randomUUID(),stamp:Date.now()}
     s.put(out,[id,k])
    }
   }
   tx.oncomplete=()=>ok(out)
   tx.onabort=()=>fail(stale?Error('別の画面で更新されています。論文を開き直してください。'):tx.error||Error('空き容量を確認してください。'))
  })
  if(id===idKey()&&k!==undefined)artRecords.set(k,result);if(k!==undefined&&parent!==window)parent.postMessage({type:'folio-persist',id:id.slice(5)},location.origin)
  return result
 }finally{db.close()}
}
function editLink(k){
 if(!artURLs.has(k))return ''
 return '<button class="paintBtn editLink" onclick="editArt(\''+k+'\')">@pencil@ 図を編集</button>'
}
function pinButtons(pins){
 return pins.map((p,i)=>'<button class="figurePin" type="button" style="left:'+(p.x*100)+'%;top:'+(p.y*100)+'%" aria-label="解説 '+(i+1)+'" aria-pressed="false" onclick="openPin(this,'+i+')">'+(i+1)+'</button>').join('')
}
function openPin(b,i){
 const box=b.closest('.pinFrame'),p=artRecords.get(box.dataset.slot)?.pins?.[i],note=box.querySelector('.pinText')
 if(!p)return
 const show=b.getAttribute('aria-pressed')!=='true'
 for(const el of box.querySelectorAll('.figurePin'))el.setAttribute('aria-pressed',String(el===b&&show))
 note.hidden=!show;note.textContent=(i+1)+'　'+p.text
}
function pinView(k,img){
 const pins=artRecords.get(k)?.pins||[]
 if(!pins.length)return img
 return '<div class="pinFrame" data-slot="'+k+'"><div class="pinCanvas">'+img+pinButtons(pins)+'</div><div class="pinText" role="status" hidden></div></div>'
}
const editB64=blob=>new Promise((ok,fail)=>{
 const r=new FileReader()
 r.onload=()=>ok(r.result.split(',')[1]);r.onerror=()=>fail(Error('図を読み込めません。'));r.readAsDataURL(blob)
})
function regionPath(ctx,box,w,h){
 const x=box.x*w,y=box.y*h,a=box.w*w,b=box.h*h
 ctx.beginPath()
 if(box.oval)ctx.ellipse(x+a/2,y+b/2,a/2,b/2,0,0,2*Math.PI)
 else ctx.rect(x,y,a,b)
}
function toPng(c){return new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('画像を保存できません。')),'image/png'))}
async function clippedArt(source,output,box){
 const src=await createImageBitmap(source)
 try{
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
  const w=canvas.width=src.width,h=canvas.height=src.height
  if(output){
   const out=await createImageBitmap(output)
   try{
    if(!box)return output
    ctx.drawImage(src,0,0)
    regionPath(ctx,box,w,h);ctx.clip()
    ctx.drawImage(out,0,0,w,h)
   }finally{out.close()}
  }else{
   ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.globalCompositeOperation='destination-out'
   regionPath(ctx,box,w,h);ctx.fill()
  }
  return await toPng(canvas)
 }finally{src.close()}
}
function editArt(k){
 const id=idKey(),record=artRecords.get(k),url=artURLs.get(k),key=id+'/'+k
 if(!record||!url)return
 const past=record.history||[]
 const cached=editDrafts.get(key)
 const draft=cached&&cached.source===record?cached:{source:record,box:null,pins:(record.pins||[]).map(p=>({...p})),text:'',tool:'box',output:null}
 editDrafts.set(key,draft)
 popup('図を編集','<div class="figEdit">'+
 '<div class="editMain"><div class="editTools">'+
 '<button data-tool="box">@square-dashed@ 四角で囲む</button><button data-tool="oval">@circle-dashed@ 楕円で囲む</button><button data-tool="pin">@map-pin@ 解説ピン</button><button id="eraseBox">@eraser@ 選択解除</button></div>'+
 '<div class="editStage"><div id="editBoard"><img id="editImg" draggable="false" alt="編集中の図"><div id="editRegion" hidden></div><div id="editMarkers"></div></div></div>'+
 '<div class="editFooter"><span id="editTip"></span><button id="flipArt" hidden>@columns-2@ 修正前を表示</button></div></div>'+
 '<div class="editSide"><div id="editAI"><label for="editRequest">修正の指示</label><textarea maxlength="1800" rows="5" id="editRequest" placeholder="例　矢印を細くして、右側のラベルと重ならないように移動"></textarea>'+
 '<select aria-label="修正に使うモデル" id="editVia"><option value="codex">Codex（ChatGPT 契約）</option><option value="gpt-image-2.6-flare">GPT Image 2.6 Flare · API</option><option value="gpt-image-2.6-sunburst">GPT Image 2.6 Sunburst · API</option></select>'+
 '<input id="editKey" type="password" placeholder="OpenAI API キー" autocomplete="off" hidden><div class="tiny" id="editCost"></div><button id="revise" class="secondary">@wand-sparkles@ 修正案を作成</button></div>'+
 '<div id="editPins" hidden><b>解説ピン</b><p class="tiny">図をクリックして説明を追加。保存後は番号を押すと読めます。端末内だけに保存します。</p><div id="pinList"></div></div>'+
 '<div class="tiny" id="editState" role="status"></div><div id="editHistory"></div>'+
 '<div class="editCommit"><button id="editReset" class="secondary">破棄</button><button id="editSave" class="primary">図に反映</button></div></div></div>',true)
 const board=$('editBoard'),img=$('editImg'),box=$('editRegion'),tip=$('editTip'),state=$('editState'),request=$('editRequest'),via=$('editVia'),api=$('editKey'),save=$('editSave'),reset=$('editReset'),run=$('revise'),flip=$('flipArt'),tools=content.querySelectorAll('[data-tool]')
 let before=false,preview='',drag,active=-1
 const live=()=>board.isConnected&&modal.open&&id===idKey()
 const cleanup=()=>{if(draft.refresh===onRefresh)draft.refresh=null;if(preview)URL.revokeObjectURL(preview);preview='';observer.disconnect();modal.removeEventListener('close',cleanup)}
 const observer=new MutationObserver(()=>{if(!board.isConnected)cleanup()})
 observer.observe(content,{childList:true});modal.addEventListener('close',cleanup)
 request.value=draft.text;request.oninput=()=>draft.text=request.value
 if(apiSessionKey||envKey)api.placeholder='設定済み'
 via.onchange=()=>{
  api.hidden=via.value==='codex'
  $('editCost').textContent='元の図と範囲、指示をOpenAIに送信します。'+(api.hidden?'Codex の利用枠を使います。':credits.images(1,true))
 }
 via.onchange()
 if(past.length){
  const sel=document.createElement('select');sel.setAttribute('aria-label','過去の版')
  sel.add(new Option('以前の図を確認…',''))
  past.forEach((r,i)=>sel.add(new Option((i===past.length-1?'初版':i+1+' つ前')+(r.stamp?'　'+new Date(r.stamp).toLocaleString('ja-JP') :''),i)))
  $('editHistory').append(sel)
  sel.onchange=()=>{
   const item=past[Number(sel.value)]
   if(sel.value===''||draft.busy)return
   draft.output=item.blob;draft.range=item.range;draft.pins=(item.pins||[]).map(p=>({...p}));draft.box=null;before=false;draft.message='以前の版を表示中です。「図に反映」で復元します。';sel.value='';draw()
  }
 }
 function region(){
  const a=draft.box
  box.hidden=!a||before||draft.tool==='pin'
  if(a)Object.assign(box.style,{left:a.x*100+'%',top:a.y*100+'%',width:a.w*100+'%',height:a.h*100+'%',borderRadius:a.oval?'50%':'3px'})
 }
 function markers(){
  const layer=$('editMarkers');layer.replaceChildren()
  if(before)return
  draft.pins.forEach((p,i)=>{
   const dot=document.createElement('button')
   dot.className='figurePin';dot.textContent=i+1;dot.style.left=p.x*100+'%';dot.style.top=p.y*100+'%'
   dot.setAttribute('aria-pressed',String(i===active))
   dot.onclick=()=>{draft.tool='pin';active=i;draw();$('pinList').querySelectorAll('textarea')[i].focus()}
   layer.append(dot)
  })
 }
 function pins(){
  const list=$('pinList');list.replaceChildren()
  draft.pins.forEach((p,i)=>{
   const line=document.createElement('div'),input=document.createElement('textarea'),del=document.createElement('button')
   line.append(i+1,input,del);input.rows=2;input.placeholder='この位置の説明';input.value=p.text;input.maxLength=800
   input.oninput=()=>p.text=input.value
   input.onfocus=()=>{active=i;markers()}
   del.textContent='×';del.title='ピンを削除';del.onclick=()=>{draft.pins.splice(i,1);active=-1;draw()}
   list.append(line)
  })
 }
 function draw(){
  if(!live())return
  if(preview)URL.revokeObjectURL(preview)
  preview=draft.output?URL.createObjectURL(draft.output):''
  img.src=before?url:preview||url
  const pin=draft.tool==='pin',busy=!!draft.busy
  board.style.cursor=busy?'wait':before?'default':'crosshair'
  tools.forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.tool===draft.tool));b.disabled=busy})
  $('editAI').hidden=pin;$('editPins').hidden=!pin
  $('eraseBox').disabled=!draft.box||busy||pin
  tip.textContent=before?'反映前の図':pin?'図をクリックしてピンを置く':draft.box?'選択範囲だけを修正します':'ドラッグで範囲を指定。選択なしなら図全体を修正します。'
  flip.hidden=!draft.output;flip.innerHTML=before?'修正案を表示':'@columns-2@ 修正前を表示'
  save.disabled=reset.disabled=request.disabled=via.disabled=api.disabled=busy
  if($('editHistory').firstChild)$('editHistory').firstChild.disabled=busy
  run.innerHTML=busy?'修正を停止':draft.output?'@wand-sparkles@ さらに修正':'@wand-sparkles@ 修正案を作成'
  state.textContent=busy?'修正案を作成中…':draft.message||''
  region();markers();pins()
 }
 tools.forEach(b=>b.onclick=()=>{before=false;draft.tool=b.dataset.tool;draw()})
 flip.onclick=()=>{before=!before;draw()}
 $('eraseBox').onclick=()=>{draft.box=null;draw()}
 function point(e){
  const r=board.getBoundingClientRect(),bound=v=>Math.max(0,Math.min(1,v))
  return {x:bound((e.clientX-r.left)/r.width),y:bound((e.clientY-r.top)/r.height)}
 }
 board.onpointerdown=e=>{
  if(draft.busy||before||e.target.closest('button')||!e.isPrimary||e.button!==0)return
  e.preventDefault()
  if(draft.tool==='pin'){
   if(draft.pins.length>=24){state.textContent='ピンは24個までです。';return}
   draft.pins.push({...point(e),text:''});active=draft.pins.length-1;draw();$('pinList').querySelector('div:last-child textarea').focus();return
  }
  drag={...point(e),id:e.pointerId,old:draft.box}
  board.setPointerCapture(e.pointerId)
 }
 board.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return
  const p=point(e)
  draft.box={x:Math.min(p.x,drag.x),y:Math.min(p.y,drag.y),w:Math.abs(p.x-drag.x),h:Math.abs(p.y-drag.y),oval:draft.tool==='oval'}
  region()
 }
 board.onpointerup=board.onpointercancel=e=>{
  if(drag?.id!==e.pointerId)return
  if(e.type==='pointercancel'||!draft.box||draft.box.w<.01||draft.box.h<.01)draft.box=drag.old
  drag=null;draw()
 }
 reset.onclick=()=>{editDrafts.delete(key);editArt(k)}
 save.onclick=async()=>{
  if(draft.busy)return
  if(draft.pins.some(p=>!p.text.trim())){state.textContent='空のピンに説明を入れるか削除してください。';return}
  if(!draft.output&&JSON.stringify(draft.pins)===JSON.stringify(record.pins||[])){state.textContent='修正案を作成するか、ピンを追加してください。';return}
  save.disabled=true;run.disabled=true;reset.disabled=true
  try{
   const saved=await artworkIO(id,k,draft.output||record.blob,draft.range??record.range,{pins:draft.pins,expected:record.rev})
   editDrafts.delete(key)
   if(id===idKey()){placePainting(k,saved.blob,true,saved.range);if(live())seeArt(k)}
  }catch(e){save.disabled=false;run.disabled=false;reset.disabled=false;state.textContent=e.message}
 }
 run.onclick=async()=>{
  if(draft.busy){draft.busy.abort();return}
  if(imp.drawingBlocked()){state.textContent='他の文書処理を停止するか、終了を待ってください。';return}
  if(!request.value.trim()){request.focus();state.textContent='直したい内容を入力してください。';return}
  const cx=via.value==='codex',credential=cx?'':api.value.trim()||apiSessionKey
  if(!cx&&(!credential&&!envKey||keyProblem(credential))){state.textContent='APIキーを確認してください。';return}
  if(!cx&&(!confirm(credits.images(1,true)+'\n元の図と指示を送信しますか？')||!await credits.setup()))return
  if(imp.drawingBlocked())return
  const ctrl=artJob=draft.busy=new AbortController(),signal=ctrl.signal
  imp.refresh()
  const track=jobs.add('studio','図の修正',cx?'Codex 画像編集':via.value)
  before=false;draw()
  try{
   const source=draft.output||record.blob,a=draft.box
   const area=a?('画像の左上を原点とし、左端 '+(100*a.x).toFixed(2)+'%、上端 '+(100*a.y).toFixed(2)+'%、幅 '+(100*a.w).toFixed(2)+'%、高さ '+(100*a.h).toFixed(2)+'% の'+(a.oval?'矩形に内接する楕円':'矩形')+'内だけを変更。境界を描かない。'):'対象は図全体。'
   const prompt='添付図を修正する。元の寸法、構図と位置関係、指示外の文字、数値と科学的意味を維持し、データや出典を新たに創作しない。'+area+'\n修正指示\n'+draft.text.trim()
   const body={provider:cx?'codex':'openai',prompt,source:await editB64(source)}
   if(!cx){
    body.apiKey=credential;body.imageModel=via.value
    if(a)body.mask=await editB64(await clippedArt(source,null,a))
   }
   const res=await credits.send('/edit-art',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal})
   const r=await res.json()
   if(!res.ok||!r.image)throw Error(r.error||'修正案を取得できません。')
   const output=await clippedArt(source,new Blob([bytesOf(r.image)],{type:'image/png'}),a)
   signal.throwIfAborted()
   draft.output=output;draft.box=null;draft.text='';request.value=''
   draft.message='修正案です。位置や数値を比較してから反映してください。';track(null,'完了')
  }catch(e){draft.message=signal.aborted?'修正を停止しました。':e.message;track(null,signal.aborted?'停止':'エラー')}
  finally{draft.busy=artJob=null;imp.refresh();draft.refresh?.();if(!draft.refresh&&id===idKey()&&!modal.open&&draft.output&&!signal.aborted)editArt(k)}
 }
 function onRefresh(){if(live()){request.value=draft.text;draw()}}
 draft.refresh=onRefresh
 draw()
}

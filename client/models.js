const gpuChoices=[]
const translationOnly=id=>!!localCatalog.find(m=>m.id===id)?.translationOnly
function batchLimit(id=chosenModel){
 if(translationOnly(id))return 1
 const n=get('folio.batch.'+id,5)
 return [1,3,5].includes(n)?n:5
}
const isGPUModel=id=>gpuChoices.some(([key])=>key===id)
const localChoices=[...localCatalog.map(({id,name})=>[id,name]),...gpuChoices]
const apiChoices=[['gpt-6-luna','GPT-6 Luna'],['gpt-6.1-terra','GPT-6.1 Terra'],['gpt-6.2-sol','GPT-6.2 Sol'],['gpt-6.3-astra','GPT-6.3 Astra'],['gpt-5.4-mini','GPT-5.4 mini']]
let codexState='checking',codexModels=[],codexPref=get('folio.codexPrefs',{})
const effortLabels={none:'なし',minimal:'最小',low:'低',medium:'標準',high:'高',xhigh:'非常に高い',max:'最大',ultra:'ウルトラ'}
function codexTitle(codexPref=defaultCodex()){
  const m=codexModels.find(x=>x.id===codexPref?.model)
  return m?'Codex · '+m.name+' · '+effortLabels[codexPref.effort]:'Codex（自動）'
}
let chosenModel='',apiSessionKey='',envKey=false,installedModels=[],deviceGPU=''
const offline=location.protocol==='file:'
const isLocalModel=(id=chosenModel)=>id===''||localChoices.some(([key])=>key===id)
const modelTitle=(id=chosenModel)=>[...localChoices,['codex',codexTitle()],...apiChoices].find(([key])=>key===id)?.[1]||id
const currentModelTitle=()=>isLocalModel()&&!installedModels.includes(chosenModel)?'未選択':modelTitle()
const reservedModel=id=>/^(?:other|local|sci|bio|gpu|qwen(?:3)?)(?:$|[.\s:_-])/i.test(id)
let questionOverride=null
const defaultCodex=()=>codexPref
const questionChoice=()=>questionOverride?.id||(translationOnly(chosenModel)?'':chosenModel)
const questionParams=()=>questionOverride?.params||modelParams()
const questionTitle=()=>questionOverride?.title||(translationOnly(chosenModel)?'質問モデルを選択':currentModelTitle())
function modelParams(){
  if(!chosenModel)throw Error('モデルを選択してください。')
  // The local endpoints never need credentials, even after using a cloud model.
  if(chosenModel==='codex')return {provider:'codex',model:codexPref?.model,effort:codexPref?.effort}
  if(chosenModel==='local')return {}
  if(isLocalModel())return {provider:'local',model:chosenModel}
  if(reservedModel(chosenModel))throw Error('ローカルモデルは一覧から選択してください。')
  return {provider:'openai',model:chosenModel,apiKey:apiSessionKey}
}
function modelControl(label,lock='',id='translationModel'){
  const server=isGPUModel(chosenModel),local=isLocalModel()
  const route=server?'サーバー':local?'ローカル':chosenModel==='codex'?'ChatGPT 契約':'OpenAI API'
  const icon=server?'@server@':local?'@cpu@':'@cloud@'
  const name=esc(currentModelTitle())
  return '<div class="toolModel"><span>'+label+'</span><button type="button" id="'+id+'" class="jobModel" title="'+label+'を変更" aria-haspopup="dialog" onclick="modelSettings()"'+lock+'>'+icon+'<b>'+name+'</b><small>'+route+'</small>@chevron-down@</button></div>'
}
function modelIndicator(){
  const cloud=!isLocalModel(questionChoice()),name=questionTitle()
  const label=name+' · '+(cloud?'クラウド':isGPUModel(questionChoice())?'サーバー':'ローカル')
  $('modelLabel').textContent=label+'  ⌄'
  $('modelLabel').title=label+'　モデルを変更'
  $('activeModel').textContent=currentModelTitle()
  $('activeModel').title='翻訳・箇条書き　'+currentModelTitle()
  $('aiOpen').classList.toggle('cloud',cloud)
  $('aiOpen').title=name+' で解説（右クリック / Alt＋Enter）'
  $('aiOpen').lastElementChild.textContent='AI先生・質問'
  if($('job'))$('job').innerHTML=jobHTML()
  if($('obBar'))outline.refresh()
  if($('jobs')&&!$('jobs').hidden)jobs.draw()
  modelSetup.draw()
}
function keyProblem(s){
  if(!s)return ''
  if(/^key_/i.test(s))return 'Tracking ID が入力されています。作成時に表示されたシークレットキーの全文を貼り付けてください。'
  if(/…|\.{2,}|\*{2,}|•{2,}/.test(s))return '一覧の省略表示は使えません。作成時にコピーしたキーの全文が必要です。'
  if(!/^sk-[!-~]{8,2045}$/.test(s))return 'sk- で始まるシークレットキーの全文を確認してください。'
  return ''
}
async function allowModel(task){
  if(modelSetup.busy()){modelSetup.open();return false}
  if(task==='ask'){
    const id=questionChoice()
    if(isLocalModel(id)?installedModels.includes(id):id==='codex'||questionParams().apiKey||envKey)return true
    modelSettings(null,true);return false
  }
  if(isLocalModel()){
    if(task==='outline'&&translationOnly(chosenModel)){modelSettings();return false}
    if(installedModels.includes(chosenModel))return true
    modelSettings()
    return false
  }
  if(chosenModel==='codex')return true
  if(reservedModel(chosenModel)||(!apiSessionKey&&!envKey)){modelSettings();return false}
  return true
}
function modelSettings(afterApply,askOnly=false){
  const generalOnly=askOnly||outline.enabled()
  const saved=askOnly&&questionOverride
  const selectedPref=saved?.id==='codex'?saved.params:codexPref
  const existingKey=askOnly?(saved?saved.params.apiKey||'':apiSessionKey):apiSessionKey
  if(offline)return
  popup(askOnly?'質問用モデル':'AIモデル','<div class="modelForm modelSettings">'+
    (askOnly&&!translationOnly(chosenModel)?'<button id="followDoc" class="smallAction">翻訳モデルに合わせる</button>':'')+
    '<label>'+(askOnly?'質問に使うモデル':generalOnly?'箇条書きに使うモデル':'翻訳モデル')+'<select id="modelPick" aria-describedby="scope"></select></label>'+
    (askOnly?'':'<label>一度に翻訳する区分数<select id="batchSize"><option value="5">最大5区分</option><option value="3">最大3区分</option><option value="1">1区分ずつ</option></select></label>')+
    '<div id="codexFields" hidden><label>Codex モデル<select id="cxModel"></select></label><label>推論レベル<select id="cxEffort"></select></label></div>'+
    '<div id="scope" aria-live="polite"></div>'+
    '<div id="cloudFields" hidden><label>OpenAI API キー<input type="password" id="sessionKey" autocomplete="off" spellcheck="false" maxlength="512"></label>'+
    '<div class="tiny" id="keyHelp"></div>'+credits.banner()+'</div>'+
    '<ul class="toolNotices" id="modelHelp"></ul><div id="modelFolder" hidden></div><button id="modelDownloadLink">@download@ ローカルモデルの設定</button>'+
    '<div id="modelProblem" role="alert"></div>'+
    '<div class="row"><button id="forgetKey" class="smallAction" hidden>入力したキーを消してローカルに戻す</button><button class="primary" id="applyModel">適用</button></div></div>')
  const pick=$('modelPick'),field=$('sessionKey'),msg=$('modelProblem'),scope=$('scope')
  const applyButton=$('applyModel')
  $('modelDownloadLink').onclick=()=>modelSetup.open({askOnly,generalOnly,afterApply})
  const cm=$('cxModel'),ce=$('cxEffort')
  function levels(preferred){
    const entry=codexModels.find(m=>m.id===cm.value)
    ce.replaceChildren()
    if(!entry)return
    for(const l of entry.levels)ce.add(new Option(effortLabels[l]+'（'+l+'）',l))
    ce.value=[preferred,entry.standard,entry.levels[0]].find(v=>entry.levels.includes(v))
  }
  cm.onchange=()=>levels(ce.value)
  function sync(){
    $('codexFields').hidden=pick.value!=='codex'||!codexModels.length
    const id=pick.value,local=isLocalModel(id),available=installedModels.includes(id)
    $('cloudFields').hidden=local||id==='codex'
    $('forgetKey').hidden=askOnly||!apiSessionKey
    const sent=askOnly?'質問・選択文・関連箇所・会話履歴を送信':'翻訳・箇条書きの対象文を送信'
    const hints=[]
    if(local||id==='codex')field.value=''
    if(id==='codex'){
      scope.innerHTML='<b>@cloud@ ChatGPT 契約の Codex<span>APIキー不要</span></b>'
      hints.push(sent)
      if(codexState!=='ready')hints.push(({checking:'ログイン確認中…',login:'Codex で ChatGPT にログインしてください。',missing:'Codex CLI が必要です。'})[codexState]||'ログインを確認してください。')
      else if(!codexModels.length)hints.push('モデルは自動選択')
    }else if(local){
      scope.innerHTML=available?'<b>@shield-check@ この端末で処理<span>'+(translationOnly(id)?'翻訳専用':'APIキー不要')+'</span></b>':'<b>下の「ローカルモデルの設定」から導入できます。</b>'
      if(available)hints.push(localCatalog.find(m=>m.id===id).description)
      if(generalOnly&&translationOnly(chosenModel))hints.push('質問・箇条書きには汎用モデルを選択してください。')
    }else{
      scope.innerHTML='<b>@cloud@ OpenAI API<span>付与クレジット</span></b>'
      hints.push(sent,credits.rateLabel(id),'利用上限は再読み込みでリセット')
    }
    if(!askOnly&&!questionOverride&&!local)hints.push('質問時は選択文・関連箇所・会話履歴も送信')
    $('modelHelp').innerHTML=hints.map(t=>'<li>'+esc(t)+'</li>').join('')
    applyButton.textContent=id==='codex'?'Codex を使う':local?'適用':'API 予算を確認して使う'
    applyButton.disabled=id==='codex'?codexState!=='ready':local&&!available
    modelSetup.drawFolder()
    msg.textContent=''
  }
  function options(){
    const previous=pick.value||saved?.id||chosenModel
    cm.replaceChildren()
    for(const m of codexModels)cm.add(new Option(m.name,m.id))
    if(codexModels.length)cm.value=selectedPref.model
    levels(selectedPref?.effort)
    const allowed=installedModels.filter(id=>!generalOnly||!translationOnly(id))
    const local=localChoices.filter(([id])=>allowed.includes(id)).map(([id,n])=>'<option value="'+id+'">'+n+(translationOnly(id)?'（翻訳専用）':id==='bio'?'（実験用）':'')+'</option>').join('')
    const cloud=apiChoices.map(([id,n])=>'<option value="'+id+'">'+n+'</option>').join('')
    pick.innerHTML='<optgroup label="ローカル　·　この端末">'+(local||'<option value="local" disabled>利用できるモデルなし</option>')+'</optgroup>'+
      '<optgroup label="ChatGPT 契約"><option value="codex">Codex（ChatGPT契約）</option></optgroup>'+
      '<optgroup label="OpenAI API　·　付与クレジット">'+cloud+'</optgroup>'
    pick.value=isLocalModel(previous)?(allowed.includes(previous)?previous:allowed[0]||'local'):
      previous==='codex'||apiChoices.some(([id])=>id===previous)?previous:'local'
    field.placeholder=existingKey?'入力済み · 変更するときだけ入力':envKey?'環境変数から取得済み':'sk-…'
    $('keyHelp').textContent=envKey?'環境変数のキーを利用可能':'発行時のキー全文を入力 · 再読み込みで消去'
    sync()
  }
  pick.addEventListener('capabilities',options)
  function showSize(){
    if(askOnly)return
    $('batchSize').value=String(batchLimit(pick.value))
    $('batchSize').disabled=translationOnly(pick.value)
  }
  pick.onchange=()=>{showSize();sync()}
  options()
  showSize()
  modelSetup.refresh()
  function blocked(){
    if(modelSetup.busy()){msg.textContent='モデルの準備が終わってから切り替えてください。';return true}
    if(!askOnly&&imp.busy()){msg.textContent='読み込み完了後、または翻訳・箇条書きの一時停止後に切り替えてください。';return true}
    if(pending&&(askOnly||!questionOverride)){msg.textContent='回答が終わるか、生成を停止してから切り替えてください。';return true}
    return false
  }
  if($('followDoc'))$('followDoc').onclick=()=>{if(!blocked()){questionOverride=null;modelIndicator();modal.close()}}
  $('forgetKey').onclick=()=>{
    if(blocked())return
    apiSessionKey='';field.value='';chosenModel='';modelIndicator();modal.close();if(typeof afterApply==='function')afterApply()
  }
  applyButton.onclick=async()=>{
    if(blocked())return
    const v=pick.value
    if(v==='codex'){
      if(pick.value!=='codex'||codexState!=='ready'){msg.textContent='一覧から Codex を選択してください。';return}
      if(!askOnly){
        codexPref=cm.value?{model:cm.value,effort:ce.value}:{}
        store('folio.codexPrefs',codexPref)
        apiSessionKey=''
      }
    }else if(isLocalModel(v)){
      if(!installedModels.includes(v)){msg.textContent='このモデルは利用できません。';return}
      const ctrl=new AbortController()
      const cancel=()=>ctrl.abort()
      const form=pick.closest('.modelForm')
      const stop=document.createElement('button')
      stop.textContent='起動を停止'
      stop.className='secondary'
      stop.onclick=cancel
      form.after(stop)
      modal.addEventListener('close',cancel,{once:true})
      form.inert=true
      applyButton.textContent='起動中…'
      try{
        await modelSetup.prepare(v,false,false,ctrl.signal)
        if(ctrl.signal.aborted||!pick.isConnected||blocked())return
      }catch(e){
        msg.textContent=ctrl.signal.aborted?'起動を停止しました。':e.message
        return
      }finally{
        form.inert=false
        stop.remove()
        applyButton.textContent='適用'
        modal.removeEventListener('close',cancel)
      }
    }else{
      const k=field.value.trim()
      if(!apiChoices.some(([id])=>id===v)){msg.textContent='一覧から選択してください。';pick.focus();return}
      if(keyProblem(k)){msg.textContent=keyProblem(k);field.focus();return}
      if(!k&&!existingKey&&!envKey){msg.textContent='クラウドの利用には OpenAI API キーが必要です。';field.focus();return}
      if(!Object.hasOwn(folioRates,v)){msg.textContent='単価が確認できる一覧のモデルを選択してください。Codex は ChatGPT 契約から利用できます。';return}
      if(!await credits.setup()||blocked())return
      if(k&&!askOnly)apiSessionKey=k
    }
    if(askOnly){
      const params=v==='codex'?{provider:'codex',model:cm.value||undefined,effort:ce.value||undefined}:isLocalModel(v)?{provider:'local',model:v}:{provider:'openai',model:v,apiKey:field.value.trim()||existingKey}
      questionOverride={id:v,params,title:v==='codex'?codexTitle(params):modelTitle(v)}
    }else{chosenModel=v;if(isLocalModel(v)&&!isGPUModel(v))store('folio.studyLocalModel',v);store('folio.batch.'+v,Number($('batchSize').value))}
    field.value='';modelIndicator();modal.close();if(typeof afterApply==='function')afterApply()
  }
}
let capabilitiesRequest=0
async function initModels(){
  const request=++capabilitiesRequest
  modelIndicator()
  if(offline)return
  try{
    const response=await fetch('/capabilities',{cache:'no-store'})
    if(!response.ok)return
    const c=await response.json()
    codexState=c.codex||'missing'
    codexModels=c.codexModels||[]
    const entry=codexModels.find(m=>m.id===codexPref?.model)||codexModels[0]
    codexPref=entry?{model:entry.id,effort:[codexPref?.effort,entry.standard,entry.levels[0]].find(v=>entry.levels.includes(v))}:{}
    envKey=c.envKey===true
    deviceGPU=typeof c.gpu==='string'?c.gpu.trim().slice(0,80):''
    if(request===capabilitiesRequest&&Array.isArray(c.localModels)){
      installedModels=localChoices.map(([id])=>id).filter(id=>c.localModels.includes(id))
      if(isLocalModel()&&!installedModels.includes(chosenModel)){
        const saved=get('folio.studyLocalModel','')
        chosenModel=installedModels.includes(saved)?saved:installedModels.includes('local')?'local':''
      }
    }
  }catch{codexState='missing'}
  modelIndicator()
  $('modelPick')?.dispatchEvent(new Event('capabilities'))
  if($('modelPick'))$('modelPick').onchange()
}

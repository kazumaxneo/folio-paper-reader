// The local server reports which engines are available on this device.
const localChoices=[['local','Qwen3 4B'],['sci','sci-llm-jp 8B'],['bio','Bio-posttrain 4B']]
let installedModels=[],chosenModel=''
const isLocalModel=id=>localChoices.some(entry=>entry[0]===id)
const modelTitle=(id=chosenModel)=>localChoices.find(entry=>entry[0]===id)?.[1]||'未設定'
const currentModelTitle=()=>modelTitle()
function modelParams(){
  if(!installedModels.includes(chosenModel))throw Error('モデルを選択してください。')
  return {provider:'local',model:chosenModel}
}
async function allowModel(){
  if(installedModels.includes(chosenModel))return true
  await modelSettings()
  return false
}
async function initModels(){
  try{
    const data=await (await fetch('/capabilities',{cache:'no-store'})).json()
    installedModels=localChoices.filter(([id])=>data.localModels.includes(id)).map(([id])=>id)
  }catch{installedModels=[]}
  if(!installedModels.includes(chosenModel))chosenModel=installedModels[0]||''
  $('activeModel').textContent=modelTitle()
  $('modelLabel').textContent=modelTitle()+' · ローカル  ⌄'
  if($('job'))$('job').innerHTML=jobHTML()
}
async function modelSettings(){
  await initModels()
  const opts=localChoices.filter(([id])=>installedModels.includes(id)).map(([id,n])=>'<option value="'+id+'">'+n+(id==='bio'?'（実験用）':'')+'</option>').join('')
  const tip='質問と翻訳は、この端末の llama-server で処理します。'
  const msg='モデルが見つかりません。README の手順で llama-server とモデルを準備してください。'
  popup('ローカルAI','<div class="modelForm">'+(opts?'<label>モデル<select id="modelPick">'+opts+'</select></label>':'<p>'+msg+'</p>')+'<div class="tiny">'+tip+'</div><div id="modelProblem" role="alert"></div><div class="row"><button class="secondary" onclick="modelSettings()">再確認</button><button class="primary" id="applyModel">'+(opts?'適用':'閉じる')+'</button></div></div>')
  if(opts)$('modelPick').value=chosenModel
  $('applyModel').onclick=()=>{
    if(opts){
      if(pending||imp.busy()){$('modelProblem').textContent='処理中です。終了または一時停止してから切り替えてください。';return}
      chosenModel=$('modelPick').value
      initModels()
    }
    modal.close()
  }
}

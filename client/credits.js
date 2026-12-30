const credits=(()=>{
 let token='',remaining=0,limit=0,opening
 const usd=x=>'$'+(Math.ceil(x*1000)/1000).toFixed(3)
 const grant='https://platform.openai.com/settings/organization/billing/credit-grants'
 const link='<a href="'+grant+'" target="_blank" rel="noopener noreferrer">API の付与残高を確認 ↗</a>'
 const rateLabel=id=>Object.hasOwn(folioRates,id)?'100万トークンあたり入力 $'+folioRates[id][0]+'、出力 $'+folioRates[id][1]+'（標準）':'単価未確認のため API 送信不可'
 function estimate(id,texts,calls){
   return estimateSize(id,new TextEncoder().encode(texts.join('\n')).length,texts.length,calls)
 }
 function estimateSize(id,bytes,count,calls){
   if(!Object.hasOwn(folioRates,id))return '単価が未登録のため実行できません。'
   if(!count)return ''
   const [a,b]=folioRates[id]
   const low=(a*(bytes/3.6+calls*450)+b*(bytes*.35+calls*160))/1e6
   const high=(a*(bytes/1.6+calls*1000)+b*(bytes*1.1+calls*1100))/1e6
   return 'API 概算 '+usd(low)+'〜'+usd(high)+'（'+count+' 区分・再試行を除く）。出力量と推論で変動します。'
 }
 const images=(n,edit=false)=>'画像 API '+n+' 枚の概算 '+usd(n*(edit?.20:.12))+' 前後。中品質、入力と出力により変動します。'
 function state(){
   return token?'Folio の残り予算 '+usd(remaining/1e6)+' ／ '+usd(limit/1e6):'API 予算は未設定です。'
 }
 function render(){
   const btn=$('apiMeter')
   if(btn){btn.hidden=!token;btn.textContent='API 予算　'+usd(remaining/1e6)+' 残り'}
   const label=$('creditStatus')
   if(label)label.textContent=state()
 }
 async function session(action,cents=0){
   const r=await fetch('/api-budget',{method:'POST',headers:{'x-folio-action':action,'x-folio-budget':token,'x-folio-cents':String(cents)}})
   const data=await r.json()
   if(!r.ok)throw Error(data.error||'予算を確認できません。')
   if(data.key)token=data.key
   remaining=data.remaining;limit=data.limit
   if(action==='end')token=''
   render()
 }
 function init(){
   const btn=document.createElement('button')
   btn.hidden=true;btn.id='apiMeter';btn.className='nav'
   btn.onclick=()=>{
     if(imp.busy()||pending||imp.artBusy()){alert(state()+'\nAPI 利用を終了するには先に進行中の処理を停止してください。');return}
     setup(true)
   }
   $('modelButton').after(btn)
 }
 function setup(inspect=false){
   if(opening)return opening
   if(token&&!inspect)return Promise.resolve(true)
   const dlg=document.createElement('dialog')
   dlg.id='grantDialog'
   dlg.setAttribute('aria-label','OpenAI API の予算')
   dlg.innerHTML='<div class="grantBody"><div class="kicker">@wallet@ OpenAI API</div><h3>付与クレジットで利用</h3><p>'+link+'</p>'+
    (token?'<b id="balanceView">'+state()+'</b>':'<label class="capRow">この画面の利用上限（USD）<input id="grantUSD" type="number" min=".01" max="100" step=".01" value="1.00"></label><label class="grantOK"><input type="checkbox" id="grantOK">連携した組織のキーを使い、ほかの利用分を引いても上限以上の無料残高があり、有料残高・自動チャージはないことを確認しました。</label>')+
    '<p class="tiny">翻訳・箇条書き・質問・作図の合計です。この画面で最長2時間有効です。別のタブやアプリとは共有されません。実際の付与残高とは同期しません。</p>'+
    '<p class="tiny">送信前に出力上限を含む概算を確保します。単価変更などで差が出る場合があります。通信が途切れた場合は予約額を差し引きます。</p>'+
    '<div id="grantError" role="alert"></div><div class="row"><button id="grantBack" class="secondary">'+(token?'閉じる':'キャンセル')+'</button><button id="grantStart" class="primary">'+(token?'API 利用を終了':'上限を設定')+'</button></div></div>'
   document.body.append(dlg)
   opening=new Promise(resolve=>{
    let approved=false
    dlg.onclose=()=>{dlg.remove();opening=null;resolve(approved)}
    $('grantBack').onclick=()=>dlg.close()
    $('grantStart').onclick=async()=>{
      const btn=$('grantStart'),num=$('grantUSD')
      if(num&&(!num.checkValidity()||!num.value||!$('grantOK').checked)){$('grantError').textContent='上限額を入力し、残高の確認にチェックを付けてください。';return}
      btn.disabled=true
      try{
       if(token){await session('end');apiSessionKey='';if(questionOverride?.params?.provider==='openai')questionOverride=null;if(!isLocalModel()&&chosenModel!=='codex')chosenModel=installedModels[0]||'local';modelIndicator()}
       else{await session('start',Math.round(Number(num.value)*100));approved=true}
       dlg.close()
      }catch(e){if(dlg.open)$('grantError').textContent=e.message;btn.disabled=false}
    }
    dlg.showModal()
   })
   return opening
 }
 async function send(url,options){
   const body=JSON.parse(options.body)
   if(body.provider!=='openai')return fetch(url,options)
   if(!await setup())throw Error('API への送信をキャンセルしました。')
   options.signal?.throwIfAborted()
   const active=token
   try{return await fetch(url,{...options,headers:{...options.headers,'x-folio-budget':active}})}
   finally{if(token===active)await session('read').catch(()=>{token='';render()})}
 }
 const banner=()=>'<div class="grantInfo"><span id="creditStatus">'+state()+'</span>　'+link+'</div>'
 return {init,setup,estimate,estimateSize,images,send,state,banner,rateLabel}
})()

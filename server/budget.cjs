'use strict'
const rates=require('./pricing.cjs'),{randomUUID}=require('node:crypto')
const sessions=new Map()
const view=s=>({limit:s.limit,remaining:Math.max(0,s.left),pending:s.pending})
function session(req,json){
 const action=req.headers['x-folio-action'],id=req.headers['x-folio-budget']
 for(const [k,s] of sessions)if(s.expires<=Date.now()&&!s.pending)sessions.delete(k)
 if(action==='start'){
   const cents=Number(req.headers['x-folio-cents'])
   if(!Number.isInteger(cents)||cents<1||cents>10000||sessions.size>=64)return json(400,{error:'上限は $0.01〜$100.00 の範囲で指定してください。'})
   const key=randomUUID(),limit=cents*10000,s={limit,left:limit,pending:0,expires:Date.now()+7200000}
   sessions.set(key,s)
   return json(200,{...view(s),key})
 }
 const s=sessions.get(id)
 if(!s)return json(403,{error:'API 予算の有効期限が切れました。残高を確認してください。'})
 if(action==='end')sessions.delete(id)
 return json(200,view(s))
}
// Reserve synchronously across document, question and illustration requests.
// Never count unconfirmed responses, cancellations or malformed usage as free.
function reserve(id,model,body,isImage){
 const s=sessions.get(id)
 if(!s||s.expires<=Date.now())throw Error('API の予算を設定してください。期限切れの場合は画面を再読み込みしてください。')
 if(!isImage&&!Object.hasOwn(rates,model))throw Error('単価未確認のモデルや Codex は API で利用できません。')
 const [input,output]=isImage?[8,30]:rates[model]
 const text=isImage?(body instanceof FormData?body.get('prompt'):body.prompt):body.instructions+'\n'+body.input
 const bytes=Buffer.byteLength(text,'utf8')+512
 const hold=Math.ceil(isImage?bytes*5+(body instanceof FormData?500000:300000):bytes*input+body.max_output_tokens*output)
 if(hold>s.left)throw Error('Folio の API 予算が不足しています。次の通信は行いません。残り $'+(s.left/1e6).toFixed(3)+'、必要な予約額 $'+(hold/1e6).toFixed(3)+'。')
 s.left-=hold;s.pending++
 let settled=false
 return usage=>{
   if(settled)return
   settled=true;s.pending--
   if(!usage||![usage.input_tokens,usage.output_tokens].every(v=>Number.isSafeInteger(v)&&v>=0)||usage.input_tokens+usage.output_tokens===0)return
   const amount=Math.ceil(input*usage.input_tokens+output*usage.output_tokens)
   s.left=Math.max(0,s.left+hold-amount)
 }
}
module.exports={session,reserve}

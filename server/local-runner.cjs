'use strict'
// This module owns one llama-server process. It has no network destination
// beyond loopback and accepts model IDs, never filesystem paths, from clients.
const fs=require('node:fs')
const path=require('node:path')
const net=require('node:net')
const {spawn}=require('node:child_process')
const {randomBytes}=require('node:crypto')
const cwd=path.resolve(__dirname,'../engine')
const accel=path.join(cwd,'cuda')
const host='127.0.0.1'
const win=process.platform==='win32'
const {manager,detect}=require('./model-store.cjs')
const executable=win?'llama-server.exe':'llama-server'
function findExecutable() {
  for (const dir of [cwd,...(process.env.PATH || '').split(path.delimiter),...(win?[accel]:[])]) {
    if (!path.isAbsolute(dir)) continue
    const file = path.join(dir, executable)
    try {
      fs.accessSync(file, fs.constants.X_OK)
      if (fs.statSync(file).isFile()) return file
    } catch { /* Continue searching the system path. */ }
  }
}

const store=manager(cwd,findExecutable)
const files=store.files
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
let live=null,closing=Promise.resolve(),closed=false
function available(id){return !!findExecutable()&&store.ready(id)}
async function hardware(){
  if(!win)return null
  const command=fs.existsSync(path.join(accel,executable))?path.join(accel,executable):findExecutable()
  if(!command)return null
  const card=await detect()
  if(card?.kind!=='cuda')return null
  return {...card,command,free:Math.min(card.free,store.limit(card))}
}
async function capabilities(){
  const [card,local]=await Promise.all([hardware(),findExecutable()?store.list():[]])
  return {localModels:local,gpu:card?.name||'',freeMiB:card?.free,
    active:live?.ready?{model:live.model,device:live.device,layers:live.actual||live.layers}:null}
}
function freePort(){
  return new Promise((resolve,reject)=>{
    const probe=net.createServer()
    probe.once('error',reject)
    probe.listen(0,host,()=>{const port=probe.address().port;probe.close(()=>resolve(port))})
  })
}
function unload(){
  if(!live)return closing
  const old=live
  live=null
  old.child.kill()
  closing=old.exited.then(()=>sleep(200))
  return closing
}
function budget(id,card){
  if(!card)return 0
  // Q8 KV cache, 8k context. Reserve memory for the desktop and CUDA workspaces.
  const free=Math.min(card.total,card.free)
  const n=id==='sci'?Math.floor((free-1300)/195):Math.floor((free-1300)/91)
  const cap=id==='sci'?33:37
  return Math.max(0,Math.min(n,cap))
}
async function launch(id,signal,card,layers){
  const port=await freePort()
  signal.throwIfAborted()
  if(closed)throw Error('Folio は終了中です。')
  const auth=randomBytes(32).toString('hex')
  const headers={'Content-Type':'application/json',Authorization:'Bearer '+auth}
  const url='http://'+host+':'+port
  const gpu=win&&layers>0
  const command=gpu?card.command:findExecutable()
  if(!command)throw Error('llama-server をインストールして再起動してください。')
  const args=['--host',host,'--port',String(port),'-m',path.join(cwd,files[id]),'-c','8192','-np','1','-t','8',
    '--reasoning',id==='sci'?'on':'off','--no-webui','--no-slots','-b','512','-ub','128','-lv','4']
  if(gpu)args.push('--device','CUDA0','-ngl',String(layers),'-fit','off','-fa','on','-ctk','q8_0','-ctv','q8_0')
  else if(win)args.push('-ngl','0')
  const child=spawn(command,args,{cwd,windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{SystemRoot:process.env.SystemRoot,PATH:process.env.PATH,TEMP:process.env.TEMP,HOME:process.env.HOME,
     TMPDIR:process.env.TMPDIR,LLAMA_API_KEY:auth,...(gpu?{CUDA_VISIBLE_DEVICES:card.index}:{})}})
  const handle=live={model:id,url,headers,child,device:gpu?'CUDA':win?'CPU':'自動',layers,actual:0,ready:false}
  handle.exited=new Promise(resolve=>{
    const died=()=>{if(live===handle)live=null;resolve()}
    child.once('error',died);child.once('exit',died)
  })
  child.stderr.setEncoding('utf8')
  child.stderr.on('data',s=>{
    // Do not save prompts or model output. Only read the hardware summary.
    if(handle.ready)return
    const n=s.match(/offloaded (\d+)\/\d+ layers to GPU/)
    if(n)handle.actual=Number(n[1])
  })
  const until=Date.now()+65000
  while(live===handle&&Date.now()<until&&!signal.aborted&&!closed){
    await sleep(200)
    try{
      const resp=await fetch(url+'/health',{headers,signal:AbortSignal.timeout(900)})
      await resp.body?.cancel()
      if(resp.ok&&live===handle&&!signal.aborted){
        handle.ready=true
        return handle
      }
    }catch{}
  }
  if(live===handle)await unload()
  signal.throwIfAborted()
  throw Error(win?'選択したモデルの起動に失敗しました。':'llama-server と engine 内のモデルを確認してください。')
}
async function acquire(id,signal){
  if(!await store.verify(id))throw Error('ローカルモデルが見つかりません。')
  if(live?.model===id&&live.ready)return live
  await unload()
  signal.throwIfAborted()
  const card=await hardware()
  const layers=budget(id,card)
  if(layers){
    try{return await launch(id,signal,card,layers)}
    catch(e){if(closed||signal.aborted)throw e;await unload()}
  }
  // The fallback uses the same selected model with CPU inference.
  return launch(id,signal,card,0)
}
async function complete(id='local',messages,signal,stream){
  const handle=await acquire(id,signal)
  signal.throwIfAborted()
  const settings=id==='sci'?{reasoning_effort:'low',reasoning_format:'deepseek',reasoning_budget_tokens:160,top_p:.95,top_k:20,repeat_penalty:1}:{}
  const r=await fetch(handle.url+'/v1/chat/completions',{
    method:'POST',headers:handle.headers,signal,
    body:JSON.stringify({messages,temperature:stream ? .22 : .08,max_tokens:stream?1450:3900,stream,...settings})
  })
  if(!r.ok){
    await r.body?.cancel()
    throw Error('モデルからの応答エラー（'+r.status+'）。短い範囲でお試しください。')
  }
  return r
}
function stop(){store.stop();closed=true;unload()}
module.exports={store,available,capabilities,complete,unload,stop}

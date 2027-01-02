'use strict'
// This module owns one llama-server process. It has no network destination
// beyond loopback and accepts model IDs, never filesystem paths, from clients.
const fs=require('node:fs')
const path=require('node:path')
const net=require('node:net')
const {spawn}=require('node:child_process')
const {randomBytes}=require('node:crypto')
const cwd=process.env.FOLIO_ENGINE_DIR||path.resolve(__dirname,'../engine')
const accel=path.join(cwd,'cuda')
const host='127.0.0.1'
const win=process.platform==='win32'
const {manager,detect}=require('./model-store.cjs')
const catalog=require('./model-catalog.cjs')
const runtime=require('./llama-runtime.cjs').runtime(cwd)
const run=require('node:util').promisify(require('node:child_process').execFile)
const executable=win?'llama-server.exe':'llama-server'
function findExecutable() {
  if(runtime.command&&fs.existsSync(runtime.command))return runtime.command
  for (const dir of [cwd,...(process.env.PATH || '').split(path.delimiter),...(win?[accel]:[])]) {
    if (!path.isAbsolute(dir)) continue
    const file = path.join(dir, executable)
    try {
      fs.accessSync(file, fs.constants.X_OK)
      if (fs.statSync(file).isFile()) return file
    } catch { /* Continue searching the system path. */ }
  }
}

function current(){
  return live?.ready?{model:live.model,device:live.device,layers:live.actual||live.layers}:null
}
const store=manager(cwd,findExecutable,detect,{runtime,current,unload,activate:async(id,signal)=>{
  const handle=await acquire(id,signal)
  return {model:id,device:handle.device}
}})
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
let live=null,closing=Promise.resolve(),closed=false
function available(id){return !!findExecutable()&&store.ready(id)}
async function hardware(){
  const command=findExecutable()
  if(!command||process.env.FOLIO_CPU_ONLY==='1')return null
  const card=await detect()
  if(!card)return null
  if(!win)return card.kind==='metal'?{...card,command,free:store.limit(card),backend:'Metal'}:null
  if(command===runtime.command){
    // Vulkan's index order and reported shared memory can differ from the
    // display driver's. Match the detected adapter, never pool memory.
    try{
      const {stdout,stderr}=await run(command,['--list-devices'],{cwd:path.dirname(command),windowsHide:true,timeout:8000})
      const devices=[...(stdout+'\n'+stderr).matchAll(/^\s*(Vulkan\d+): (.+?) \((\d+) MiB, (\d+) MiB free\)/gm)]
      const match=devices.filter(m=>m[2].trim()===card.name).sort((a,b)=>Number(b[4])-Number(a[4]))[0]
      if(!match)return null
      return {...card,command,backend:'Vulkan',target:match[1],free:Math.min(+match[4],card.free??card.total,store.limit(card))}
    }catch{return null}
  }
  if(card.kind!=='cuda')return null
  const cuda=path.join(accel,executable)
  return {...card,command:fs.existsSync(cuda)?cuda:command,backend:'CUDA',target:'CUDA0',free:Math.min(card.free,store.limit(card))}
}
async function capabilities(){
  const [card,local]=await Promise.all([detect(),findExecutable()?store.list():[]])
  return {localModels:local,gpu:card?.name||'',freeMiB:card?.free,
    active:current()}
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
  // Allow for the desktop, work buffers, quantized KV cache and layer variance.
  const entry=catalog[id]
  const free=Math.min(card.total,card.free)
  const perLayer=entry.size/(1024*1024*entry.layers)+20
  const reserve=id==='hy18'?900:1300
  return Math.max(0,Math.min(Math.floor((free-reserve)/perLayer),entry.layers))
}
async function launch(id,signal,card,layers){
  const port=await freePort()
  signal.throwIfAborted()
  if(closed)throw Error('Folio は終了中です。')
  const auth=randomBytes(32).toString('hex')
  const headers={'Content-Type':'application/json',Authorization:'Bearer '+auth}
  const url='http://'+host+':'+port
  const gpu=layers>0
  const command=gpu?card.command:findExecutable()
  if(!command)throw Error('「ローカルモデルの設定」でモデルを選び、実行エンジンを導入してください。')
  const args=['--host',host,'--port',String(port),'-m',store.modelPath(id),'-c','8192','-np','1','-t','8',
    '--reasoning',id==='sci'?'on':'off','--no-webui','--no-slots','-b','512','-ub','128','-lv','4']
  if(gpu){
    if(card.target)args.push('--device',card.target)
    args.push('-ngl',String(layers),'-fit','off','-fa','on','-ctk','q8_0','-ctv','q8_0')
  }else if(win||process.platform==='darwin'||process.env.FOLIO_CPU_ONLY==='1')args.push('--device','none','-ngl','0')
  if(command===runtime.command)args.push('--offline')
  const child=spawn(command,args,{cwd:path.dirname(command),windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{SystemRoot:process.env.SystemRoot,PATH:process.env.PATH,TEMP:process.env.TEMP,HOME:process.env.HOME,
     TMPDIR:process.env.TMPDIR,LLAMA_API_KEY:auth,...(gpu&&card.backend==='CUDA'?{CUDA_VISIBLE_DEVICES:card.index}:{})}})
  const handle=live={model:id,url,headers,child,device:gpu?card.backend:'CPU',layers,actual:0,ready:false}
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
  const until=Date.now()+(catalog[id].size>8e9?180000:65000)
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
  throw Error('モデルを起動できません。空きメモリと実行エンジンを確認し、もう一度お試しください。')
}
async function acquire(id,signal){
  if(!await store.verify(id))throw Error('ローカルモデルが見つかりません。')
  signal.throwIfAborted()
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
async function complete(id='local',messages,signal,stream,brief=false,comparison=null){
  const handle=await acquire(id,signal)
  signal.throwIfAborted()
  const settings=catalog[id].translationOnly?
    {temperature:.7,top_p:id==='hy30'?1:.6,top_k:id==='hy30'?-1:20,repeat_penalty:id==='hy30'?1:1.05,max_tokens:4096}:
    id==='sci'?{reasoning_effort:'low',reasoning_format:'deepseek',reasoning_budget_tokens:160,top_p:.95,top_k:20,repeat_penalty:1}:{}
  if(brief)Object.assign(settings,{chat_template_kwargs:{enable_thinking:false},max_tokens:480})
  if(comparison){
    settings.max_tokens=750
    settings.temperature=.15
    settings.response_format=comparison.response_format
    settings.chat_template_kwargs={enable_thinking:false}
  }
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

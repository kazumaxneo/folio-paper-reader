'use strict'
const fs=require('node:fs')
const path=require('node:path')
const {createHash,randomUUID}=require('node:crypto')
const {execFile}=require('node:child_process')
const run=require('node:util').promisify(execFile)
const {pipeline}=require('node:stream/promises')
const MiB=1024*1024
// Exact, pinned artifacts only. The UI cannot specify a URL, local path or hash.
const catalog=Object.freeze({
  local:{name:'Qwen3 4B',file:'qwen.gguf',min:5120,size:2497280256,
    sha:'7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5',
    source:'Qwen/Qwen3-4B-GGUF/resolve/bc640142c66e1fdd12af0bd68f40445458f3869b/Qwen3-4B-Q4_K_M.gguf'},
  sci:{name:'sci-llm-jp 8B',file:'sci.gguf',min:8192,size:5304891616,
    sha:'cc45c691216fa8e1356315775191eb6be9e1ccb0bca497df9f1302b722ecc959',
    source:'T0MANnn/sci-llm-jp-4-8b-thinking-imatrix-GGUF/resolve/87ba04dc0478488a936a8233ad8e0f476f608a22/sci-llm-jp-4-8b-thinking-imatrix-Q4_K_M.gguf'},
  bio:{name:'Bio-posttrain 4B',file:'bio.gguf',min:5120,size:2497288736,
    sha:'706ff2add8393eb4c913fa4714a0d922849dfc67a17755801aacca65c3cdef76'}
})
const files=Object.freeze(Object.fromEntries(Object.entries(catalog).map(([k,v])=>[k,v.file])))
const options={windowsHide:true,timeout:4000,maxBuffer:32768}
const valid=n=>Number.isSafeInteger(n)&&n>0&&n<=1024*1024
async function detect(){
  if(process.platform==='darwin'){
    try{
      const {stdout}=await run('/usr/sbin/sysctl',['-n','hw.optional.arm64','hw.memsize'],options)
      const [m,bytes]=stdout.trim().split(/\s+/).map(Number)
      const total=Math.floor(bytes/(2*MiB))
      if(m===1&&valid(total))return {name:'Apple Silicon（共有メモリの半分）',total,kind:'metal'}
    }catch{}
    return null
  }
  const cards=[]
  const win=process.platform==='win32'
  const exe=win?path.join(process.env.SystemRoot||'C:\\Windows','System32','nvidia-smi.exe'):'/usr/bin/nvidia-smi'
  try{
    const {stdout}=await run(exe,['--query-gpu=index,name,memory.total,memory.free','--format=csv,noheader,nounits'],options)
    for(const line of stdout.trim().split(/\r?\n/)){
      const [index,name,t,f]=line.split(/,\s*/),total=Number(t),free=Number(f)
      if(/^\d+$/.test(index)&&name&&valid(total)&&Number.isFinite(free)&&free>=0)
        cards.push({name,total,free,index,kind:'cuda'})
    }
  }catch{}
  if(win&&!cards.length){
    // AdapterRAM is 32-bit. Read dedicated memory for the active display
    // devices from their 64-bit driver property instead of using shared RAM.
    try{
      const ps=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
      const query=String.raw`
        [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
        Get-CimInstance Win32_VideoController | Where-Object { $_.ConfigManagerErrorCode -eq 0 } | ForEach-Object {
          $key=(Get-ItemProperty -LiteralPath ('HKLM:\SYSTEM\CurrentControlSet\Enum\'+$_.PNPDeviceID)).Driver
          if($key){
            $size=(Get-ItemProperty -LiteralPath ('HKLM:\SYSTEM\CurrentControlSet\Control\Class\'+$key)).'HardwareInformation.qwMemorySize'
            if($size -is [long]){[PSCustomObject]@{name=$_.Name;bytes=$size} | ConvertTo-Json -Compress}
          }
        }`
      const {stdout}=await run(ps,['-NoProfile','-NonInteractive','-Command',query],options)
      for(const row of stdout.trim().split(/\r?\n/).filter(Boolean)){
        const value=JSON.parse(row),total=Math.floor(value.bytes/MiB)
        if(valid(total))cards.push({name:value.name,total,kind:'display'})
      }
    }catch{}
  }
  if(process.platform==='linux'&&!cards.length){
    try{
      for(const dir of await fs.promises.readdir('/sys/class/drm')){
        if(!/^card\d+$/.test(dir))continue
        const bytes=Number(await fs.promises.readFile('/sys/class/drm/'+dir+'/device/mem_info_vram_total','utf8').catch(()=>0))
        const total=Math.floor(bytes/MiB)
        if(valid(total))cards.push({name:'GPU '+dir,total,kind:'drm'})
      }
    }catch{}
  }
  // A model must fit a single device. Never add the memory of multiple cards.
  return cards.sort((a,b)=>b.total-a.total)[0]||null
}
async function requestFile(source,signal){
  let url=new URL('https://huggingface.co/'+source)
  for(let i=0;i<5;i++){
    if(url.protocol!=='https:'||url.username||url.password||url.port||!/(^|\.)(huggingface\.co|hf\.co)$/.test(url.hostname))break
    const response=await fetch(url,{redirect:'manual',signal,headers:{'Accept-Encoding':'identity'}})
    if(response.status===200&&response.body)return response
    await response.body?.cancel()
    if(![301,302,303,307,308].includes(response.status)||!response.headers.has('location'))break
    url=new URL(response.headers.get('location'),url)
  }
  throw Error('配布元からファイルを取得できません。')
}
function manager(engine,engineReady,probe=detect){
  const config=path.join(engine,'.folio-vram.json')
  const checked=new Map()
  let active=null
  function key(id){
    if(typeof id!=='string'||!Object.hasOwn(files,id))return ''
    try{
      const s=fs.lstatSync(path.join(engine,files[id]),{bigint:true})
      return s.isFile()&&s.size===BigInt(catalog[id].size)?[s.ino,s.size,s.mtimeNs,s.ctimeNs].join(':'):''
    }catch{return ''}
  }
  function ready(id){
    const entry=checked.get(id)
    return !!entry?.ok&&!!entry.key&&entry.key===key(id)
  }
  async function verify(id){
    const tag=key(id)
    if(!tag)return false
    const prior=checked.get(id)
    if(prior?.key===tag)return prior.promise
    const entry={key:tag,ok:false}
    entry.promise=(async()=>{
      try{
        const hash=createHash('sha256')
        for await(const chunk of fs.createReadStream(path.join(engine,files[id]),{highWaterMark:2*MiB}))hash.update(chunk)
        entry.ok=hash.digest('hex')===catalog[id].sha&&tag===key(id)
        return entry.ok
      }catch{if(checked.get(id)===entry)checked.delete(id);return false}
    })()
    checked.set(id,entry)
    return entry.promise
  }
  async function list(){
    const ids=Object.keys(files)
    const ok=await Promise.all(ids.map(verify))
    return ids.filter((id,i)=>ok[i])
  }
  function limit(card){
    if(!valid(card?.total))return 0
    try{
      const n=JSON.parse(fs.readFileSync(config,'utf8')).mib
      return valid(n)?Math.min(card.total,n):0
    }catch(e){return e.code==='ENOENT'?card.total:0}
  }
  async function info(){
    const [card,have]=await Promise.all([probe(),list()])
    const cap=limit(card)
    const models=[]
    for(const [id,item] of Object.entries(catalog)){
      const {name,size,min}=item,installed=have.includes(id)
      if(!item.source&&!installed)continue
      const conflict=!installed&&fs.existsSync(path.join(engine,item.file))
      const reason=installed?'':conflict?'既存ファイルが指定版と異なります':!cap?'GPUメモリを確認できません':cap<min?'GPUメモリの上限を超えます':''
      models.push({id,name,size,min,installed,reason,canDownload:!!item.source&&!installed&&!reason})
    }
    return {device:card?.name||'',total:card?.total||0,limit:cap,engineReady:!!engineReady(),models,downloading:active?.id||''}
  }
  async function setLimit(mib){
    const card=await probe()
    if(!valid(card?.total)||!valid(mib)||mib>card.total)throw Error('搭載メモリ以下の上限を選んでください。')
    if(active)throw Error('ダウンロード中は変更できません。')
    fs.mkdirSync(engine,{recursive:true})
    const tmp=config+'.'+randomUUID()
    try{
      fs.writeFileSync(tmp,JSON.stringify({mib}),{flag:'wx',mode:0o600})
      fs.renameSync(tmp,config)
    }finally{try{fs.unlinkSync(tmp)}catch{}}
  }
  async function download(id,signal,progress){
    if(typeof id!=='string'||!Object.hasOwn(files,id)||!catalog[id].source)throw Error('対象外のモデルです。')
    if(active)throw Error('別のダウンロードが進行中です。')
    const entry=catalog[id],dst=path.join(engine,entry.file)
    const tmp=dst+'.'+randomUUID()+'.part'
    const ctl=new AbortController()
    const combined=AbortSignal.any([signal,ctl.signal])
    active={id,ctl}
    let timer
    function pulse(){clearTimeout(timer);timer=setTimeout(()=>ctl.abort(),90000)}
    try{
      if(limit(await probe())<entry.min)throw Error('GPUメモリの上限を確認してください。')
      if(fs.existsSync(dst))throw Error('同名のモデルがあるため上書きしません。')
      fs.mkdirSync(engine,{recursive:true})
      const disk=await fs.promises.statfs(engine)
      if(disk.bavail*disk.bsize<entry.size+128*MiB)throw Error('保存先の空き容量が不足しています。')
      combined.throwIfAborted()
      pulse()
      const res=await requestFile(entry.source,combined)
      const length=res.headers.get('content-length')
      if(length&&Number(length)!==entry.size){await res.body.cancel();throw Error('ファイルサイズが一致しません。')}
      let bytes=0,last=0
      const hash=createHash('sha256')
      const target=fs.createWriteStream(tmp,{flags:'wx',mode:0o600})
      await pipeline(res.body,async function*(stream){
        for await(const chunk of stream){
          bytes+=chunk.length
          if(bytes>entry.size)throw Error('受信サイズが上限を超えました。')
          hash.update(chunk)
          if(Date.now()-last>200){last=Date.now();pulse();progress(bytes,entry.size)}
          yield chunk
        }
      },target,{signal:combined})
      if(bytes!==entry.size||hash.digest('hex')!==entry.sha)throw Error('モデルの照合に失敗しました。')
      if(limit(await probe())<entry.min)throw Error('GPUメモリの上限が変更されました。')
      combined.throwIfAborted()
      // Atomic creation, including when another process installed the model first.
      fs.linkSync(tmp,dst)
      fs.unlinkSync(tmp)
      checked.set(id,{key:key(id),ok:true,promise:Promise.resolve(true)})
    }finally{
      clearTimeout(timer)
      try{fs.unlinkSync(tmp)}catch{}
      active=null
    }
  }
  async function route(req,res,sameOrigin){
    const send=(s,x)=>{if(!res.destroyed){res.statusCode=s;res.end(JSON.stringify(x))}}
    res.setHeader('Content-Type','application/json; charset=utf-8')
    try{
      if(req.method==='GET'&&req.url==='/models')return send(200,await info())
      if(req.method!=='POST'||!sameOrigin||req.headers['content-type']!=='application/json')return send(403,{error:'操作を確認できません。'})
      let raw=''
      for await(const chunk of req){raw+=chunk;if(raw.length>128)return send(413,{error:'入力が長すぎます。'})}
      const data=JSON.parse(raw)
      if(!data||Object.keys(data).length!==1)return send(400,{error:'設定を確認してください。'})
      if(req.url==='/models/limit'){await setLimit(data.mib);return send(200,await info())}
      if(req.url!=='/models/download')return send(404,{})
      const ctrl=new AbortController()
      res.once('close',()=>ctrl.abort())
      if(res.destroyed)return
      res.setHeader('Content-Type','application/x-ndjson; charset=utf-8')
      await download(data.id,ctrl.signal,(bytes,total)=>{if(!res.destroyed)res.write(JSON.stringify({bytes,total})+'\n')})
      send(200,{done:true})
    }catch(e){
      const safe=e.code||e instanceof SyntaxError||e instanceof TypeError?'ダウンロード先の権限・空き容量とネットワークを確認してください。':e.message
      send(res.headersSent?200:400,{error:safe})
    }
  }
  return {files,ready,verify,list,limit,info,route,stop:()=>active?.ctl.abort(),busy:()=>!!active}
}
module.exports={manager,detect}

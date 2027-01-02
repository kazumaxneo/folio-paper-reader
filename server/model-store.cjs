'use strict'
const fs=require('node:fs')
const path=require('node:path')
const {createHash,randomUUID}=require('node:crypto')
const {execFile}=require('node:child_process')
const run=require('node:util').promisify(execFile)
const {pipeline}=require('node:stream/promises')
const MiB=1024*1024
const catalog=require('./model-catalog.cjs')
const folders=require('./model-folder.cjs')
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
async function requestFile(source,signal,kind){
  const engine=kind==='engine'
  let url=new URL(engine?source:'https://huggingface.co/'+source)
  for(let i=0;i<5;i++){
    const trusted=engine?['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(url.hostname):
      /(^|\.)(huggingface\.co|hf\.co)$/.test(url.hostname)
    if(!trusted||url.protocol!=='https:'||url.username||url.password||url.port)break
    const response=await fetch(url,{redirect:'manual',signal,headers:{'Accept-Encoding':'identity'}})
    if(response.status===200&&response.body)return response
    await response.body?.cancel()
    if(![301,302,303,307,308].includes(response.status)||!response.headers.has('location'))break
    url=new URL(response.headers.get('location'),url)
  }
  throw Error((engine?'GitHub':'Hugging Face')+' からファイルを取得できません。')
}
async function receive(entry,tmp,signal,progress,phase){
  const ctl=new AbortController()
  const combined=AbortSignal.any([signal,ctl.signal])
  let timer
  function pulse(){clearTimeout(timer);timer=setTimeout(()=>ctl.abort(),90000)}
  try{
    combined.throwIfAborted()
    progress({phase,bytes:0,total:entry.size})
    pulse()
    const res=await requestFile(entry.source,combined,phase)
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
        if(Date.now()-last>200){last=Date.now();pulse();progress({phase,bytes,total:entry.size})}
        yield chunk
      }
    },target,{signal:combined})
    if(bytes!==entry.size||hash.digest('hex')!==entry.sha)throw Error('ファイルの照合に失敗しました。再試行してください。')
  }finally{clearTimeout(timer)}
}
function manager(engine,engineReady,probe=detect,{runtime,activate,current,unload,desktop=folders}={}){
  const config=path.join(engine,'.folio-vram.json')
  const folder=folders.location(engine)
  const checked=new Map(),borrowed=new Map()
  let roots
  function previous(){
    return roots??=folders.previous(process.env.FOLIO_DESKTOP_EXE,engine)
  }
  let active=null
  function primary(id){
    if(!folder.dir||typeof id!=='string'||!Object.hasOwn(files,id))throw Error('保存先とモデルを確認してください。')
    return path.join(folder.dir,files[id])
  }
  function modelPath(id){return borrowed.get(id)||primary(id)}
  function key(id){
    if(typeof id!=='string'||!Object.hasOwn(files,id))return ''
    try{
      const file=modelPath(id)
      const s=fs.lstatSync(file,{bigint:true})
      return s.isFile()&&s.size===BigInt(catalog[id].size)?[file,s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join(':'):''
    }catch{return ''}
  }
  function ready(id){
    const entry=checked.get(id)
    return !!entry?.ok&&!!entry.key&&entry.key===key(id)
  }
  const resolving=new Map()
  function verify(id){
    if(!Object.hasOwn(files,id))return Promise.resolve(false)
    if(resolving.has(id))return resolving.get(id)
    const pending=locate(id).finally(()=>resolving.delete(id))
    resolving.set(id,pending)
    return pending
  }
  async function locate(id){
    if(!folder.dir)return false
    if(folder.dir!==folder.home||fs.existsSync(primary(id))){
      borrowed.delete(id)
      return verifyFile(id)
    }
    if(borrowed.has(id)&&ready(id)&&!checked.get(id).fresh)return true
    for(const root of previous()){
      const file=path.join(root,files[id])
      try{if(fs.lstatSync(file).size!==catalog[id].size)continue}catch{continue}
      borrowed.set(id,file)
      if(await verifyFile(id))return true
      borrowed.delete(id)
      if(folder.dir!==folder.home)return false
    }
    borrowed.delete(id)
    return false
  }
  async function verifyFile(id){
    const tag=key(id)
    if(!tag)return false
    const prior=checked.get(id)
    if(prior?.key===tag&&!prior.fresh)return prior.promise
    // A same-size rewrite can share the previous filesystem timestamp tick.
    // Revalidate on the next lookup if this check began near the last write.
    const stat=await fs.promises.lstat(modelPath(id)).catch(()=>null)
    if(!stat)return false
    const fresh=Date.now()-Math.max(stat.mtimeMs,stat.ctimeMs)<1000
    const entry={key:tag,ok:false,fresh}
    entry.promise=(async()=>{
      try{
        const hash=createHash('sha256')
        for await(const chunk of fs.createReadStream(modelPath(id),{highWaterMark:2*MiB}))hash.update(chunk)
        entry.ok=hash.digest('hex')===catalog[id].sha&&tag===key(id)
        return entry.ok
      }catch{if(checked.get(id)===entry)checked.delete(id);return false}
    })()
    checked.set(id,entry)
    return entry.promise
  }
  async function list(){
    const start=folder.dir
    const ids=Object.keys(files)
    const ok=await Promise.all(ids.map(verify))
    if(start!==folder.dir)return list()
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
    const start=folder.dir
    roots=undefined
    const [card,have]=await Promise.all([probe(),list()])
    if(start!==folder.dir)return info()
    const location=folder.state()
    const cap=limit(card)
    const models=[]
    for(const [id,item] of Object.entries(catalog)){
      const {name,size,min,description,translationOnly=false}=item,installed=have.includes(id)
      if(!item.source&&!installed)continue
      const conflict=!installed&&location.available&&fs.existsSync(modelPath(id))
      const reason=installed?'':conflict?'既存ファイルが指定版と異なります':!cap?'GPUメモリを確認できません':cap<min?'GPUメモリの上限を超えます':''
      models.push({id,name,size,min,description,translationOnly,installed,shared:installed?borrowed.get(id)||null:null,file:item.file,reason,canDownload:location.available&&!!item.source&&!installed&&!reason})
    }
    return {folder:location,device:card?.name||'',total:card?.total||0,limit:cap,runtime:runtime?.spec||null,engineReady:!!engineReady(),models,active:current?.()||null,downloading:active?.id||''}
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
    if(await verify(id))return
    const dir=folder.ensure()
    const entry=catalog[id],dst=primary(id)
    const tmp=dst+'.'+randomUUID()+'.part'
    try{
      if(!entry.source)throw Error('対象外のモデルです。')
      if(limit(await probe())<entry.min)throw Error('GPUメモリの上限を確認してください。')
      if(fs.existsSync(dst))throw Error('同名のモデルがあるため上書きしません。')
      const disk=await fs.promises.statfs(dir)
      if(disk.bavail*disk.bsize<entry.size+128*MiB)throw Error('保存先の空き容量が不足しています。')
      await receive(entry,tmp,signal,progress,'model')
      if(limit(await probe())<entry.min)throw Error('GPUメモリの上限が変更されました。')
      signal.throwIfAborted()
      try{fs.linkSync(tmp,dst)}
      catch(e){
        // Removable volumes such as exFAT do not implement hard links.
        if(!['ENOSYS','ENOTSUP','EOPNOTSUPP','EPERM','EINVAL'].includes(e.code))throw e
        await fs.promises.copyFile(tmp,dst,fs.constants.COPYFILE_EXCL)
      }
      fs.unlinkSync(tmp)
      checked.set(id,{key:key(id),ok:true,promise:Promise.resolve(true)})
    }finally{try{fs.unlinkSync(tmp)}catch{}}
  }
  async function prepare({id,installModel,installEngine},signal,progress){
    if(typeof id!=='string'||!Object.hasOwn(files,id))throw Error('対象外のモデルです。')
    if(active)throw Error('別のモデルを準備中です。')
    const ctrl=new AbortController()
    const combined=AbortSignal.any([signal,ctrl.signal])
    active={id,ctl:ctrl}
    try{
      combined.throwIfAborted()
      if(installModel===undefined){
        await download(id,combined,progress)
        return {}
      }
      const installed=await verify(id)
      if(!installed&&(!installModel||!catalog[id].source))throw Error('モデルをダウンロードしてください。')
      if(!installed)folder.ensure()
      if(!installed&&limit(await probe())<catalog[id].min)throw Error('GPUメモリの上限を確認してください。')
      if(!engineReady()){
        if(!installEngine||!runtime?.spec)throw Error('ローカルモデルの設定から実行エンジンを導入してください。')
        await runtime.install(receive,combined,progress)
      }
      if(!installed)await download(id,combined,progress)
      combined.throwIfAborted()
      progress({phase:'activate'})
      return await activate(id,combined)
    }finally{active=null}
  }
  async function folderAction(data,res,locked,send){
    const {op,reveal}=data
    if(op==='open'||typeof reveal==='string'){
      if(reveal!==undefined&&!ready(reveal))return send(400,{error:'モデルを再確認してください。'})
      const dir=folder.ensure()
      await desktop.open(dir,reveal===undefined?undefined:modelPath(reveal))
      return send(200,{})
    }
    if(!['choose','default','release'].includes(op))return send(400,{error:'保存先の操作を確認してください。'})
    if(active||locked())return send(409,{error:'モデルの処理が終わってから変更してください。'})
    const ctl=new AbortController()
    res.once('close',()=>ctl.abort())
    active={ctl}
    try{
      if(op==='release'){await unload?.();return send(200,{released:true})}
      let next=folder.home
      fs.mkdirSync(folder.home,{recursive:true})
      if(op==='choose'){
        const selected=await desktop.choose(folder.state().available?folder.dir:folder.home,ctl.signal)
        if(!selected)return send(200,{changed:false})
        if(!path.isAbsolute(selected))throw Error('フォルダを選択してください。')
        next=fs.realpathSync(selected)
        if(!fs.statSync(next).isDirectory())throw Error('フォルダを選択してください。')
        if(next===fs.realpathSync(folder.home))next=folder.home
      }
      if(next===folder.dir)return send(200,{changed:false})
      ctl.signal.throwIfAborted()
      await unload?.()
      ctl.signal.throwIfAborted()
      folder.set(next)
      borrowed.clear()
      checked.clear()
      return send(200,{changed:true})
    }finally{active=null}
  }
  async function route(req,res,sameOrigin,locked=()=>false){
    const send=(s,x)=>{if(!res.destroyed){res.statusCode=s;res.end(JSON.stringify(x))}}
    res.setHeader('Content-Type','application/json; charset=utf-8')
    try{
      if(req.method==='GET'&&req.url==='/models')return send(200,await info())
      if(req.method!=='POST'||!sameOrigin||req.headers['content-type']!=='application/json')return send(403,{error:'操作を確認できません。'})
      let raw=''
      for await(const chunk of req){raw+=chunk;if(raw.length>128)return send(413,{error:'入力が長すぎます。'})}
      const data=JSON.parse(raw)
      const preparing=req.url==='/models/prepare'
      if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).length!==(preparing?3:1))return send(400,{error:'設定を確認してください。'})
      if(req.url==='/models/limit'){await setLimit(data.mib);return send(200,await info())}
      if(req.url==='/models/folder')return await folderAction(data,res,locked,send)
      if(!preparing&&req.url!=='/models/download')return send(404,{})
      if(locked())return send(409,{error:'ローカルモデルを使用中です。処理が終わってから切り替えてください。'})
      if(preparing&&(typeof data.installModel!=='boolean'||typeof data.installEngine!=='boolean'))return send(400,{error:'導入設定を確認してください。'})
      const ctrl=new AbortController()
      res.once('close',()=>ctrl.abort())
      if(res.destroyed)return
      res.setHeader('Content-Type','application/x-ndjson; charset=utf-8')
      const status=await prepare(data,ctrl.signal,event=>{if(!res.destroyed)res.write(JSON.stringify(event)+'\n')})
      send(200,{done:true,...status})
    }catch(e){
      if(req.url==='/models/folder')return send(400,{error:'保存先を操作できません。フォルダの接続とアクセス権を確認してください。'})
      const safe=e.code||e instanceof SyntaxError||e instanceof TypeError?'ダウンロード先の権限・空き容量とネットワークを確認してください。':e.message
      send(res.headersSent?200:400,{error:safe})
    }
  }
  return {files,modelPath,ready,verify,list,limit,info,route,stop:()=>active?.ctl.abort(),busy:()=>!!active}
}
module.exports={manager,detect}

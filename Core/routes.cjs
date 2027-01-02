const {spawn}=require('node:child_process'),path=require('node:path'),fs=require('node:fs')
const root=process.env.LOCALAPPDATA||path.join(require('os').homedir(),'Library','Application Support')
const files=new Map(Object.entries({'/paper':'text/html;charset=utf-8','/radar.js':'text/javascript;charset=utf-8','/radar.css':'text/css;charset=utf-8','/paper.ico':'image/x-icon','/paper.webp':'image/webp','/plates.webp':'image/webp','/newsreader.woff2':'font/woff2'}))
let child,serial=0,collecting=false
const pending=new Map()
// A private request on the bridge's stdio uses the same local inference
// process as Folio. No model endpoint or credentials cross into the UI.
async function infer(p,call,payload){
 let response
 try{response={text:await exports.inference(payload)}}
 catch(e){response={error:e.message||'ローカルAIの判定に失敗しました。'}}
 if(child===p&&p.stdin.writable)p.stdin.write(JSON.stringify([-1,call,response])+'\n')
}
function start(){
 if(child)return child
 const p=child=spawn(path.join(__dirname,process.platform==='win32'?'python/python.exe':'python/bin/python3.12'),['-B','-X','utf8','bridge.py'],{cwd:__dirname,windowsHide:true,stdio:['pipe','pipe','ignore'],env:{...process.env,LOCALAPPDATA:root,PYTHONNOUSERSITE:'1',PYTHONIOENCODING:'utf-8'}})
 function failed(){
  if(child!==p)return
  child=null;collecting=false
  for(const cb of pending.values())cb(503,{error:'文献サービスを再起動してください。'})
  pending.clear()
 }
 p.on('error',failed).on('close',failed)
 p.stdin.on('error',failed)
 require('node:readline').createInterface({input:p.stdout}).on('line',line=>{
  try{const [id,status,data]=JSON.parse(line);if(id===0){collecting=!!data;return}if(id===-1){infer(p,status,data);return}pending.get(id)?.(status,data);pending.delete(id)}catch{p.kill();failed()}
 })
 return p
}
exports.busy=()=>collecting||pending.size>0
exports.stop=()=>child?.stdin.end()
exports.handle=async(req,res,end,json,origin)=>{
 if(req.method==='GET'&&['/radar/pdf.min.mjs','/radar/pdf.worker.min.mjs'].includes(req.url)){
  res.setHeader('Content-Type','text/javascript;charset=utf-8')
  return fs.readFile(path.join(__dirname,'dist',path.basename(req.url)),(err,b)=>end(err?404:200,b))
 }
 if(req.method==='GET'&&files.has(req.url)){
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Content-Security-Policy',"default-src 'none';script-src 'self';connect-src 'self' data: blob:;style-src 'self' 'unsafe-inline';img-src 'self' data: blob:;font-src 'self' data:;frame-src 'self';frame-ancestors 'none';object-src 'none';base-uri 'none';form-action 'none'")
  res.setHeader('Content-Type',files.get(req.url))
  return fs.readFile(path.join(__dirname,'dist',req.url==='/paper'?'index.html':req.url.slice(1)),(err,b)=>end(err?404:200,b))
 }
 if(req.url==='/ping')return end(204)
 if(req.method!=='POST'||req.headers.origin!==origin||req.headers['x-desk']!=='1'||req.headers['content-type']!==(req.url==='/radar/import-pdf'?'application/octet-stream':'application/json')||req.socket.remoteAddress!=='127.0.0.1')return end(403)
 const name=req.url.slice(7)
 if(!['stop-inference','import-pdf','papers','related','ask','illustration','open-word','pmc','pdf'].includes(name))return end(404)
 res.setHeader('Content-Type','application/json;charset=utf-8')
 if(name==='stop-inference'){exports.stopInference();return json(200,{ok:true})}
 if(pending.size>=24)return json(429,{error:'実行中の処理の完了をお待ちください。'})
 try{
  if(name==='import-pdf'){
   const dir=path.join(process.env.FOLIO_RADAR_HOME||path.join(root,'FolioRadar'),'PDF')
   const token=require('node:crypto').randomBytes(16).toString('hex')
   const tmp=path.join(dir,token+'.upload')
   const meta=JSON.parse(decodeURIComponent(req.headers['x-paper']))
   await fs.promises.mkdir(dir,{recursive:true})
   try{
    const stream=await fs.promises.open(tmp,'wx')
    try{
     let size=0
     for await(const chunk of req){
      if((size+=chunk.length)>64*1024*1024)throw Error('size')
      await stream.writeFile(chunk)
     }
    }finally{await stream.close()}
    const proc=start(),id=++serial
    pending.set(id,(status,value)=>{fs.promises.unlink(tmp).catch(()=>{});json(status,value)})
    proc.stdin.write(JSON.stringify([id,'papers',{op:'importPdf',token,meta}])+'\n')
    return
   }catch(e){await fs.promises.unlink(tmp).catch(()=>{});throw e}
  }
  let body='';req.setEncoding('utf8')
  for await(const s of req){body+=s;if(body.length>1000000)return end(413)}
  const data=JSON.parse(body)
  if(!data||typeof data!=='object'||Array.isArray(data))return end(400)
  if(name==='pdf'){
   if(typeof data.sha!=='string'||!/^[0-9a-f]{64}$/.test(data.sha))return end(400)
   const base=process.env.FOLIO_RADAR_HOME||path.join(root,'FolioRadar')
   const file=fs.createReadStream(path.join(base,'PDF',data.sha+'.pdf'))
   file.on('error',()=>res.headersSent?res.destroy():json(404,{error:'保存済みPDFが見つかりません。'}))
   res.setHeader('Content-Type','application/pdf')
   res.setHeader('X-Content-Type-Options','nosniff')
   res.once('close',()=>file.destroy())
   return file.pipe(res)
  }
  if(name==='pmc'){
   try{
    const signal=AbortSignal.timeout(12000)
    let pmc=data.pmcid
    if(!/^PMC[0-9]{1,12}$/.test(pmc)){
     if(!/^[0-9]{1,12}$/.test(data.pmid))return json(200,{})
     const r=await fetch('https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&query='+encodeURIComponent('EXT_ID:'+data.pmid+' AND SRC:MED'),{signal,redirect:'error'})
     pmc=(await r.json()).resultList.result.find(x=>String(x.pmid)===String(data.pmid))?.pmcid
    }
    if(!/^PMC[0-9]{1,12}$/.test(pmc))return json(200,{})
    const base='https://pmc-oa-opendata.s3.amazonaws.com/'
    const r=await fetch(base+'?list-type=2&delimiter=/&prefix='+pmc+'.',{signal,redirect:'error'})
    const latest=Math.max(...Array.from((await r.text()).matchAll(/<Prefix>PMC[0-9]+\.([0-9]+)\//g),v=>Number(v[1])))
    if(Number.isSafeInteger(latest)&&latest>0){
     const id=pmc+'.'+latest
     return json(200,{url:base+id+'/'+id+'.pdf'})
    }
   }catch{}
   return json(200,{})
  }
  const proc=start(),id=++serial
  pending.set(id,json)
  proc.stdin.write(JSON.stringify([id,name,data])+'\n')
 }catch{return end(400)}
}
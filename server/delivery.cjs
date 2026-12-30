'use strict'
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {pathToFileURL}=require('node:url'),{execFile}=require('node:child_process')
const mailer=require('nodemailer')
const escape=s=>String(s||'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const clean=s=>String(s||'').replace(/[\x00-\x1f\x7f]/g,' ').slice(0,240)
const valid=s=>typeof s==='string'&&s.length<255&&/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(s)
function defaults(){
  return ''
}
function roman(n){
 let s=''
 for(const [v,l] of [[100,'c'],[90,'xc'],[50,'l'],[40,'xl'],[10,'x'],[9,'ix'],[5,'v'],[4,'iv'],[1,'i']])while(n>=v){s+=l;n-=v}
 return s
}
function richText(p){
 if(!Array.isArray(p.spans))return escape(p.text)
 return p.spans.map(([s,k])=>{
   let text=escape(s)
   if(k==='i'||k==='bi')text='<em>'+text+'</em>'
   return k==='b'||k==='bi'?'<strong>'+text+'</strong>':text
 }).join('')
}
function listHTML(p){
 let a=0,b=0
 return (p.list.simple?'':'<h3>'+escape(p.list.title)+' <small>AI見出し</small></h3>')+p.list.lines.map(l=>{
   if(l.depth===1)b=0
   const label=l.depth===2?roman(++b):String.fromCharCode(97+a++%26)
   return '<p style="padding-left:'+(l.depth===2?'2.4em':'1em')+';text-indent:-1em">'+label+'. '+richText(l)+' <small>p. '+escape(p.p)+'</small></p>'
 }).join('')
}
function render(x){
 const title=escape(x.title)
 const body=x.parts.map(p=>p.img?
  (/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(p.img)?'<figure><img src="'+p.img+'" alt=""><figcaption>'+escape(p.caption)+'</figcaption></figure>':''):
  (p.heading?'<h2>'+escape(p.heading)+'</h2>':'')+(p.list?listHTML(p):'<p'+(p.reference?' style="padding-left:1.35em;text-indent:-1.35em;break-inside:avoid;font:1em/1.5 Georgia,serif"':'')+'>'+richText(p)+'</p>')).join('')
 return '<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; style-src &#39;unsafe-inline&#39;; img-src data:"><title>'+title+'</title><style>'+
 '@page{size:108mm 182mm;margin:10mm 8mm}body{margin:0 auto;max-width:39em;padding:22px;color:#233833;background:#fffefa;font:17px/1.8 -apple-system,"Yu Gothic","Meiryo",sans-serif;overflow-wrap:anywhere}h1{font:600 1.38em/1.4 Georgia,serif;margin:12px 0}h2,small,figcaption{color:#236956;font-size:.84em}h2{border-top:1px solid #bfd0cb;padding-top:.6em;margin:1.6em 0 .4em}p{white-space:pre-line;margin:.7em 0;orphans:2;widows:2}h1,h2,h3{break-after:avoid}h3{font-size:1em;margin:1em 0 .5em}figure{margin:1em 0;break-inside:avoid}img{width:100%;max-height:135mm;object-fit:contain}figcaption{font-size:.75em}@media print{body{font-size:11.5pt;line-height:1.65;padding:0;background:white}}</style><body><small>FOLIO　 /　 READ</small><h1>'+title+'</h1><small>'+escape(x.label)+'</small>'+body+'</body></html>'
}
async function pdf(html){
 const exe=[process.env.PROGRAMFILES&&path.join(process.env.PROGRAMFILES,'Google/Chrome/Application/chrome.exe'),process.env['PROGRAMFILES(X86)']&&path.join(process.env['PROGRAMFILES(X86)'],'Microsoft/Edge/Application/msedge.exe'),'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge','/usr/bin/chromium'].find(f=>f&&fs.existsSync(f))
 if(!exe)throw Error('browser')
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'folio-print-'))
 try{
  const file=path.join(tmp,'paper.html'),out=path.join(tmp,'paper.pdf')
  fs.writeFileSync(file,html,{mode:0o600})
  await new Promise((ok,fail)=>execFile(exe,['--headless','--disable-extensions','--no-first-run','--disable-background-networking','--disable-sync','--disable-component-update','--no-pdf-header-footer','--user-data-dir='+path.join(tmp,'profile'),'--print-to-pdf='+out,pathToFileURL(file).href],{windowsHide:true,timeout:90000},e=>e?fail(e):ok()))
  const bytes=fs.readFileSync(out)
  if(bytes.toString('ascii',0,5)!=='%PDF-')throw Error()
  return bytes
 }finally{fs.rm(tmp,{recursive:true,force:true,maxRetries:5},()=>{})}
}
let busy=false
async function deliver(req,res,json){
 if(busy)return json(409,{error:'出力中です。'})
 busy=true
 let phase='文書を生成できませんでした。'
 try{
  let s=''
  req.setEncoding('utf8')
  for await(const chunk of req){s+=chunk;if(s.length>32000000)return json(413,{error:'文書が大きすぎます。図を外してください。'})}
  const x=JSON.parse(s)
  if(!['pdf','html'].includes(x.format)||!Array.isArray(x.parts)||!x.parts.length||!['save','send','draft'].includes(x.action))return json(400,{error:'出力設定を確認してください。'})
  const mail=x.action!=='save'
  if(mail&&!valid(x.to))return json(400,{error:'宛先を確認してください。'})
  if(x.action==='send'&&(!valid(x.from)||!/@gmail\.com$/i.test(x.from)||!/^[a-zA-Z0-9]{16}$/.test(x.password)))return json(400,{error:'送信元の Gmail とアプリパスワードを確認してください。'})
  const html=render(x),isPdf=x.format==='pdf'
  if(isPdf)phase='PDFを作成できません。Chrome または Edge を確認してください。'
  const content=isPdf?await pdf(html):Buffer.from(html),filename='Folio.'+x.format
  if(mail&&content.length>17*1024*1024)return json(413,{error:'添付が大きすぎます。図を外すか保存を選んでください。'})
  if(mail){
   const draft=x.action==='draft'
   phase='送信を確認できませんでした。Gmail の送信済みとアプリパスワードを確認してください。'
   const transport=mailer.createTransport(draft?{streamTransport:true,buffer:true}:{host:'smtp.gmail.com',port:465,secure:true,auth:{user:x.from,pass:x.password},connectionTimeout:15000,socketTimeout:60000})
   const msg={to:x.to,subject:'Folio | '+clean(x.title),text:clean(x.title)+'\n'+clean(x.label)+'\n\n添付ファイルを開いてお読みください。',attachments:[{filename,content,contentType:isPdf?'application/pdf':'text/html'}],disableFileAccess:true,disableUrlAccess:true}
   if(draft)msg.headers={'X-Unsent':'1'}
   else msg.from=x.from
   if(res.destroyed)return
   const result=await transport.sendMail(msg)
   if(!draft)return json(200,{sent:true})
   res.setHeader('Content-Type','message/rfc822')
   res.setHeader('Content-Disposition','attachment; filename="Folio.eml"')
   return res.end(result.message)
  }
  res.setHeader('Content-Type',isPdf?'application/pdf':'application/octet-stream')
  res.setHeader('Content-Disposition','attachment; filename="'+filename+'"')
  res.end(content)
 }catch(e){json(500,{error:e.code==='EAUTH'?'Gmail 認証に失敗しました。アプリパスワードを確認してください。':phase})}
 finally{busy=false}
}
module.exports={deliver,defaults}

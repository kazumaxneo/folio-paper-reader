'use strict'
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path')
const {randomUUID}=require('node:crypto')
const {execFile}=require('node:child_process')
const edition=require('./reading-edition.cjs')
const {defaults}=require('./delivery.cjs')
const mailer=require('nodemailer')
const home=process.env.FOLIO_BATCH_DIR||path.join(os.homedir(),'Documents','Folio','バッチ出力')
const validBatch=id=>typeof id==='string'&&/^\d{8}-\d{6}-[a-f0-9]{12}$/.test(id)
const validName=f=>typeof f==='string'&&/^\d{2,5}_[\p{L}\p{N} _()\-]{1,65}\.html$/u.test(f)
const cap=17*1024*1024
let sending=false
function problem(status,message){return Object.assign(Error(message),{status,safe:true})}
async function atomic(file,body){
 const tmp=file+'.'+randomUUID()+'.tmp'
 try{
  await fs.writeFile(tmp,body,{flag:'wx',mode:0o600})
  await fs.rename(tmp,file)
 }finally{await fs.unlink(tmp).catch(()=>{})}
}
async function openFolder(dir){
 const program=process.platform==='win32'?'explorer.exe':process.platform==='darwin'?'/usr/bin/open':'xdg-open'
 const child=execFile(program,[dir],{windowsHide:true},()=>{})
 await new Promise((ok,fail)=>{child.once('error',fail);child.once('spawn',ok)})
 child.unref()
}
async function getFiles(dir,files){
 if(!Array.isArray(files)||!files.length||files.length>1000||!files.every(validName)||new Set(files).size!==files.length)throw problem(400,'添付ファイルを選択してください。')
 const list=[]
 for(const filename of files){
   const file=path.join(dir,filename),st=await fs.lstat(file)
   if(!st.isFile())throw problem(400,'ファイルを確認してください。')
   list.push({file,filename,size:st.size})
 }
 return list
}
function divide(list){
 const groups=[]
 for(const {filename,size} of list){
   if(size>cap)throw problem(413,filename+' が17 MBを超えています。端末の保存先から開いてください。')
   if(!groups.length||groups.at(-1).size+size>cap)groups.push({size:0,files:[]})
   const g=groups.at(-1);g.size+=size;g.files.push(filename)
 }
 return groups
}
async function mail(x,dir,res,json){
 const files=await getFiles(dir,x.files),groups=divide(files)
 const to=defaults()||x.to
 if(x.op==='plan')return json(200,{groups,to:defaults()})
 if(groups.length!==1)throw problem(413,'17 MB以下の組に分けてください。')
 if(typeof to!=='string'||!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(to)||x.to!==to)throw problem(400,'自分のメールアドレスを確認してください。')
 const draft=x.op==='draft'
 if(!draft&&(!/@gmail\.com$/i.test(to)||typeof x.password!=='string'||!/^[a-zA-Z0-9]{16}$/.test(x.password)||x.confirmed!==true))throw problem(400,'送信先とGoogleアプリパスワードを確認してください。')
 if(sending)throw problem(409,'メールを処理中です。')
 sending=true
 try{
   const attachments=[]
   for(const f of files){
     const content=await fs.readFile(f.file)
     if(content.length!==f.size||!content.subarray(0,16000).toString().includes('FOLIO　/　READING COPY')||!content.subarray(0,55).toString().startsWith('<!doctype html><html lang="ja">'))throw problem(400,'HTMLを再確認してください。')
     attachments.push({filename:f.filename,content,contentType:'text/html'})
   }
   const transport=mailer.createTransport(draft?{streamTransport:true,buffer:true}:{host:'smtp.gmail.com',port:465,secure:true,auth:{user:to,pass:x.password},connectionTimeout:15000,socketTimeout:60000})
   if(res.destroyed)return
   const result=await transport.sendMail({to,subject:'Folio　論文の日本語訳 '+files.length+' 本　'+x.id.slice(0,8),text:'添付のHTMLを保存し、ブラウザで開いてください。\n\n'+x.files.join('\n'),attachments,disableFileAccess:true,disableUrlAccess:true,...(draft?{headers:{'X-Unsent':'1'}}:{from:to})})
   if(!draft)return json(200,{sent:true})
   res.setHeader('Content-Type','message/rfc822')
   res.setHeader('Content-Disposition','attachment; filename="Folio.eml"')
   res.end(result.message)
 }catch(e){
   if(e.safe)throw e
   throw problem(502,draft?'下書きを作成できませんでした。':e.code==='EAUTH'?'Googleアプリパスワードを確認してください。':'送信を確認できません。再送前に送信済みメールをご確認ください。')
 }finally{sending=false}
}
async function handle(req,res,json){
 res.setHeader('Content-Type','application/json;charset=utf-8')
 try{
   let s=''
   req.setEncoding('utf8')
   for await(const chunk of req){
     s+=chunk
     if(s.length>48000000)throw problem(413,'文書のサイズが大きすぎます。')
   }
   const x=JSON.parse(s)
   if(!validBatch(x?.id))throw problem(400,'処理番号を確認してください。')
   const dir=path.join(home,x.id)
   if(x.op==='save')await fs.mkdir(dir,{recursive:true,mode:0o700})
   if(!(await fs.lstat(dir)).isDirectory())throw problem(400,'保存先を確認してください。')
   if(x.op==='save'){
     if(!Number.isSafeInteger(x.n)||x.n<1||x.n>99999||typeof x.book?.name!=='string')throw problem(400,'論文番号を確認してください。')
     const stem=x.book.name.replace(/\.pdf$/i,'').replace(/^\d{2}[_-]/,'').replace(/[^\p{L}\p{N} _()-]/gu,'_').slice(0,60).trim()||'paper'
     const filename=String(x.n).padStart(2,'0')+'_'+stem+'.html'
     if(!validName(filename))throw problem(400,'ファイル名を確認してください。')
     const html=edition.render(x.book)
     if(res.destroyed)return
     await atomic(path.join(dir,filename),html)
     const names=(await fs.readdir(dir)).filter(validName).sort((a,b)=>parseInt(a)-parseInt(b))
     await atomic(path.join(dir,'index.html'),edition.index(names))
     return json(200,{filename,folder:dir,size:Buffer.byteLength(html)})
   }
   if(x.op==='folder'){
     await openFolder(dir)
     return json(200,{opened:true})
   }
   if(x.op==='read'){
     const [f]=await getFiles(dir,[x.file])
     res.setHeader('Content-Type','application/octet-stream')
     return res.end(await fs.readFile(f.file))
   }
   if(['plan','send','draft'].includes(x.op))return await mail(x,dir,res,json)
   throw problem(400,'操作が不明です。')
 }catch(e){
   if(!res.destroyed)json(e.safe?e.status:400,{error:e.safe?e.message:e.code==='ENOENT'?'保存済みファイルが見つかりません。移動先を確認してください。':e.code==='ENOSPC'?'ディスクの空き容量を確認してください。':'出力内容または保存フォルダを確認してください。'})
 }
}
module.exports={handle,divide}

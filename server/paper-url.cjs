const https=require('node:https'),dns=require('node:dns').promises
function publicIP(ip){
 const [a,b,c]=ip.split('.').map(Number)
 return a>0&&a<224&&![10,127].includes(a)&&!(a===100&&b>=64&&b<=127)&&!(a===169&&b===254)&&!(a===172&&b>=16&&b<=31)&&!(a===192&&(b===168||b===0||b===88))&&!(a===198&&(b===18||b===19||b===51))&&!(a===203&&b===0&&c===113)
}
async function download(input,signal){
 let url=new URL(input),page=false
 for(let i=0;i<8;i++){
  if(url.protocol!=='https:'||url.username||url.password||url.port||url.href.length>4096)throw Error()
  const {address}=await dns.lookup(url.hostname,{family:4})
  if(!publicIP(address))throw Error()
  signal.throwIfAborted()
  const res=await new Promise((ok,no)=>https.get(url,{agent:false,family:4,signal,lookup:(h,o,cb)=>cb(null,address,4),headers:{Accept:'application/pdf,text/html','User-Agent':'Folio/2.3'}},ok).once('error',no))
  if([301,302,303,307,308].includes(res.statusCode)&&res.headers.location){res.destroy();url=new URL(res.headers.location,url);continue}
  if(res.statusCode!==200){res.destroy();throw Error()}
  const chunks=[]
  let length=0
  for await(const chunk of res){length+=chunk.length;if(length>64*1024*1024)throw Error();chunks.push(chunk)}
  const bytes=Buffer.concat(chunks)
  if(bytes.subarray(0,1024).includes('%PDF-'))return bytes
  if(page)throw Error()
  page=true
  const tags=bytes.toString('utf8',0,2000000).match(/<(?:meta|link|a)\b[^>]{1,4096}>/gi)||[]
  const tag=tags.find(t=>/^<meta /i.test(t)&&/citation_pdf_url/i.test(t))||tags.find(t=>/^<link /i.test(t)&&/application\/pdf/i.test(t))||tags.find(t=>/^<a /i.test(t)&&/href\s*=\s*["'][^"']+\.pdf(?:[?#"'])/i.test(t))
  const link=tag?.match(/\s(?:content|href)\s*=\s*["']([^"']+)["']/i)?.[1]
  if(!link)throw Error()
  url=new URL(link.replace(/&amp;/gi,'&'),url)
 }
 throw Error()
}
module.exports=async(req,res,end)=>{
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),45000)
 res.once('close',()=>ctrl.abort())
 try{
  let body=''
  for await(const part of req){body+=part;if(body.length>8192)throw Error()}
  const bytes=await download(JSON.parse(body).url,ctrl.signal)
  res.setHeader('Content-Type','application/pdf')
  end(200,bytes)
 }catch{if(!res.destroyed)end(422)}finally{clearTimeout(timer)}
}

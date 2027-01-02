import {workIndex} from './folio-state.mjs'
import {api} from './ui'

export const key=p=>'radar:folio:'+p.uid
export function saved(p){
 const id=localStorage.getItem(key(p))
 return /^pdf-[a-f0-9]{64}$/.test(id)?id:null
}
export const bookId=p=>saved(p)||(p.cache?'pdf-'+p.cache.sha:null)
function db(name){
 return new Promise((ok,fail)=>{
  const r=indexedDB.open(name)
  r.onupgradeneeded=()=>r.transaction.abort()
  r.onsuccess=()=>ok(r.result)
  r.onerror=()=>r.error?.name==='AbortError'?ok(null):fail(r.error)
 })
}
function result(r){
 return new Promise((ok,fail)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error)})
}
async function read(store,id){
 const con=await db('folio-local-articles')
 if(!con)return
 try{return await result(con.transaction(store).objectStore(store).get(id))}
 finally{con.close()}
}
export async function shelfBooks(){
 const con=await db('folio-local-articles')
 if(!con)return []
 try{return (await result(con.transaction('index').objectStore('index').getAll())).filter(b=>/^pdf-[a-f0-9]{64}$/.test(b.id)).sort((a,b)=>b.added-a.added)}
 finally{con.close()}
}
export async function exists(id){return !!id&&!!await read('index',id)}
export async function indexBooks(papers){
 const ids=[...new Set(papers.map(bookId).filter(Boolean))]
 if(!ids.length)return {}
 const work=await workIndex(ids)
 const books=await db('folio-local-articles'),art=await db('folio-art-v1')
 try{
  const tx=books?.transaction(['index','translations','source'])
  const images=art?.transaction('paintings').objectStore('paintings')
  const records=await Promise.all(ids.map(async id=>{
   const [book,queued,translations,figures]=await Promise.all([
    tx&&result(tx.objectStore('index').getKey(id)),
    tx&&result(tx.objectStore('source').getKey('queue:'+id.slice(4))),
    tx&&result(tx.objectStore('translations').count(IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER]))),
    images&&result(images.count(IDBKeyRange.bound(['user.'+id,''],['user.'+id,'\uffff'])))
   ])
   return [id,{...work[id],book:!!book,queued:!!queued,translations:translations||0,figures:figures||0}]
  }))
  return Object.fromEntries(records)
 }finally{books?.close();art?.close()}
}
export async function hash(file){
 if(!file.size||file.size>128*1024*1024||!(await file.slice(0,1024).text()).includes('%PDF-'))throw Error('128 MB以下のPDFを選んでください。')
 return 'pdf-'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('')
}
export async function getLocalPDF(p,signal){
 signal.throwIfAborted()
 const file=data=>new File([data],p.title.replace(/[\\/:*?"<>|]/g,' ').slice(0,115)+'.pdf',{type:'application/pdf'})
 const id=bookId(p)
 if(id){
  const source=await read('source',id)||await read('source','queue:'+id.slice(4))
  if(source)return file(source)
  if(p.cache&&id==='pdf-'+p.cache.sha){
   try{
    const pdf=file(await api('pdf',{sha:p.cache.sha},true))
    if(await hash(pdf)===id)return pdf
   }catch{}
  }
 }
 signal.throwIfAborted()
}
export async function getPDF(p,signal){
 const local=await getLocalPDF(p,signal)
 if(local)return local
 const file=data=>new File([data],p.title.replace(/[\\/:*?"<>|]/g,' ').slice(0,115)+'.pdf',{type:'application/pdf'})
 const urls=[]
 if(p.pmcid||p.pmid){
   const lookup=await fetch('/radar/pmc',{method:'POST',headers:{'X-Desk':'1','Content-Type':'application/json'},body:JSON.stringify({pmid:p.pmid,pmcid:p.pmcid}),signal})
   if(lookup.ok){const oa=await lookup.json();if(oa.url)urls.push(oa.url)}
 }
 if(p.doi)urls.push('https://doi.org/'+p.doi)
 if(p.url)urls.push(p.url)
 for(const url of urls){
  signal.throwIfAborted()
  try{
   const res=await fetch('/paper-url',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url}),signal})
   if(res.ok)return file(await res.blob())
  }catch{signal.throwIfAborted()}
 }
 throw Error('公開PDFを取得できません。手元のPDFを選択してください。')
}
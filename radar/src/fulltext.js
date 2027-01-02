import {useState,useEffect,useRef} from 'react'
import {bookId,getLocalPDF} from './books'
import {normalizeSearch} from './catalog.mjs'

async function extract(paper,signal){
 const file=await getLocalPDF(paper,signal)
 if(!file)throw Error('missing')
 const pdf=await import('/radar/pdf.min.mjs')
 pdf.GlobalWorkerOptions.workerSrc='/radar/pdf.worker.min.mjs'
 const data=await file.arrayBuffer()
 signal.throwIfAborted()
 const task=pdf.getDocument({data,isEvalSupported:false})
 const cancel=()=>{task.destroy().catch(()=>{})}
 signal.addEventListener('abort',cancel,{once:true})
 try{
  const doc=await task.promise
  const pages=[]
  for(let n=1;n<=doc.numPages;n++){
   signal.throwIfAborted()
   const page=await doc.getPage(n)
   try{
    const {items}=await page.getTextContent()
    pages.push(items.map(item=>(item.str||'')+(item.hasEOL?'\n':'')).join(''))
   }finally{page.cleanup()}
  }
  return normalizeSearch(pages.join('\n').replace(/(\p{L})-\n(?=\p{Ll})/gu,'$1').replace(/(\p{Script=Han}|[ぁ-ヿ])\n(?=[\p{Script=Han}ぁ-ヿ])/gu,'$1'))
 }finally{
  signal.removeEventListener('abort',cancel)
  if(!signal.aborted)await task.destroy()
 }
}

// Keep extracted text only in this window, shared by identical PDF files.
export function useFullText(papers,enabled){
 const cache=useRef(new Map()), [,refresh]=useState(0)
 const files=new Map()
 if(enabled)for(const p of papers){
  const id=p.available&&bookId(p)
  if(id)files.set(id,p)
 }
 const key=Array.from(files.keys()).join(',')
 useEffect(()=>{
  if(!key)return
  const ctl=new AbortController(),{signal}=ctl
  async function scan(){
   for(const [id,p] of files){
    if(signal.aborted)return
    if(cache.current.has(id))continue
    let text=''
    try{text=await extract(p,signal)}catch{}
    if(signal.aborted)return
    cache.current.set(id,text)
    refresh(n=>n+1)
   }
  }
  const timer=setTimeout(scan,180)
  return ()=>{clearTimeout(timer);ctl.abort()
   for(const id of files.keys())if(!cache.current.get(id))cache.current.delete(id)
  }
 },[key])
 let done=0,failed=0
 for(const id of files.keys())if(cache.current.has(id)){
  done++
  if(!cache.current.get(id))failed++
 }
 return {total:files.size,done,failed,text:p=>enabled&&p.available?cache.current.get(bookId(p))||'':''}
}

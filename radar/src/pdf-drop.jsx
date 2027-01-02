import {useEffect,useRef,useState} from 'react'
import {notice} from './ui'

async function register(file){
 if(!file.size||file.size>64*1024*1024)throw Error('64 MB以下のPDFを選んでください')
 if(await file.slice(0,5).text()!=='%PDF-')throw Error('PDF形式ではありません')
 const pdf=await import('/radar/pdf.min.mjs')
 pdf.GlobalWorkerOptions.workerSrc='/radar/pdf.worker.min.mjs'
 const task=pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false})
 task.onPassword=()=>task.destroy()
 let meta
 try{
  const doc=await task.promise
  await doc.getPage(1)
  const info=(await doc.getMetadata().catch(()=>null))?.info||{}
  const clean=v=>Array.from(String(v||'').replace(/\s+/g,' ').trim()).slice(0,300).join('')
  let title=clean(info.Title)
  if(!title||/^untitled$|^Microsoft Word/i.test(title))title=clean(file.name.replace(/\.pdf$/i,''))
  meta={title,authors:clean(info.Author)}
 }catch{throw Error('PDFを読み取れません。破損やパスワードを確認してください')}
 finally{await task.destroy()}
 const res=await fetch('/radar/import-pdf',{method:'POST',headers:{'X-Desk':'1','Content-Type':'application/octet-stream','X-Paper':encodeURIComponent(JSON.stringify(meta))},body:file})
 const data=await res.json().catch(()=>null)
 if(!res.ok||!data?.papers)throw Error(data?.error||'PDFを登録できませんでした')
 return data
}

export function usePdfDrop(done){
 const callback=useRef(done),busy=useRef(false)
 callback.current=done
 const [status,show]=useState('')
 async function importFiles(files){
   if(!files.length||busy.current)return
   busy.current=true
   let next,added=0,existing=0,errors=[]
   try{
    for(const [i,file] of files.entries()){
     show('PDFを登録中　'+(i+1)+' / '+files.length)
     try{
      next=await register(file)
      if(next.imported.existing)existing++
      else added++
     }catch(err){errors.push(file.name+'　'+err.message)}
    }
    if(next)callback.current(next)
    notice('登録 '+added+'件'+(existing?'　登録済み '+existing+'件':'')+(errors.length?'　失敗 '+errors.length+'件　'+errors[0]:''),!!errors.length)
   }finally{busy.current=false;show('')}
  }
 useEffect(()=>{
  const accepts=e=>e.dataTransfer?.types.includes('Files')&&e.target.closest?.('#view-paper')&&!e.target.closest('[role="dialog"],.modal')
  function over(e){
   if(!accepts(e))return
   e.preventDefault()
   e.dataTransfer.dropEffect=busy.current?'none':'copy'
   if(!busy.current)show('PDFをドロップしてライブラリに登録')
  }
  function leave(e){if(!busy.current&&!e.relatedTarget)show('')}
  async function drop(e){
   if(!accepts(e)){leave(e);return}
   e.preventDefault()
   if(busy.current)return
   const files=Array.from(e.dataTransfer.files)
   importFiles(files)
  }
  const events={dragover:over,dragleave:leave,drop}
  for(const [key,fn] of Object.entries(events))window.addEventListener(key,fn)
  return ()=>{for(const [key,fn] of Object.entries(events))window.removeEventListener(key,fn)}
 },[])
 return {status,importFiles}
}

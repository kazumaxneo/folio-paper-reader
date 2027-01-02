import {useEffect,useRef,useState} from 'react'
import {getPDF,hash,saved} from './books'
import {notice} from './ui'

export function useOriginal(){
  const job=useRef()
  const [pending,wait]=useState('')
  useEffect(()=>()=>job.current?.abort(),[])
  async function open(p){
    job.current?.abort()
    const ctl=job.current=new AbortController(),signal=ctl.signal
    wait(p.uid)
    try{
      const file=await getPDF(p,signal)
      const id=await hash(file)
      if(saved(p)&&saved(p)!==id)throw Error('以前に紐付けたPDFと一致しません。元のPDFを読み込んでください。')
      signal.throwIfAborted()
      if(navigator.userAgent.includes('Electron/')){
        const response=await fetch('/open-original',{method:'POST',headers:{'Content-Type':'application/pdf','X-Desk':'1'},body:file,signal})
        if(!response.ok)throw Error('PDFを開けません。既定のPDFアプリを確認してください。')
      }else{
        const url=URL.createObjectURL(file)
        window.open(url,'_blank','noopener')
        setTimeout(()=>URL.revokeObjectURL(url),120000)
      }
    }catch(e){if(!signal.aborted)notice(e.message,true)}
    finally{if(job.current===ctl){job.current=null;wait('')}}
  }
  return {open,pending,cancel:()=>job.current?.abort()}
}

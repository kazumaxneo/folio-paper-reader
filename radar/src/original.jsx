import React,{useEffect,useRef,useState} from 'react'
import {FileText,Square} from 'lucide-react'
import {getPDF,hash,saved} from './books'
import {notice} from './ui'

export function useOriginal(){
  const [mode,set]=useState(()=>localStorage.getItem('radar:click')==='select'?'select':'pdf')
  const job=useRef()
  const [pending,wait]=useState('')
  useEffect(()=>()=>job.current?.abort(),[])
  function change(value){
    job.current?.abort()
    set(value)
    localStorage.setItem('radar:click',value)
  }
  async function open(p){
    job.current?.abort()
    const ctl=job.current=new AbortController(),signal=ctl.signal
    wait(p.uid)
    try{
      const file=await getPDF(p,signal)
      const id=await hash(file)
      if(saved(p)&&saved(p)!==id)throw Error('以前に紐付けたPDFと一致しません。PDFを選択し直してください。')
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
  return {open,mode,change,pending,cancel:()=>job.current?.abort()}
}

export function OriginalButton({reader,p}){
  return <div className="pdf-choice">
    {reader.pending?<button onClick={reader.cancel}><Square size={12}/>PDF取得を停止</button>:
      <button onClick={()=>reader.open(p)} title="既定のPDFビューアで開く"><FileText size={15}/>PDFを開く</button>}
    <select value={reader.mode} aria-label="文献のダブルクリック時の動作" onChange={e=>reader.change(e.target.value)}>
      <option value="pdf">ダブルクリックでPDF</option>
      <option value="select">選択のみ</option>
    </select>
  </div>
}

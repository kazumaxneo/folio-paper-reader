// Persist counts only. A per-page lock lets another tab distinguish live work
// from an interrupted tab, even after a browser crash or a long background job.
const radarProgress=(()=>{
 const owner='folio-progress-'+crypto.randomUUID()
 let release
 if(navigator.locks)navigator.locks.request(owner,()=>new Promise(end=>{release=end})).catch(()=>{})
 const running=s=>['実行中','待機中','停止中'].includes(s)
 const mine=new Set()
 function update(id,fn){
  if(!/^pdf-[a-f0-9]{64}$/.test(id))return
  try{
   const key='radar:progress:'+id
   const old=localStorage.getItem(key),data=JSON.parse(old||'{}')
   fn(data)
   const next=JSON.stringify(data)
   if(next===old)return
   localStorage.setItem(key,next)
   if(Object.values(data).some(v=>v?.owner===owner))mine.add(id)
   else mine.delete(id)
  }catch{/* A full local store must not interrupt translation or artwork. */}
 }
 function item(state,done,total,skipped=0){
  return {state,done,total,skipped,...(running(state)?{owner}:{})}
 }
 function saved(id,counts){
  update(id,d=>{
   if(d.text?.owner&&d.text.owner!==owner)return
   d.text=item('',counts.done,counts.total,counts.skipped)
  })
 }
 function job(x){
  if(!x.book||!['translate','outline','images','atlas','studio'].includes(x.key))return
  update(x.book,d=>{
   if(x.key==='translate'){
    if(custom?.id!==x.book)return
    if(!x.wasActive&&x.state==='停止'&&d.text?.owner&&d.text.owner!==owner)return
    // A single section or one repaired sentence can finish before the paper.
    const n=imp.translationCounts()
    d.text=item(x.state,n.done,n.total,n.skipped)
   }else{
    const single=x.key==='studio'
    d[x.key]=item(x.state,single?(x.state==='完了'?1:0):x.done,single?1:x.total)
   }
  })
 }
 function batch(id,counts,textState,artState){
  update(id,d=>{
   const {translated,total,skipped,artDone,artTotal,missedArt,listed}=counts
   const complete=total>0&&translated===total
   d.text=item(complete?'完了':textState,translated,total,skipped)
   if(listed!=null)d.outline=item(listed===total?'完了':textState,listed,total,skipped)
   if(artState&&artTotal)d.batchArt=item(artDone===artTotal?'完了':artState,artDone,artTotal,missedArt)
  })
 }
 function end(id,state){
  update(id,d=>{
   for(const v of Object.values(d)){
    if(v?.owner!==owner)continue
    delete v.owner
    v.state=state
   }
  })
 }
 addEventListener('pagehide',()=>{
  for(const id of mine)end(id,'停止')
  release?.()
 })
 return {job,saved,batch,end}
})()

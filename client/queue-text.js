// This reader has its own document context. Never import the ordinary batch queue.
const libraryText={
 async choices(){
  await modelsReady
  return [...localChoices.filter(([id])=>installedModels.includes(id)),
    ...(codexState==='ready'?[['codex','Codex（ChatGPT 契約）']]:[])]
 },
 async translate(file,model,signal,report){
  if(!model||!(await libraryText.choices()).some(([id])=>id===model))
   throw Error('選択した翻訳モデルを利用できません。')
  const before=chosenModel
  const job={name:file.name}
  let state='エラー'
  try{
   signal.throwIfAborted()
   chosenModel=model
   const opts={textOnly:true,art:'saved',from:'en',to:'ja',lesson:false,bullets:false}
   const result=await batchRun.execute(job,'',file,opts,signal,step=>{
    Object.assign(job,step)
    report(step)
   })
   state=result.skipped?'一部未訳':'完了'
   return result
  }finally{
   if(job.book)radarProgress.end(job.book,signal.aborted?'停止':state)
   chosenModel=before
   originals.reset()
  }
 }
}

// Resolve durable work separately from active jobs. A closing or crashed
// reader loses its page lock, so the last saved tick becomes "stopped".
export async function workIndex(ids){
 let owners
 try{
  const locks=await navigator.locks?.query()
  if(locks)owners=new Set(locks.held.map(lock=>lock.name))
 }catch{}
 const read=key=>{try{return JSON.parse(localStorage.getItem(key))}catch{return null}}
 const queue=new Map()
 for(const key of ['folio.studyQueue.v1','folio.batchQueue.v1']){
  const batch=read(key)
  if(!Array.isArray(batch?.jobs))continue
  for(const {sha,state,translated,total,skipped,artDone,artTotal,missedArt} of batch.jobs)
   queue.set('pdf-'+sha,{state,translated,total,skipped,artDone,artTotal,missedArt,art:batch.art})
 }
 return Object.fromEntries(ids.map(id=>[id,{snapshot:read('radar:progress:'+id)||{},job:queue.get(id),owners}]))
}

const active=x=>['実行中','待機中','停止中'].includes(x?.state)
function resolved(s,owners){
 return s?.owner&&owners&&!owners.has(s.owner)?{...s,state:'停止'}:s
}
function describe(kind,s,count,unit){
 const art=kind==='図解'
 const total=s?.total||0,done=s?.done??count,skipped=s?.skipped||0
 const values=total?done+'/'+total:count?count+unit:''
 const tip=kind+'　'+(values?values+(!total?'':unit)+'　':'')+(skipped?(art?'未生成 ':'未訳 ')+skipped+unit:s?.state||(!done?'未着手':''))
 const part=(label,style,short=label)=>({label,style,short,tip})
 if(active(s)){
  const action=s.state==='待機中'?'待機':s.state==='停止中'?'停止中':art?'生成中':'翻訳中'
  return part((s.state==='実行中'?action:kind+action)+(total?' '+values:''),'live',action)
 }
 if(skipped)return part((art?'未生成 ':'未訳 ')+skipped+unit,'alert',art?'未生成':'未訳')
 if(s?.state==='エラー')return part(kind+'要確認','alert','要確認')
 if(total>0&&done===total&&count>=done)return part(kind+'済','done','済')
 if(s?.state==='停止'||s?.state==='一時停止')return part(kind+'停止'+(total?' '+values:''),'paused','停止')
 if(count||done)return part(kind+' '+(values||count+unit),'partial','一部')
 return part(kind+'未着手','idle','未着手')
}
export function paperStatus({snapshot={},job,owners,translations=0,figures=0,queued=false}={}){
 const state=k=>resolved(snapshot[k],owners)
 const prior=(done,total,skipped)=>({done,total,skipped,state:job.state==='error'?'エラー':job.state==='done'?'完了':'停止'})
 const text=state('text')||(job?.total?prior(job.translated,job.total,job.skipped):null)
 let art=['atlas','images','studio','batchArt'].map(state).filter(Boolean)
 if(!art.length&&job?.artTotal&&job.art!=='saved')art=[prior(job.artDone,job.artTotal,job.missedArt)]
 const relevant=art.find(active)||art.find(x=>x.state==='エラー'||x.skipped)||art.find(x=>x.done<x.total)||art[0]
 const tx=describe('翻訳',text,translations,'区分')
 const pic=describe('図解',relevant,figures,'枚')
 const outline=state('outline')
 const more=active(outline)?'箇条書き'+(outline.state==='待機中'?'待機':'作成中'):
  outline&&(outline.state==='エラー'||outline.done<outline.total)?'箇条書き未完':''
 const live=active(text)||active(relevant)||active(outline)
 const waiting=!live&&(job?.state==='ready'||(!job&&queued&&!text&&!art.length))
 const pending=waiting?'一括処理待ち':''
 const issue=!live&&!pending&&job?.state==='error'?'一括処理エラー':''
 const finished=!live&&!more&&!pending&&!issue&&tx.style==='done'&&pic.style==='done'
 const idle=tx.style==='idle'&&pic.style==='idle'&&!more&&!issue&&!pending
 const status=(issue&&!translations&&!figures?issue:'')||(finished?'すべて完了':pending&&!translations&&!figures?'一括処理待ち':idle?'未着手':'')
 const info=[tx.tip,pic.tip,more,pending,issue,translations?'訳 '+translations+'区分':'',figures?'図 '+figures+'枚':''].filter(Boolean).join(' / ')
 return {tx,pic,more:more||issue,info,status,finished,live,idle,waiting,partial:!finished&&!idle&&!live&&!waiting}
}

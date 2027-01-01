'use strict'
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const {runInNewContext}=require('node:vm')

async function test(){
 const {paperStatus}=await import('../radar/src/folio-state.mjs')
 const data=new Map(),id='pdf-'+'a'.repeat(64),other='pdf-'+'b'.repeat(64)
 const key='radar:progress:'+id
 const progress=runInNewContext(readFileSync(join(__dirname,'../client/radar-progress.js'),'utf8')+'\nradarProgress',{
  localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},
  crypto:{randomUUID:()=> 'test-window'},navigator:{},addEventListener(){},
  custom:{id},imp:{translationCounts:()=>({done:1,total:3,skipped:0})}
 })
 const snapshot=()=>JSON.parse(data.get(key))
 const status=(args={})=>paperStatus({snapshot:snapshot(),translations:3,figures:2,...args})
 assert.ok(paperStatus().idle)
 assert.ok(paperStatus({job:{state:'ready'}}).waiting)
 assert.equal(paperStatus({translations:1,figures:2}).finished,false)
 progress.job({book:id,key:'translate',state:'実行中',done:1,total:1,title:'private heading'})
 progress.job({book:id,key:'atlas',state:'実行中',done:1,total:2})
 assert.ok(status().live)
 assert.equal(status().tx.label,'翻訳中 1/3')
 assert.equal(status().pic.label,'生成中 1/2')
 assert.equal(status({owners:new Set()}).live,false)
 assert.equal(status({owners:new Set()}).pic.style,'paused')
 assert.ok(!data.get(key).includes('private heading'))
 progress.job({book:id,key:'translate',state:'完了',done:1,total:1})
 assert.equal(status().tx.style,'partial')
 progress.saved(id,{done:3,total:3,skipped:0})
 assert.equal(status().tx.style,'done')
 assert.equal(status().pic.style,'live')
 progress.job({book:id,key:'atlas',state:'完了',done:2,total:2})
 assert.equal(status().status,'すべて完了')
 assert.equal(status({translations:0}).finished,false)
 assert.equal(status({figures:0}).finished,false)
 progress.job({book:other,key:'atlas',state:'エラー',done:0,total:4})
 assert.equal(status().finished,true)
 const counts={total:127,translated:126,listed:126,skipped:1,artDone:2,artTotal:3,missedArt:1}
 progress.batch(id,counts,'完了','完了')
 assert.equal(status().tx.style,'alert')
 assert.equal(status().pic.style,'alert')
 assert.equal(status().finished,false)
 progress.batch(id,{...counts,skipped:0,missedArt:0},'実行中','実行中')
 assert.equal(status().live,true)
 progress.end(id,'停止')
 assert.equal(status().live,false)
 assert.equal(status().partial,true)
 progress.batch(id,{...counts,translated:127,listed:127,artDone:3,skipped:0,missedArt:0},'完了','完了')
 assert.equal(status({translations:127,figures:3}).finished,true)
 console.log('PASS paper status, simultaneous jobs, partial translation, missing illustrations, interrupted tabs, batch recovery')
}
test().catch(e=>{console.error(e);process.exitCode=1})

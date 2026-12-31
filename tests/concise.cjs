'use strict'
const assert=require('node:assert/strict')
const {shorten}=require('../server/concise.cjs')

module.exports=async({post,runner,codex,completion})=>{
  const study='本研究では、4週間後の正答率は対照群の62%から介入群の78%に上昇した（p = 0.013）。'
  const edited=study.replace('本研究では、','')
  const nullResult='8週間後には両群の間に有意な差は認められなかった。'
  const hedge='このことから、効果は短期に限られる可能性があると考えられる。'
  const lines=[study,nullResult,hedge]
  assert.deepEqual(shorten(lines,[[1,edited]]),[edited,nullResult,hedge])
  for(const replacement of [
    edited.replace('78%','87%'),edited.replace('上昇','低下'),edited.replace('週間','日間'),
    edited.replace('0.013','0.031'),edited.replace('対照群','介入群'),edited.replace('から','まで'),
    '正答率は上昇した。','',edited+'\n# extra'
  ])assert.deepEqual(shorten(lines,[[1,replacement]]),lines)
  assert.deepEqual(shorten(lines,[
    [2,nullResult.replace('認められなかった','認められた')],
    [3,hedge.replace('と考えられる','')],[4,'存在しない文。']
  ]),lines)
  const only='本研究では、最も暗い画面で弧を描いたのは12人のうち2人だけだった。'
  assert.deepEqual(shorten([only],[[1,only.replace('だけ','')]]),[only])
  const compare='本研究では、4週間後の正答率でA群がB群をわずかに上回った。'
  const compact=compare.replace('本研究では、','')
  assert.deepEqual(shorten([compare],[[1,compact]]),[compact])
  for(const bad of [compact.replace('A群がB群を','A群をB群が'),compact.replace('わずかに','')]){
    assert.deepEqual(shorten([compare],[[1,bad]]),[compare])
  }
  const caveat='この差は追跡期間の影響で過大である可能性がある。'
  assert.deepEqual(shorten([caveat],[]),[caveat])
  assert.deepEqual(shorten(lines,[[1,edited],[1,edited]]),lines)
  const multi='Discussion\n本研究では、新しい条件を加えて比較した。\n'
  assert.deepEqual(shorten([multi],[[1,multi.slice(11)]]),[multi])
  const many=Array(40).fill('本研究においては、測定を行った。')
  const result=shorten(many,[]).join('')
  assert.ok(result.length<many.join('').length&&result.length>=.8*many.join('').length)

  const oldLocal=runner.complete,oldCloud=codex.answer
  try{
    let count=0
    const fake=messages=>{
      count++
      assert.match(messages[0].content,/edits/)
      assert.ok(messages[1].content.includes(nullResult))
      return JSON.stringify({title:'学習効果',levels:[1,2,1],edits:[[1,edited],[2,'差はあった。']]})
    }
    runner.complete=async(_,messages)=>completion(fake(messages))
    codex.answer=async messages=>fake(messages)
    for(const provider of ['local','codex']){
      const r=await post('/outline',{provider,concise:true,sentences:lines})
      assert.equal(r.status,200)
      assert.deepEqual(await r.json(),{title:'学習効果',levels:[1,2,1],lines:[edited,nullResult,hedge]})
    }
    assert.equal((await post('/outline',{provider:'local',model:'hy18',concise:true,sentences:lines})).status,400)
    assert.equal((await post('/outline',{concise:'yes',sentences:lines})).status,400)
    assert.equal(count,2)
    runner.complete=async()=>completion(JSON.stringify({title:'比較',levels:[1,2,3],edits:[[1,edited]]}))
    const flat=await post('/outline',{concise:true,sentences:lines})
    assert.deepEqual(await flat.json(),{title:'比較',levels:[1,1,1],lines:[edited,nullResult,hedge]})
    runner.complete=async()=>completion(JSON.stringify({title:'比較',levels:[1,2,2]}))
    assert.equal((await post('/outline',{concise:true,sentences:lines})).status,422)
    const standard=await post('/outline',{sentences:lines})
    assert.deepEqual(await standard.json(),{title:'比較',levels:[1,2,2]})
  }finally{runner.complete=oldLocal;codex.answer=oldCloud}
  console.log('PASS concise outlines, length limit, evidence, malformed edits, local and Codex routing')
}

'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')

// Small PDF coordinate fixture: no external paper, images or model calls.
module.exports=()=>{
  const rows=[
    ['Light','Readers','Speed','Accuracy (%)'],
    ['Low','22','187','88.0'],
    ['Medium','24','214','93.2'],
    ['High','21','203','91.1']
  ]
  const cell=(s,x,y)=>({x,r:x+5*s.length,y,t:y-8,b:y+2,s})
  const cells=[cell('Table 1. Reading performance',10,12),...rows.flatMap((line,i)=>line.map((s,j)=>cell(s,j*75+10,i*16+32)))]
  const f={title:'表 1',body:'A sample table',key:'tbl1_7',p:1,table:true}
  const crop={x:5,y:0,w:300,h:90}
  const img={...crop,crop}
  const artURLs=new Map(),artSlots=new Map()
  const sources=[f,{title:'図1',body:'A sample figure',key:'u1f1',p:1,n:1}]
  const tables={lookup:k=>k===f.key?f:null,cells:()=>cells}
  const scope={tables,artURLs,artSlots,esc:String,matchMedia:()=>({matches:false}),idKey:()=>1,
    imp:{targetLanguage:()=>'日本語'},get:()=>({keys:sources.map(x=>x.key),styles:['callouts','chart']})}
  const files=['table-reader','art-options','atlas','figure-reader']
  const code=files.map(s=>fs.readFileSync(path.join(__dirname,'../client',s+'.js'),'utf8')).join('\n;\n')
  const api=vm.runInNewContext(code+'\n;({tableReader,makeSupplement,drawingVersions,versionBar,atlas})',scope)
  scope.supplementSources=()=>sources
  const model=()=>api.tableReader.create(f,img).cards
  const [intro,horiz,vert]=model()
  assert.equal(intro.original.title,'Reading performance')
  assert.match(horiz.choices[1].body,/Speed　214\nAccuracy \(%\)　93.2/)
  assert.match(vert.choices[1].body,/Low　187\nMedium　214\nHigh　203/)
  for(const c of [...horiz.choices,...vert.choices]){
    const [x,y,w,h]=c.area
    assert.ok(x>=0&&y>=0&&w>0&&h>0&&x+w<=img.w&&y+h<=img.h)
  }
  assert.equal(api.tableReader.create(f,null).cards.length,1)
  assert.equal(api.tableReader.create(f,{...img,whole:true}).cards.length,1)
  cells.splice(7,1) // No imputation of missing values, no shifted headings.
  const sparse=model()[1].choices.find(r=>r.title==='Low')
  assert.equal(sparse.body,'22　·　88.0')
  assert.equal(sparse.kind,'同じ高さに並ぶ項目')
  cells.push(cell('Label spanning multiple columns',10,84),cell('Note',180,84))
  assert.equal(model().length,2)
  const slots=api.atlas.chosen(6)
  assert.equal(slots.length,2)
  assert.ok(slots.every(s=>s.table&&s.figure===f))
  assert.match(slots[0].prompt,/矢印/)
  assert.match(slots[1].prompt,/比較グラフ/)
  assert.throws(()=>api.makeSupplement(sources[1],'chart'),/原表/)
  for(const s of slots)artURLs.set(s.key,'mock')
  assert.equal(api.drawingVersions(f.key).length,2)
  assert.match(api.versionBar(slots[0].key,'inline'),/表を読む/)
  artURLs.set('u1f1','mock')
  assert.equal(api.drawingVersions('u1f1').length,1)
  assert.match(api.versionBar('u1f1','zoom'),/図を読む/)
  console.log('PASS original table axes, missing cells, source-specific prompts and saved variants')
}

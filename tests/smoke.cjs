'use strict'
// Never load real models, submit documents, use a key, or send email in CI.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const os = require('node:os')
const root = path.resolve(__dirname, '..')
const service = require('../server/service.cjs')
const runner = require('../server/local-runner.cjs')
const codex = require('../server/codex.cjs')
const budget = require('../server/budget.cjs')
const { manager } = require('../server/model-store.cjs')
const { origin } = service
const post = (url, data, headers = {}) => fetch(origin + url, {
  method: 'POST', headers: { origin, 'content-type': 'application/json', ...headers },
  body: JSON.stringify(data), signal: AbortSignal.timeout(5000)
})
const completion = content => Response.json({choices:[{finish_reason:'stop',message:{content}}]})

async function test() {
  for (const file of fs.readdirSync(path.join(root,'server')).filter(k=>k.endsWith('.cjs'))) {
    const src = fs.readFileSync(path.join(root,'server',file),'utf8')
    for (const [,name] of src.matchAll(/require\(['"]([^'"]+)['"]\)/g)) {
      require.resolve(name,{ paths:[path.join(root,'server')] })
    }
    require('../server/'+file)
  }
  const demo = vm.runInNewContext(fs.readFileSync(path.join(root,'client/demo.js'),'utf8')+'\nexamplePaper()', {TextEncoder})
  assert.equal(demo.count,2)
  require('./table-reader.cjs')()
  assert.ok(demo.rows.every(r=>r.e&&r.j))
  assert.match(Buffer.from(demo.bytes).toString(),/^%PDF-1.4/)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'folio-check-'))
  try {
    const probe = async () => ({name:'Test',total:8192})
    const store = manager(dir,()=>true,probe)
    const setLimit = async mib => {
      const req = Object.assign([JSON.stringify({mib})], {url:'/models/limit',method:'POST',headers:{'content-type':'application/json'}})
      const res = {setHeader(){},end(){}}
      await store.route(req,res,true)
      return res.statusCode
    }
    assert.ok(await setLimit(9000) >= 400)
    assert.equal(await setLimit(2048),200)
    assert.ok((await store.info()).models.every(m=>!m.canDownload))
    assert.equal(await setLimit(3072),200)
    assert.deepEqual((await store.info()).models.filter(m=>m.canDownload).map(m=>m.id),['hy18'])
    assert.equal(await setLimit(6144),200)
    assert.deepEqual((await store.info()).models.filter(m=>m.canDownload).map(m=>m.id),['hy18','qwen17','local'])
    assert.ok((await manager(dir,()=>true,async()=>null).info()).models.every(m=>!m.canDownload))
    await require('./setup.cjs')(dir)
  } finally {
    fs.rmSync(dir,{recursive:true,force:true})
  }
  assert.throws(()=>budget.reserve('', '', {}, true))
  await service.listen()
  assert.ok(await service.exists())
  const response = await fetch(origin+'/')
  assert.equal(response.status,200)
  const html = await response.text()
  assert.ok(html.includes('pickPDF') && html.includes('examplePaper') && html.includes('atlasRail'))
  for(const id of ['setupTheme','setupMeter','modelPath','setupUse','setupStop']){
    assert.ok(html.includes('id="'+id+'"'), 'Missing model setup control: '+id)
  }
  assert.equal((await post('/translate',{}, {origin:'https://example.org'})).status,403)
  assert.equal((await post('/api-budget',{}, {'x-folio-action':'start','x-folio-cents':'0'})).status,400)
  const session = await (await post('/api-budget',{}, {'x-folio-action':'start','x-folio-cents':'1'})).json()
  assert.throws(()=>budget.reserve(session.key,'',{prompt:'a figure'},true), /予算が不足/)
  assert.equal((await post('/delivery-default',{})).status,200)
  assert.equal((await post('/ocr',{png:''})).status,422)
  const prepare={id:'invalid',installModel:true,installEngine:true}
  assert.equal((await post('/models/folder',{op:'choose'},{origin:'https://example.org'})).status,403)
  assert.equal((await post('/models/folder',{path:'../other'})).status,400)
  assert.equal((await post('/models/folder',{reveal:'../../startup'})).status,400)
  assert.equal((await post('/models/prepare',prepare,{origin:'https://example.org'})).status,403)
  assert.equal((await post('/models/prepare',prepare)).status,400)
  assert.equal((await post('/models/prepare',{...prepare,id:'local',url:'https://example.org'})).status,400)
  runner.store.verify = async id => id==='local'||id==='hy18'
  await require('./concise.cjs')({post,runner,codex,completion})
  const missing = await post('/translate',{model:'missing',text:'Example.'})
  assert.equal(missing.status,400)
  assert.match((await missing.json()).error,/ローカルモデル/)
  let answer = '星は明るい。'
  const specialist={provider:'local',model:'hy18'}
  assert.equal((await post('/ask',{...specialist,question:'Example?',quote:'Example'})).status,400)
  assert.equal((await post('/outline',{...specialist,sentences:['星。']})).status,400)
  assert.equal((await post('/translate',{...specialist,provider:'openai',text:'Hello.'})).status,400)
  const prompts=[]
  runner.complete=async(id,messages)=>{
    assert.equal(id,'hy18')
    assert.equal(messages.length,1)
    assert.equal(messages[0].role,'user')
    prompts.push(messages[0].content)
    return completion('訳'+prompts.length)
  }
  const group=await post('/translate',{...specialist,texts:['First.\n\nSecond.','Third.']})
  assert.deepEqual(await group.json(),{results:[{translation:'訳1\n\n訳2'},{translation:'訳3'}]})
  assert.match(prompts[0],/Japanese.*\n\nFirst\.$/)
  runner.complete=async()=>completion('')
  assert.equal((await post('/translate',{...specialist,text:'Empty.'})).status,422)
  let turns=0
  runner.complete=async(id,messages)=>{
    turns++
    return completion(messages.length===2?'A star is bright.':'星は明るい。')
  }
  assert.deepEqual(await (await post('/translate',{text:'A star is bright.'})).json(),{translation:answer})
  assert.equal(turns,2)
  runner.complete = async () => completion(answer)
  assert.deepEqual(await (await post('/translate',{text:'A star is bright.'})).json(),{translation:answer})
  const texts = ['First.','Second.','Third.','Fourth.','Fifth.']
  answer = JSON.stringify({rows:texts.map((_,i)=>[i+1,'結果'+i+'。'])})
  const five = await post('/translate',{texts})
  assert.equal(five.status,200)
  assert.equal((await five.json()).results.length,5)
  answer = '{}'
  assert.equal((await post('/translate',{texts})).status,422)
  answer = JSON.stringify({title:'星の見え方',levels:[1,2]})
  assert.equal((await post('/outline',{sentences:['星が明るい。','光が見える。']})).status,200)
  // A pending cloud illustration must not monopolize the local document lane.
  let release, notify
  const ready = new Promise(resolve=>{notify=resolve})
  codex.draw = async () => new Promise(resolve=>{release=resolve;notify()})
  const image = post('/illustrate',{provider:'codex',prompt:'Example'})
  await Promise.race([ready,image.then(()=>assert.fail('Unexpected image response'))])
  try {
    answer = '夜空の星。'
    assert.equal((await post('/translate',{text:'A star.'})).status,200)
    assert.equal((await post('/illustrate',{provider:'codex',prompt:'Busy'})).status,409)
  } finally {
    release({image:'fixture'})
    await image
  }
  assert.equal((await (await fetch(origin+'/busy')).json()).busy,false)
  console.log('PASS  startup, PDF sample, GPU limits, budgets, translation, outlines, job lanes')
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(service.stop)

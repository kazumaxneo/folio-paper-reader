'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {EventEmitter}=require('node:events')
const {createHash}=require('node:crypto')
const {manager}=require('../server/model-store.cjs')
const {runtime}=require('../server/llama-runtime.cjs')
const catalog=require('../server/model-catalog.cjs')

module.exports=async function testSetup(base){
  const dir=fs.mkdtempSync(path.join(base,'setup with spaces-'))
  const card=async()=>({name:'Test',total:32768})
  const {models}=await manager(dir,()=>false,card).info()
  assert.equal(models.length,10)
  assert.equal(models.filter(m=>m.translationOnly).length,3)
  assert.ok(models.every(m=>m.canDownload&&m.description&&!m.installed))
  for(const [key,arch] of [['win32','x64'],['darwin','x64'],['darwin','arm64']]){
    assert.ok(runtime(dir,key,arch).spec?.size)
  }
  assert.equal(runtime(dir,'unknown','x64').spec,null)
  const engine=runtime(dir,'win32','x64')
  let ready=false,starts=0,requests=0
  let next='',opened=null,unloads=0
  const desktop={choose:async()=>next,open:async(...args)=>{opened=args}}
  const store=manager(dir,()=>ready,card,{runtime:engine,desktop,unload:async()=>{unloads++},activate:async id=>{starts++;return {model:id,device:'CPU'}}})
  const body={id:'hy18',installEngine:true,installModel:true}
  const folder=(data,locked)=>submit(data,locked,'/models/folder')
  async function submit(data,locked=false,url='/models/prepare'){
    const req=Object.assign([JSON.stringify(data)],{url,method:'POST',headers:{'content-type':'application/json'}})
    let raw=''
    const res=Object.assign(new EventEmitter(),{setHeader(){},write(s){raw+=s},end(s){raw+=s}})
    await store.route(req,res,true,()=>locked)
    return JSON.parse(raw.trim().split('\n').at(-1))
  }
  const original=global.fetch
  const fixture=Buffer.from('mock GGUF')
  const saved={...catalog.hy18}
  const dest=path.join(dir,saved.file)
  // Offline tests only. Never fetch, extract or run a real binary.
  try{
    Object.assign(catalog.hy18,{size:fixture.length,sha:createHash('sha256').update(fixture).digest('hex')})
    const prior=process.env.FOLIO_DESKTOP_EXE
    try{
      const place=fs.mkdtempSync(path.join(base,'versions-'))
      const old=path.join(place,'Folio-3.2.2/Folio/resources/app/engine')
      const other=path.join(place,'Folio-3.2.1/Folio.app/Contents/Resources/app/engine')
      const home=path.join(place,'profile','engine')
      process.env.FOLIO_DESKTOP_EXE=path.join(place,'Folio-3.3.0','Folio','Folio.exe')
      for(const d of [old,other])fs.mkdirSync(d,{recursive:true})
      const bad=Buffer.alloc(fixture.length,99)
      fs.writeFileSync(path.join(old,saved.file),bad)
      fs.writeFileSync(path.join(other,saved.file),fixture)
      const versions=manager(home,()=>true,card)
      const model=(await versions.info()).models.find(m=>m.id==='hy18')
      assert.equal(model.shared,path.join(other,saved.file))
      assert.ok(model.installed&&!model.canDownload)
      assert.ok(!fs.existsSync(home))
      fs.writeFileSync(model.shared,bad)
      assert.equal(await versions.verify('hy18'),false)
      assert.deepEqual(fs.readFileSync(path.join(old,saved.file)),bad)
    }finally{
      if(prior===undefined)delete process.env.FOLIO_DESKTOP_EXE
      else process.env.FOLIO_DESKTOP_EXE=prior
    }
    global.fetch=async url=>{
      requests++
      assert.ok(['github.com','huggingface.co'].includes(url.hostname))
      return new Response(fixture)
    }
    assert.ok((await submit(body,true)).error)
    assert.ok((await submit({...body,id:'../x'})).error)
    assert.ok((await submit({...body,installModel:false})).error)
    assert.ok((await submit({...body,installEngine:false})).error)
    assert.equal(requests,0)
    const bad=await submit(body)
    assert.match(bad.error,/照合/)
    assert.equal(requests,1)
    assert.deepEqual(fs.readdirSync(dir),[])
    assert.equal(starts,0)
    ready=true
    assert.equal((await submit(body)).model,'hy18')
    assert.ok(store.ready('hy18'))
    assert.equal(requests,2)
    assert.equal((await submit({...body,installModel:false,installEngine:false})).done,true)
    assert.equal(requests,2)
    assert.equal(starts,2)
    assert.deepEqual((await store.info()).folder,{path:dir,isDefault:true,available:true})
    assert.equal((await folder({op:'choose'})).changed,false)
    assert.equal(unloads,0)
    assert.ok((await folder({path:base})).error)
    assert.ok((await folder({reveal:'../other'})).error)
    assert.equal(opened,null)
    await folder({reveal:'hy18'},true)
    assert.deepEqual(opened,[dir,dest])
    assert.ok((await folder({op:'release'},true)).error)
    assert.ok((await folder({op:'release'})).released)
    assert.equal(unloads,1)
    next=dest
    assert.ok((await folder({op:'choose'})).error)
    next=fs.mkdtempSync(path.join(base,'保存先 & files-'))
    const custom=fs.realpathSync(next)
    assert.ok((await folder({op:'choose'},true)).error)
    assert.equal(store.modelPath('hy18'),dest)
    assert.equal((await folder({op:'choose'})).changed,true)
    assert.equal(unloads,2)
    assert.equal(store.ready('hy18'),false)
    assert.ok((await folder({reveal:'hy18'})).error)
    assert.deepEqual((await store.info()).folder,{path:custom,isDefault:false,available:true})
    assert.equal((await submit(body)).model,'hy18')
    assert.equal(requests,3)
    const other=path.join(custom,saved.file)
    assert.equal(store.modelPath('hy18'),other)
    assert.deepEqual(fs.readFileSync(other),fixture)
    assert.deepEqual(fs.readFileSync(dest),fixture)
    const restored=manager(dir,()=>true,card)
    assert.deepEqual(await restored.list(),['hy18'])
    assert.equal(restored.modelPath('hy18'),other)
    assert.throws(()=>restored.modelPath('../x'))
    await folder({op:'open'})
    assert.deepEqual(opened,[custom,undefined])
    await folder({reveal:'hy18'})
    assert.deepEqual(opened,[custom,other])
    fs.renameSync(next,next+'-detached')
    const unavailable=await store.info()
    assert.equal(unavailable.folder.path,custom)
    assert.equal(unavailable.folder.available,false)
    assert.ok(unavailable.models.every(m=>!m.installed&&!m.canDownload))
    assert.ok((await submit(body)).error)
    assert.equal(fs.existsSync(next),false)
    assert.equal(requests,3)
    assert.equal((await folder({op:'default'})).changed,true)
    assert.equal(store.modelPath('hy18'),dest)
    assert.equal(await store.verify('hy18'),true)
    assert.ok((await manager(dir,()=>true,card).info()).folder.isDefault)
    assert.deepEqual(fs.readFileSync(path.join(next+'-detached',saved.file)),fixture)
    console.log('PASS  native folder actions, path persistence, missing drive, separate weights and reset')
    fs.writeFileSync(dest,'different')
    // Ensure a distinct timestamp even on filesystems that coalesce rapid writes of equal size.
    fs.utimesSync(dest,1,1)
    assert.equal(store.ready('hy18'),false)
    assert.ok((await submit(body)).error)
    assert.equal(fs.readFileSync(dest,'utf8'),'different')
    fs.unlinkSync(dest)
    let entered
    const pending=new Promise(resolve=>{entered=resolve})
    global.fetch=async (url,{signal})=>new Promise((resolve,reject)=>{
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true})
      entered()
    })
    const work=submit(body)
    await pending
    assert.ok(store.busy())
    assert.ok((await folder({op:'choose'})).error)
    assert.ok((await submit(body)).error)
    store.stop()
    assert.ok((await work).error)
    assert.equal(store.busy(),false)
    assert.deepEqual(fs.readdirSync(dir),[])
    assert.equal(starts,3)
  }finally{
    global.fetch=original
    Object.assign(catalog.hy18,saved)
  }
  console.log('PASS  model catalog, consent, checksums, activation, existing weights, cancellation and cleanup')
}

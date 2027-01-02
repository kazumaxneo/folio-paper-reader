// Run against a clean desktop build. All translation and capability responses are fixtures.
const { _electron }=require('../.build/node_modules/playwright-core')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto')
const build=path.resolve(__dirname,'../.build')
const base=fs.mkdtempSync(build+'/translate-')
function pdf(name){
 const stream='BT /F1 12 Tf 45 720 Td ('+name+' is a paper about the seasonal changes in the ocean and in coastal waters.) Tj ET'
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream']
 let data='%PDF-1.4\n',offsets=[]
 objects.forEach((o,i)=>{offsets.push(data.length);data+=(i+1)+' 0 obj\n'+o+'\nendobj\n'})
 const start=data.length
 return Buffer.from(data+'xref\n0 6\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n')
}
const pdfs={}
fs.mkdirSync(base+'/PDF')
const papers=['Ocean','Coast','Lake'].map(title=>{
 const bytes=pdf(title),sha=crypto.createHash('sha256').update(bytes).digest('hex')
 fs.writeFileSync(base+'/PDF/'+sha+'.pdf',bytes)
 pdfs[title]={sha}
 return {uid:title,title,authors:'A Smith',date:'2025-01-01',abstract:'water',topics:['Test'],journal:'Test',doi:'',url:'',openPDF:[]}
})
fs.writeFileSync(base+'/papers.json',JSON.stringify({papers,pdfs,topics:[['Test','water']],auto:false,background:false,days:365,saved:[],seen:[],notes:{},summaries:{},ratings:{},last:'',errors:[],history:{}}))
let app,p
const launch=async()=>{
 app=await _electron.launch({executablePath:process.env.FOLIO_TEST_EXE||path.join(build,process.platform==='win32'?'Windows-x64/Folio/Folio.exe':('macOS-'+process.arch+'/Folio.app/Contents/MacOS/Folio')),args:['--user-data-dir='+base+'/profile'],env:{...process.env,FOLIO_RADAR_HOME:base,FOLIO_BATCH_DIR:path.join(base,'editions')},timeout:24000})
 p=await app.firstWindow({timeout:8000})
 p.setDefaultTimeout(7000)
 p.on('pageerror',e=>console.error('pageerror',e.message))
 p.on('dialog',d=>d.accept())
 await p.locator('.entry').first().waitFor()
}
async function run(){
 await launch()
 let hold=false
 const calls=[]
 await p.route('**/*',async r=>{
  const u=new URL(r.request().url())
  if(u.pathname==='/capabilities')return r.fulfill({json:{codex:'ready',localModels:[],codexModels:[]}})
  if(u.pathname==='/translate'){
   if(hold){
    await new Promise(ok=>setTimeout(ok,650))
    return r.abort().catch(()=>{})
   }
   const data=r.request().postDataJSON()
   assert.equal(data.provider,'codex')
   calls.push((data.text||data.texts.join(' ')).split(' ')[0])
   const result={translation:'本論文では海洋と沿岸水域の季節変動について検討しています。'}
   return r.fulfill({json:data.texts?{results:data.texts.map(()=>result)}:result})
  }
  if(/image|illustration|draw|artwork/.test(u.pathname)){calls.push('unexpected-art');return r.abort()}
  return r.continue()
 })
 const style=()=>p.locator('.paper-lines h3').first().evaluate(e=>[getComputedStyle(e).fontSize,getComputedStyle(e).fontWeight])
 assert(+((await style())[1])>=700)
 await p.getByLabel('一覧を拡大').click()
 assert.equal((await style())[0],'16px')
 for(const name of ['Ocean','Lake'])await p.locator('.entry').filter({hasText:name}).locator('input[type=checkbox]').check()
 await p.screenshot({path:base+'/queue.png'})
 // Top-level translation moved into Folio. Exercise the reader's text-only engine directly.
 assert.equal(await p.locator('.text-panel,.title-tools').count(),0)
 await p.getByLabel('キーワード検索').fill('seasonal')
 assert.equal(await p.locator('.entry').count(),0)
 await p.getByLabel('PDF全文も含める').check()
 await p.locator('.field-filters small').filter({hasText:'PDF検索完了 3件'}).waitFor()
 assert.equal(await p.locator('.entry').count(),3)
 await p.locator('.field-filters button').click()
 await p.evaluate(()=>{
   const frame=document.createElement('iframe')
   frame.id='text-test';frame.hidden=true;frame.src='/?v=2.22#library-text'
   document.body.append(frame)
 })
 await p.waitForFunction(()=>document.querySelector('#text-test').contentWindow.libraryText)
 const translate=names=>p.evaluate(async inputs=>{
   const w=document.querySelector('#text-test').contentWindow
   const ctl=window.testCancel=new AbortController()
   for(const [name,sha] of inputs){
     const r=await fetch('/radar/pdf',{method:'POST',headers:{'X-Desk':'1','Content-Type':'application/json'},body:JSON.stringify({sha})})
     const file=new w.File([await r.blob()],name+'.pdf',{type:'application/pdf'})
     try{await w.libraryText.translate(file,'codex',ctl.signal,()=>{})}
     catch(e){if(ctl.signal.aborted)return 'stopped';throw e}
   }
   return 'done'
 },names.map(name=>[name,pdfs[name].sha]))
 assert.equal(await translate(['Ocean','Lake']),'done')
 assert.deepEqual(calls,['Ocean','Lake'])
 assert.equal(await translate(['Ocean','Lake']),'done')
 assert.deepEqual(calls,['Ocean','Lake'])
 await p.locator('.entry').filter({hasText:'Coast'}).locator('input[type=checkbox]').check()
 hold=true
 const request=p.waitForRequest('**/translate')
 const pending=translate(['Coast'])
 await request
 await p.evaluate(()=>window.testCancel.abort())
 assert.equal(await pending,'stopped')
 assert.deepEqual(calls,['Ocean','Lake'])
 await app.close()
 await launch()
 assert.equal(await p.locator('.entry input:checked').count(),3)
 assert.equal((await style())[0],'16px')
 console.log('PASS',calls,base)
}
run().catch(async e=>{
 console.error(String(e).slice(0,550),base)
 if(p&&!p.isClosed()){await p.screenshot({path:base+'/fail.png'})}
 process.exitCode=1
}).finally(async()=>{if(app)await app.close().catch(()=>{})})

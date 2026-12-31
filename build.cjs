'use strict'
const fs=require('fs'),path=require('path')
process.chdir(__dirname)
const read=p=>fs.readFileSync(p,'utf8'),data=p=>fs.readFileSync(p).toString('base64')
const modules='node_modules/',dest='dist/',json=x=>JSON.stringify(x).replace(/</g,'\\u003c')
const list=['noto-serif-jp','noto-sans-jp','inter','source-serif-4'].map(x=>modules+'@fontsource-variable/'+x+'/')
let fonts=''
for(const dir of list.slice(0,2))fonts+=read(dir+'index.css').replace(/url\(\.\/([^)]+)\)/g,(_,p)=>'url(data:font/woff2;base64,'+data(dir+p)+')')
for(const [dir,face,f] of [[list[2],'Inter','inter'],[list[3],'Source Serif 4','source-serif-4']])for(const style of ['normal','italic'])fonts+='@font-face{font-family:"'+face+'";font-style:'+style+';font-weight:100 900;src:url(data:font/woff2;base64,'+data(dir+'files/'+f+'-latin-wght-'+style+'.woff2')+') format("woff2")}'
const lic=[...list,modules+'lucide-static/',modules+'pdfjs-dist/'].map(p=>p.split('/').at(-2)+'\n\n'+read(p+'LICENSE')).join('\n\n')
const icons=s=>s.replace(/@([a-z0-9-]+)@/g,(_,icon)=>read(modules+'lucide-static/icons/'+icon+'.svg').replace(/<!--[\s\S]*?-->/g,'').replace(/\s+/g,' ').trim())
const css=["frame.css", "ai.css", "book.css", "more.css", "guides.css", "local.css", "studio.css", "plates.css", "design.css", "panes.css", "figure-edit.css", "reader26.css", "polish26.css", "folio27.css", "folio28.css", "folio29.css", "folio32.css", "figure-entry.css", "study.css", "library34.css", "workbench.css", "summary.css", "setup.css", "example.css"].map(k=>read('client/'+k)).join('\n')
const assets="const lic="+json(lic)+",pdfModule='"+data(modules+'pdfjs-dist/build/pdf.min.mjs')+"',pdfWorker='"+data(modules+'pdfjs-dist/build/pdf.worker.min.mjs')+"';"
const figureView='const figureLayout='+json(icons(read('client/figure-reader.html').replace('__STYLE__',()=>read('client/depth.css')+read('client/figure-reader.css'))))
const boot="if(location.protocol==='file:')document.body.classList.add('static');if(/Mac/.test(navigator.platform))$('key').textContent='⌘ K';initDesign();initPanes();lumen.init();credits.init();compact.init();(async()=>{document.body.classList.add('welcome');await imp.library();window.folioReady=true})()"
const scripts=["demo.js", "example.js", "viewer.js", "base.js", "scholar.js", "plates29.js", "tables.js", "references28.js", "flow28.js", "translation32.js", "readable.js", "biblio.js", "prose30.js", "typeset.js", "originals.js", "figure-panels.js", "table-reader.js", "figure-reader.js", "compact27.js", "art-options.js", "atlas.js", "pricing.cjs", "credits.js", "sheets.js", "reader.js", "import.js", "ai.js", "models.js", "guides.js", "figure-edit.js", "lens26.js", "design.js", "panes.js", "jobs.js", "motion26.js", "outline.js", "delivery.js", "teacher.js", "batch-run.js", "batch-home.js", "voice.js", "model-setup.js"]
const catalog=require('./server/model-catalog.cjs')
const localCatalog=Object.entries(catalog).map(([id,{name,description,translationOnly}])=>({id,name,description,translationOnly:!!translationOnly}))
const code=[figureView,assets,'const localCatalog='+json(localCatalog),"const paper=[],figs=[],basePDF='',sampleCover=''",...scripts.map(p=>icons(read(p==='pricing.cjs'?'server/'+p:'client/'+p))),'const modelsReady=initModels()',boot].join('\n;\n')
new Function(code)
const html=icons(read('client/layout.html')).replace('__STYLE__',()=>fonts+css).replace('__SCRIPT__',()=>code)
fs.mkdirSync(dest,{recursive:true})
fs.writeFileSync(dest+'Folio.html',html)
console.log('Built dist/Folio.html')

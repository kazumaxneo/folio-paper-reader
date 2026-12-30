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
const css=['frame','ai','book','more','guides','local','design','panes','example'].map(k=>read('client/'+k+'.css')).join('\n')
const assets="const lic="+json(lic)+",pdfModule='"+data(modules+'pdfjs-dist/build/pdf.min.mjs')+"',pdfWorker='"+data(modules+'pdfjs-dist/build/pdf.worker.min.mjs')+"';"
const code=[assets,...['viewer','base','demo','reader','import','ai','models','design','panes','example'].map(k=>icons(read('client/'+k+'.js'))),"initDesign();initPanes();initModels();usePaper(examplePaper()).then(()=>{window.folioReady=true;document.fonts.ready.then(progress)})"].join('\n;\n')
new Function(code)
const html=icons(read('client/layout.html')).replace('__STYLE__',()=>fonts+css).replace('__SCRIPT__',()=>code)
fs.mkdirSync(dest,{recursive:true})
fs.writeFileSync(dest+'Folio.html',html)
console.log('Built dist/Folio.html')

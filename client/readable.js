// Classify PDF.js lines without mutating the saved text or the indices used by notes and translations.
const readable=(()=>{
 let index=new WeakMap(),count=0
 const tidy=()=>pref.tidyPdf!==false
 const raw=r=>tables.text(r)||''
 const text=r=>flow28.text(r)
 const source=r=>typeset.source(r)
 const uncut=r=>tidy()?(index.get(r)?.text??raw(r)):raw(r)
 const caption=/^(?:table|fig(?:ure)?\.?|表|図)\s*[A-Z]?\d+/i
 const margin=/^(?:\d{1,6}\s*)?Page\s*(\d+)\s*of\s*(\d+)(.*)$/i
 function header(line,p,total){
   const m=margin.exec(line)
   if(!m||+m[1]!==p||+m[2]!==total)return false
   return !m[3].trim()||/^\s*(?:\d{1,6})?\s*[^!?。]{0,95}\(\d{4}\)\s*\d+\s*:\s*[\d–-]+\s*$/.test(m[3])
 }
 function inspect(book){
   index=new WeakMap();count=0
   if(!book)return
   const pages=new Map()
   for(const r of book.rows){
     if(!pages.has(r.p))pages.set(r.p,[])
     const a=pages.get(r.p)
     for(const s of raw(r).split(/\n+/)){
       const line=s.trim()
       if(line)a.push({r,line})
     }
   }
   for(const [p,a] of pages){
     for(let j=0;j<a.length;j++){
       if(j>2&&j<a.length-3)continue
       if(!header(a[j].line,p,book.count))continue
       a[j].margin=true
       for(const b of [a[j-1],a[j+1]])if(b&&/^(?:1\s+3|[–-]?\s*\d{1,4}\s*[–-]?)$/.test(b.line)&&(/1\s+3/.test(b.line)||Number(b.line)===p))b.margin=true
     }
     // Require a sustained run of fragments. End the run at prose, a heading or a caption.
     const short=s=>s.length<=45&&s.split(/\s+/).length<=6&&!/[.!?。！？:：][”")’\]]*$/.test(s)&&
       !caption.test(s)&&!/^(?:abstract|introduction|methods|results|discussion|conclusions?|references|acknowledg(?:e)?ments|keywords|要旨|背景|結論|考察|結果|引用文献)$/i.test(s)
     let first=-1,anchor=-20
     for(let j=0;j<=a.length;j++){
       const b=a[j]
       if(b&&!b.margin&&short(b.line)){
         if(first<0)first=j
         continue
       }
       if(first>=0){
         const run=a.slice(first,j),n=run.length
         const tiny=run.filter(x=>x.line.length<=16&&x.line.split(/\s+/).length<=2).length
         const labels=run.filter(x=>/[\d%≤<>±=]|^[-‐–+]|^[A-Z]{2,7}$/.test(x.line)).length
         const table=first-anchor<=2
         if((table&&n>=10&&labels>=2&&tiny>=4)||(n>=12&&tiny>=n*.63&&labels>=n*.18)||(n>=16&&tiny>=n*.9)){
           // Preserve an isolated short table title on the next line.
           if(table&&first===anchor+1&&/^(?:table|表)\s*[A-Z]?\d+$/i.test(a[anchor].line)&&run[0].line.split(/\s+/).length>=4)run.shift()
           for(const x of run)x.cell=true
         }
         first=-1
       }
       if(b&&caption.test(b.line))anchor=j
     }
     // Uncertain entries in a table may end with a question mark.
     for(let j=0;j<a.length;j++){
       const b=a[j]
       if(b.cell||b.margin||!/^.{0,36}\?$/.test(b.line)||b.line.split(/\s+/).length>4)continue
       if(a[j-1]?.cell&&(a[j+1]?.cell||a[j-1].r===b.r))b.cell=true
     }
     const byRow=new Map()
     for(const x of a){
       if(!byRow.has(x.r))byRow.set(x.r,[])
       byRow.get(x.r).push(x)
     }
     let owner
     for(const [r,lines] of byRow){
       const hyphen=lines.some((x,i)=>x.line==='-'&&/[a-z]{3}$/.test(lines[i-1]?.line||'')&&/^[a-z]{3}/.test(lines[i+1]?.line||''))
       if(!hyphen&&!lines.some(x=>x.margin||x.cell))continue
       const clean=lines.filter(x=>!x.margin&&!x.cell).map(x=>x.line).join('\n\n').replace(/([a-z]{3})\n\n-\n\n(?=[a-z]{3})/g,'$1').replace(/([<>≤≥])\n\n(?=\d)/g,'$1 ')
       const info={text:clean,cell:lines.some(x=>x.cell)}
       if(info.cell){
         if(!owner)owner=r
         info.owner=owner
         count+=lines.filter(x=>x.cell).length
       }
       index.set(r,info)
     }
   }
 }
 function display(r){
   if(!tidy()||!index.has(r))return r
   const info=index.get(r)
   let j=r.j
   if(j&&!r.edited){
     // Older versions sometimes translated page furniture on separate lines.
     const parts=j.split(/\n+/)
     if(parts.length>1)j=parts.filter((s,i)=>i>2||(!header(s.trim(),r.p,custom.count)&&!/^(?:\d+\s*)?(?:ページ\s*\d+\s*[／/]\s*\d+|\d+\s*[／/]\s*\d+\s*ページ)[^。]{0,100}$/.test(s.trim())&&!/^1\s+3$/.test(s.trim())&&!/^(?:\d+\s*)?(?:全\s*\d+\s*ページ中\s*\d+\s*ページ|\d+\s*\/\s*\d+\s*ページ)[^。]{0,80}$/.test(s.trim()))).join('\n\n')||r.j
     if(info.cell&&j.split(/\n+/).length>=10&&info.text.split(/\n+/).length<=2&&caption.test(info.text))j=''
   }
   return {...r,e:info.text,j}
 }
 function card(r,i){
   const info=index.get(r)
   if(!tidy()||!info?.cell||info.owner!==r)return ''
   return '<div class="cellNotice">@table-2@<span>表・図の断片を非表示</span><button onclick="sourcePage('+r.p+')">原本 PDF　p. '+r.p+' @arrow-up-right@</button><button onclick="readable.reveal('+i+')">抽出文を見る</button></div>'
 }
 function reveal(i){
   const r=rows[i],pieces=rows.filter(x=>index.get(x)?.owner===r)
   popup('抽出した文字　·　p. '+r.p,'<div class="row"><button class="primary" onclick="modal.close();sourcePage('+r.p+')">原本 PDF を開く</button></div>'+pieces.map(x=>'<p class="cellText">'+esc(x.e)+'</p>'+(x.j?'<details><summary>保存済みの訳</summary><p class="cellText">'+esc(x.j)+'</p></details>':'')).join(''))
 }
 function control(){
   return '<label class="toolCheck"><input type="checkbox" id="tidyPdf" '+(tidy()?'checked ':'')+(imp.busy()?'disabled ':'')+'onchange="readable.change(this.checked)">図の断片・ページ番号を除外</label>'
 }
 function change(on){
   if(imp.busy())return
   keepLine(()=>{pref.tidyPdf=on;typeset.scan();biblio.scan();typeset.index();imp.checkSaved();apply();render();imp.restoreProgress()})
 }
 return {inspect,text,uncut,source,display,card,reveal,control,change,tidy}
})()

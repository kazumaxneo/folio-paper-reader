// Reconstruct the publisher's hanging indents before splitting bibliography entries.
const references28=(()=>{
 const numbered=/^(?:\[\s*\d{1,4}\s*\]|\d{1,4}[.)])\s*(?=(?:[a-z]{1,4}\s+)?[A-ZÀ-Þ(\u3040-\u9fff])/u
 const author=/^(?:[a-z]{1,4}\s+)?[A-ZÀ-Þ][\p{L}’'‐-]{1,}(?:,?\s+)(?:[A-ZÀ-Þ][A-Za-z.‐-]{0,4})(?:[,.\s]|$)/u
 const url=/h\s*t\s*t\s*p\s*s?\s*:\s*\/\s*\/\s*(?:d\s*o\s*i\s*\.\s*o\s*r\s*g)\s*\/.*/i
 const pack=t=>t.replace(url,m=>m.replace(/\s+/g,'')).replace(/\s+([,;])/g,'$1')
 function group(spans,head){
   const lines=[],flat=scholar.flat
   for(const r of rows){
     const a=spans.get(r)
     if(!a)continue
     const h=a.ref.match(head)
     a.title=h&&h.index===0?h[0].trim():''
     a.entries=[]
     const t=a.ref.slice(a.title.length).trim()
     if(a.implicitStart)a.title='参考文献'
     if(!t)continue
     const pg=scholar.get(r.p),offset=scholar.offset(r)
     const value=flat(t)
     const start=offset==null?-1:pg.z.indexOf(value,offset)
     if(start<0||start>=offset+flat(r.e).length){
       for(const s of t.split(/\n+|(?=\s+\[\d+\]\s+[A-Z])|(?<=\s)(?=\d{1,3}\.\s+[A-Z])/)){
         if(s.trim())lines.push({a,p:r.p,s:s.trim(),indent:null})
       }
       continue
     }
     let end=start+value.length
     const offsets=[]
     for(let j=0;j<t.length;j++)if(!/\s/.test(t[j]))offsets.push(j)
     for(const l of pg.lines){
       if(l.end<=start||l.start>=end)continue
       const s=t.slice(offsets[Math.max(l.start,start)-start],offsets[Math.min(l.end,end)-start-1]+1)
       const last=lines.at(-1)
       if(last?.line===l){
         last.s+=/[-‐]$/.test(last.s)?s:' '+s
       }else lines.push({a,line:l,p:r.p,s,x:l.x,side:l.x<pg.width*.47?0:1,h:l.h})
     }
   }
   const nums=lines.filter(l=>numbered.test(l.s)).length
   const columns=new Map()
   for(const l of lines){
     if(!l.line)continue
     const col=l.p+'-'+l.side
     if(!columns.has(col))columns.set(col,[])
     columns.get(col).push(l)
   }
   for(const col of columns.values()){
     const left=Math.min(...col.map(l=>l.x))
     const hanging=col.filter(l=>l.x>left+l.h*.7&&l.x<left+l.h*4)
     const hasIndent=hanging.length>=2&&hanging.length>=col.length*.2
     for(const l of col)l.indent=hasIndent?l.x>left+l.h*.65:null
   }
   let last=null,link=false,nextNumber=null
   for(const l of lines){
     const s=l.s.trim()
     if(!s||/^(?:\d{1,4}\s*\|.{1,92}|.{1,92}\|\s*\d{1,4}|1\s+3|(?:\d+\s*)?Page\s*\d+\s*of\s*\d+.{0,80})$/i.test(s))continue
     const id=numbered.test(s)?Number(s.match(/\d+/)[0]):null
     const newItem=nums>=2?id!=null&&(nextNumber==null||id===nextNumber||l.indent===false&&id>nextNumber&&id<nextNumber+4):l.indent===false||l.indent==null&&author.test(s)
     if(newItem&&id!=null)nextNumber=id+1
     if(!last||newItem||/^©|^Publisher[’']s note/i.test(s)){
       last={text:'',p:l.p,notice:s.startsWith('©')}
       l.a.entries.push(last);link=false
     }
     const text=pack(s)
     const more=link&&/^(?:[\w./()[\]:;%?=&+-]|\s)+$/i.test(s)
     if(more)last.text+=s.replace(/\s/g,'')
     else{
       if(/[\u00ad‐-]$/.test(last.text)&&/^[a-z]/.test(text)){
         if(/[a-z]{3}[\u00ad‐-]$/.test(last.text)&&!/(?:non|pre|post|semi|cross|high|well|long|short|single|multi|self|genome|protein|light|water|carbon|nitrogen)-$/i.test(last.text))last.text=last.text.slice(0,-1)
       }else if(last.text)last.text+=' '
       last.text+=text
     }
     link=more||url.test(s)||/https?:\/\/doi\.$/i.test(text)
     last.end=l.p
   }
 }
 function render(a,r){
   const title=a.title?'<h3 class="paperHeading chapterHeading">'+esc(a.title)+'</h3>':''
   const entries=a.entries||[{text:a.ref,p:r.p,end:r.end}]
   if(!entries.length&&!title)return ''
   return '<div class="citationText" lang="und" data-biblio>'+title+entries.map(entry=>{
     const m=entry.text.match(numbered)
     return '<div class="'+(entry.notice?'publisherText':'citationEntry')+(m?' numbered':'')+'">'+(m?'<span class="refNumber">'+esc(m[0])+'</span>':'')+
       scholar.inline(entry.text.slice(m?.[0].length||0))+cite(entry.p,entry.end)+'</div>'
   }).join('')+'</div>'
 }
 return {group,render}
})()

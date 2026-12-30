// Recover font and line information independently of the stored extraction chunks.
const scholar=(()=>{
 let pages,starts,terms,pattern
 const flat=s=>s.replace(/\s/g,'')
 function reset(){pages=new Map();starts=new WeakMap();terms=new Set();pattern=null}
 function collect(p,pg,items){
   let z='',line=null,run='',last=null
   const lines=[],width=pg.view[2]-pg.view[0],total=new Map()
   const italic=new Set(),bold=new Set()
   for(const k of new Set(items.map(t=>t.fontName))){
     if(!k||!pg.commonObjs.has(k))continue
     const f=pg.commonObjs.get(k)
     if(f?.bold||/bold|heavy|black/i.test(f?.name||''))bold.add(k)
     if(f?.italic||/italic|oblique|slanted|(?:[a-z]|[A-Z])It(?:MT)?$|[-,]It(?:MT)?$/i.test(f?.name||''))italic.add(k)
   }
   function remember(){
     const word=run.trim().replace(/\s+/g,' ').replace(/^[,;:()]+|[,;:() .]+$/g,'')
     run=''
     if(!word||word.length>100||!/[A-Za-z]{3}/.test(word))return
     if(/^(?:et al|in vivo|in vitro|sp|spp|vs|strain|and|or|the)$/i.test(word))return
     if(/^[A-Za-zΑ-ω][A-Za-zΑ-ω0-9-]{2,}$/.test(word))terms.add(word)
     for(const m of word.matchAll(/\b([A-Z][a-z]{2,}|[A-Z]\.)\s+([a-z][a-z-]{2,})\b/g)){
       if(/^(?:and|the|for|from|can|are|was|has|that|with|this|spp)$/.test(m[2]))continue
       terms.add(m[0]);terms.add(m[1][0]+'. '+m[2])
     }
   }
   for(const it of items){
     if(typeof it.str!=='string')continue
     const t=it.str.trim(),x=it.transform[4],y=it.transform[5],h=it.height||10
     if(line&&t&&Math.abs(y-line.y)>Math.max(h,line.h)*.85)line=null
     if(t){
       if(!line){line={start:z.length,x,y,h,raw:'',end:z.length,edge:x,bold:bold.has(it.fontName)};lines.push(line)}
       line.edge=Math.max(line.edge,x+(it.width||0))
       const across=last&&Math.abs(y-last.y)>h*.85
       const space=last&&(across||x-last.right>h*.15||last.space||/^\s/.test(it.str))
       if(italic.has(it.fontName)){
         if(run&&across&&/-$/.test(run)&&/^[a-z]/.test(t))run=run.slice(0,-1)
         else if(run&&space)run+=' '
         run+=t
       }else remember()
       if(line.raw&&space)line.raw+=' '
       line.raw+=t
       z+=flat(t);line.end=z.length
       const size=Math.round(h*2)/2
       if(size>=6&&size<=14)total.set(size,(total.get(size)||0)+t.length)
       last={y,right:x+(it.width||0),space:/\s$/.test(it.str)}
     }else if(last&&it.str)last.space=true
     if(it.hasEOL)line=null
   }
   remember()
   let start=0
   for(const r of rows){
     if(r.p!==p)continue
     const value=flat(r.e),i=z.indexOf(value,start)
     if(i<0)continue
     starts.set(r,i);start=i+value.length
   }
   pages.set(p,{width,z,lines,body:[...total].sort((a,b)=>b[1]-a[1])[0]?.[0]||10})
 }
 function finish(){
   const names=[...terms].sort((a,b)=>b.length-a.length).slice(0,1600)
   pattern=names.length?new RegExp('(?<![a-zA-Z0-9])(?:'+names.map(w=>w.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&').replace(/\\\. /g,'\\.\\s*').replace(/ /g,'\\s+')).join('|')+')(?![a-zA-Z0-9])','g'):null
 }
 function locate(r,t){
   const pg=pages.get(r.p),offset=starts.get(r)
   if(!pg||offset===undefined)return
   const n=flat(r.e).indexOf(flat(t).slice(0,50))
   if(n<0)return
   const line=pg.lines.find(l=>l.start<=offset+n&&l.end>offset+n)
   if(line)return {...line,right:line.x>=pg.width*.48}
 }
 const get=p=>pages.get(p)
 const offset=r=>starts.get(r)
 // Treat paired emphasis only as formatting. A multiplication sign, footnote or unmatched star remains text.
 function spans(s){
   const out=[]
   function put(text,kind){
     if(!text)return
     if(out.at(-1)?.[1]===kind)out.at(-1)[0]+=text
     else out.push([text,kind])
   }
   function plain(s){
     let at=0
     if(pattern)for(const m of s.matchAll(pattern)){
       put(s.slice(at,m.index),'');put(m[0],'i');at=m.index+m[0].length
     }
     put(s.slice(at),'')
   }
   let from=0
   for(const m of String(s).matchAll(/(?<!\*)(\\?\*{1,3})(?![\s*])([^*\n]{1,180}?)(?<!\s)\1(?!\*)/g)){
     const inside=m[2]
     if(!/[\p{L}]/u.test(inside)||/^[0-9.]+(?:\s|\+)/.test(inside))continue
     plain(s.slice(from,m.index))
     const n=m[1].replace('\\','').length
     put(inside,n===2?'b':n===3?'bi':'i')
     from=m.index+m[0].length
   }
   plain(s.slice(from))
   return out
 }
 const inline=s=>spans(String(s??'')).map(([text,k])=>{
   let str=esc(text)
   if(k.includes('i'))str='<em class="scientific">'+str+'</em>'
   return k.includes('b')?'<strong>'+str+'</strong>':str
 }).join('')
 reset()
 return {reset,collect,finish,locate,get,offset,flat,inline,spans}
})()

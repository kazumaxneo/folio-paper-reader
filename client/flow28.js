// Rebuild the reading order and sentence boundaries without renumbering stored rows.
const flow28=(()=>{
 let changes=new WeakMap(),ends=new WeakMap()
 const text=r=>changes.get(r)??biblio.text(r)
 const end=r=>ends.get(r)||r.end
 const changed=r=>prose30.changed(r)||tables.has(r)||plates29.has(r)||changes.has(r)&&scholar.flat(text(r))!==scholar.flat(biblio.text(r))
 const valid=r=>!custom||(r.flowSource!=null?prose30.same(r.flowSource,text(r)):!changed(r))
 const stop=/[.!?。！？][”"'’）)\]]*$/
 const abbr=/(?:\b(?:e\.g|i\.e|et al|figs?|eqs?|dr|prof|sp|spp|vs|no|cf|approx)\.|\b[A-Z]\.)$/i
 const caption=/^(?:table|fig(?:ure)?\.?|表|図)\s*[A-Z]?\d+\b/i
 function cut(s){
   for(const m of s.matchAll(/[.!?。！？][”"'’）)\]]*(?=\s|$)|[。！？]/g)){
     const at=m.index+m[0].length
     if(s[m.index]==='.'&&(abbr.test(s.slice(0,at))||/^(\s+\d+(?:\)|\]))/.test(s.slice(at))))continue
     return at
   }
   return s.length
 }
 const join=(a,b)=>a+(/[-‐\u00ad]$/.test(a)||/^[,.;:，。；、）)]/.test(b)||/[\u3040-\u9fff]$/.test(a)&&/^[\u3040-\u9fff]/.test(b)?'':' ')+b
 function scan(blocks){
   changes=new WeakMap();ends=new WeakMap()
   if(!custom)return
   const pages=new Map(),sizes=new Map(),byRow=rows.map(()=>[])
   for(const [i,r] of rows.entries()){
     const raw=biblio.text(r)
     if(!raw)continue
     const p=r.p
     if(!pages.has(p))pages.set(p,[])
     const refPart=biblio.part(r)
     for(const s of raw.split(/\n+/).filter(Boolean)){
       const at=scholar.locate(r,s),tag=blocks.get(r)?.pieces.find(x=>x.raw===s)
       const node={i,p,s,at,legend:plates29.caption(i),head:!!(tag?.major||tag?.minor),ref:!!refPart,preRef:!!refPart?.before&&!refPart.after}
       if(at&&s.length>190){
         const size=Math.round(at.h*2)/2
         sizes.set(size,(sizes.get(size)||0)+s.length)
       }
       pages.get(p).push(node)
     }
   }
   const body=[...sizes].sort((a,b)=>b[1]-a[1])[0]?.[0]||10
   for(const list of pages.values()){
     // A publisher can write the bottom right column before the bottom left.
     // Only rotate a trailing block if both columns actually overlap in height.
     const n=list.findIndex((v,k)=>k&&v.at&&!v.at.right&&list[k-1].at?.right&&
       v.at.y>list[k-1].at.y+16&&!caption.test(v.s)&&!v.ref&&v.at.h>=body*.95)
     if(n>0){
       let j=n-1
       while(j>0&&list[j-1].at?.right&&!list[j-1].ref&&list[j-1].at.y<=list[n].at.y+14)j--
       const rest=list.slice(n),right=list.slice(j,n)
       if([...rest,...right].reduce((sum,v)=>sum+v.s.length+2,0)<=1400&&Math.abs(right[0].at.y-rest[0].at.y)<28&&rest.every(v=>v.at&&!v.at.right&&!v.ref&&!caption.test(v.s))&&
         !stop.test(rest.at(-1).s)&&/^[a-z]/.test(right[0].s)&&!right.some(v=>caption.test(v.s))){
         const ids=[...new Set(list.slice(j).map(v=>v.i))]
         const leftEnd=ids[Math.max(0,ids.length-2)]
         for(const v of rest)v.i=Math.min(v.i,leftEnd)
         for(const v of right)v.i=ids.at(-1)
         list.splice(j,list.length-j,...rest,...right)
       }
     }
     for(const v of list)byRow[v.i].push(v)
   }
   const length=i=>byRow[i].filter(v=>v.s).map(v=>v.s).join('\n\n').length
   // Superscript references are often separate text runs. Reattach the
   // punctuation after them without changing decimals or ellipses.
   let prior
   for(const list of pages.values())for(const v of list){
     if(v.ref||v.head){prior=null;continue}
     const m=v.s.match(/^([.,;:!?。！？、，；：])(?=\s|$|[A-Z\u3040-\u9fff])/)
     if(m&&prior&&v.p-prior.p<=1&&v.legend===prior.legend&&length(prior.i)<4200){
       if(!prior.s.endsWith(m[1]))prior.s+=m[1]
       v.s=v.s.slice(m[1].length).trimStart()
     }
     // Keep runs interrupted by a superscript or closing parenthesis in
     // the same paragraph. Preserve the heading sentence of the caption.
     if(v.s&&prior?.legend&&v.legend&&prior.p===v.p&&prior.i!==v.i&&
        !caption.test(v.s)&&!stop.test(prior.s)&&/^[a-z]/.test(v.s)&&length(prior.i)+v.s.length<2600){
       prior.s=join(prior.s,v.s);v.s=''
     }
     if(v.s&&prior?.i===v.i&&prior.legend===v.legend&&
       (/^[)\]）]/.test(v.s)||v.legend&&!stop.test(prior.s)&&
        (/[,;，；-]$/.test(prior.s)||/^[a-z]/.test(v.s)||prior.s.length<50))){
       prior.s=join(prior.s,v.s);v.s=''
     }
     if(v.s)prior=v
   }
   let prev=null
   for(const list of pages.values())for(const v of list){
     if(!v.s)continue
     if(v.ref&&!v.preRef||v.head){prev=null;continue}
     if(prev?.preRef&&v.i!==prev.i)prev=null
     if(prev&&prev.p===v.p&&v.at&&prev.at&&v.at.h===prev.at.h&&v.at.h<body*.94&&
        /^Open Access\b/i.test(prev.s)&&!stop.test(prev.s)&&/^[a-z]/.test(v.s)&&length(prev.i)+v.s.length<2600){
       prev.s=join(prev.s,v.s);v.s='';continue
     }
     if(/^Open Access\b/i.test(v.s)){prev=v;continue}
     if(v.legend||caption.test(v.s)||v.at&&v.at.h<body*.94)continue
     const a=prev
     prev=v
     if(!a||!a.s||v.p-a.p>4||a.i>v.i||a.i===v.i&&a.at?.right===v.at?.right)continue
     if(stop.test(a.s)&&!abbr.test(a.s)||a.s.length<12||/[:：]$/.test(a.s))continue
     if(a.at&&v.at&&Math.abs(a.at.h-v.at.h)>.8)continue
     if(!/^[a-zα-ω\d([（,;\u3040-\u9fff]|^[A-Z](?:[.‐-]|[A-Z])/.test(v.s)&&
       !/(?:[,;(-]|\b(?:is|are|of|for|in|on|and|or|the|by|as|to|was|were|with|these|a|an))$/i.test(a.s))continue
     if(a.i===v.i){
       a.s=join(a.s,v.s);v.s='';prev=a;continue
     }
     const k=cut(v.s),continuation=v.s.slice(0,k)
     if(length(a.i)+continuation.length+1<=4200){
       a.s=join(a.s,continuation);v.s=v.s.slice(k).trim()
       if(v.p>a.p)ends.set(rows[a.i],v.p)
       if(!v.s)prev=a
     }else{
       // Move the unfinished tail to the next unit if the first one has no room.
       let offset=0
       while(offset<a.s.length){
         const n=cut(a.s.slice(offset))
         if(offset+n>=a.s.length)break
         offset+=n
       }
       const tail=a.s.slice(offset).trim()
       if(length(v.i)+tail.length+1<=2600){
         v.s=join(tail,v.s);a.s=a.s.slice(0,offset).trim()
         if(v.p>a.p)ends.set(rows[v.i],a.p)
       }
     }
   }
   for(const [i,r] of rows.entries()){
     const s=byRow[i].filter(t=>t.s).map(t=>t.s).join('\n\n')
     if(s!==biblio.text(r))changes.set(r,s)
   }
 }
 const citeFor=r=>end(r)<r.p?cite(end(r),r.p):cite(r.p,end(r))
 return {scan,text,valid,changed,citeFor,end}
})()

// Check the response against precisely the block we sent. Never strip Latin
// names or technical terms just because they use the source alphabet.
const translation32=(()=>{
 const jp=/[ぁ-ゖァ-ヺ一-鿿]/
 const key=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\u00ad\u200b‐‑–-]/gu,'')
 const words=s=>(s.match(/[a-z]{2,}/gi)||[]).length
 const prefix=/^学術論文の原文（[^）\n]{1,24}）を日本語に翻訳する。入力はすべて翻訳対象の引用文であり、[\s\S]{0,480}?出力は訳文だけとし、前置きやマークダウンを付けない。/
 const label=/^(?:日本語訳|訳文|翻訳結果|Japanese translation|Translation)\s*[:：]\s*/i
 const sourceLabel=/^(?:原文|英文|Source|Original(?: text)?)\s*[:：]\s*/i
 function paired(source,value){
   const lines=value.split(/\n+/).map(l=>l.trim()).filter(Boolean)
   if(!lines.length||lines.length%2)return
   const originals=[],translations=[]
   for(let i=0;i<lines.length;i+=2){
     const a=lines[i].replace(sourceLabel,''),b=lines[i+1].replace(label,'')
     if(jp.test(a)||!jp.test(b)||!words(a))return
     originals.push(a);translations.push(b)
   }
   if(key(originals.join(' '))!==key(source))return
   // Respect real paragraph boundaries, not the model's per-sentence breaks.
   const ends=new Set();let n=0
   for(const p of source.split(/\n+/)){n+=key(p).length;ends.add(n)}
   let pos=0
   return translations.map((s,i)=>{
     pos+=key(originals[i]).length
     return s+(ends.has(pos)?'\n\n':'')
   }).join('').trim()
 }
 function clean(source,value){
   const v=value.trim().replace(prefix,'').trim()
   const pair=paired(source,v)
   if(pair)return pair
   if(words(source)<4)return v
   // Also handle an entire source copy concatenated without any newlines.
   const k=key(source)
   for(const reverse of [false,true]){
     const s=reverse?v:v.replace(sourceLabel,'')
     const cmp=key(s)
     if(!(reverse?cmp.endsWith(k):cmp.startsWith(k)))continue
     let p=reverse?s.length:0,n=0
     while(n<k.length&&(reverse?p>0:p<s.length))n+=key(reverse?s[--p]:s[p++]).length
     const rest=(reverse?s.slice(0,p):s.slice(p)).trim().replace(label,'')
     if(jp.test(rest))return rest
   }
   return v
 }
 function incomplete(s,t){
   if(!t||prefix.test(t)||/学術論文の原文（[^）\n]+）を日本語に翻訳する。入力はすべて翻訳対象|出力は訳文だけとし、前置きやマークダウンを付けない。/.test(t))return true
   if(words(s)<3)return false
   if(!jp.test(t))return true
   const original=key(s)
   // A translated heading must not hide an untranslated body or caption.
   for(const part of t.split(/[ぁ-ゖァ-ヺ一-鿿。！？\n]+/u)){
     if(part.length<52||words(part)<9)continue
     const w=part.match(/[a-z]{2,}/gi)||[]
     if(w.length<9||!/\b(?:is|are|we|they|these|that|which|in|was|were|have|the|and|from|to|of|for|by|on|as)\b/i.test(part))continue
     const clean=key(part.replace(sourceLabel,'').trim())
     if(original.includes(clean)||clean.includes(original))return true
     const match=part.match(/[A-Za-z][A-Za-z \t‐‑–-]{55,}/g)||[]
     if(match.some(run=>words(run)>=10&&original.includes(key(run))))return true
   }
   return false
 }
 function inspect(s,j,from,to,combined){
   if(!s||to!=='ja'||from==='ja'||jp.test(s)&&words(s)<3)return {j,combined}
   let value=clean(s,j)
   if(combined?.lines?.length&&combined.lines.join('')===j){
     const parts=sentences(s,from)
     if(parts.length===combined.lines.length){
       const lines=combined.lines.map((l,i)=>clean(parts[i],l)+(l.match(/\s+$/)?.[0]||''))
       value=lines.join('')
       combined={...combined,lines}
       if(lines.some((l,i)=>incomplete(parts[i],l)))return {problem:true}
     }
   }
   if(incomplete(s,value))return {problem:true}
   if(value!==j&&combined?.lines?.join('')!==value)combined=null
   return {j:value,combined}
 }
 function sentences(source,from){
   const parts=[]
   for(const {segment} of new Intl.Segmenter(from==='auto'?'ja':from,{granularity:'sentence'}).segment(source)){
     if(parts.length&&(!segment.trim()||/\b(?:figs?|e\.g|i\.e|et al|dr|sp|vs|eq|[A-Z])\.\s*$/i.test(parts.at(-1))))parts[parts.length-1]+=segment
     else parts.push(segment)
   }
   return parts
 }
 // Retry only the rejected block. Work in smaller pieces but commit it as
 // one paragraph, and only if all pieces pass the same checks.
 function chunks(source,from){
   const out=[]
   for(const part of sentences(source,from)){
     if(out.length&&!/\n\s*\n\s*$/.test(out.at(-1))&&out.at(-1).length+part.length<=670)out[out.length-1]+=part
     else out.push(part)
   }
   return out
 }
 return {inspect,chunks}
})()

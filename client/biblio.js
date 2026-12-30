// Never renumber stored rows. A PDF block may contain both prose and the boundary of the bibliography.
const biblio=(()=>{
 let spans=new WeakMap(),found=false
 const head=/(?:^|\n)[ \t]*(?:\d{1,2}(?:\.\d+)*[.)、]?[ \t]*)?(?:references(?:\s+and\s+notes)?|bibliography|literature\s+cited|works\s+cited|cited\s+literature|参考文献|引用文献|文献一覧|文献|参考資料)[ \t]*[:：]?[ \t]*(?=$|\n|\[\d+\]|\d+[.)]\s|[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ'-]+[,\s]+[A-Z](?:\b|[A-Z.]))/im
 const tail=/(?:^|\n)[ \t]*(?:\d{1,2}[.)]?[ \t]*)?(?:(?:publisher['’]?s?\s+note|author\s+(?:contributions?|information|details)|acknowledg(?:e)?ments?|conflicts?\s+of\s+interest|competing\s+interests|data\s+availability|supplementary\s+(?:information|material[s]?|data)|funding|appendix(?:\s+[A-Z\d])?|appendices|additional\s+information|declarations|open\s+access|supporting\s+information|figure\s+(?:captions|legends)|about\s+the\s+authors?)\b|付録|補足資料|謝辞|著者情報|利益相反|著者の貢献|図の説明|図注)/im
 // Some journals start a numbered list without printing "References",
 // then continue numbering after a separate Methods section.
 function implicit(){
   const segments=[]
   let all=''
   for(const r of rows){
     const s=readable.source(r)
     if(!s)continue
     segments.push({r,s,start:all.length,end:all.length+s.length})
     all+=s+'\n'
   }
   const hits=[...all.matchAll(/^(\d{1,4})\.[ \t]+(?=\p{L})/gmu)]
   const date=/\((?:18|19|20)\d{2}[a-z]?\)\./
   let expected=1
   for(let i=0;i<hits.length;i++){
     if(+hits[i][1]!==expected)continue
     let end=0,count=0,byAuthor=0,dated=0
     for(let k=i;k<hits.length;k++){
       const h=hits[k]
       if(+h[1]!==expected+k-i)break
       const start=h.index+h[0].length
       const part=all.slice(start,Math.min(hits[k+1]?.index??Infinity,start+650))
       const year=part.match(date)
       if(/^(?:\p{Ll}{1,4}\s+)?\p{Lu}[\p{L}'’‐-]+,\s+\p{Lu}\./u.test(part))byAuthor++
       if(!year)continue
       dated++
       end=start+year.index+year[0].length
       count=k-i+1
       // Stop at the actual end of this list, not at the first number
       // following intervening prose or another section heading.
       if(hits[k+1]&&all.slice(end,hits[k+1].index).trim())break
     }
     if(count<4||byAuthor<count*.5||dated<count*.75)continue
     const begin=hits[i].index
     const selected=segments.filter(t=>t.start<end&&t.end>begin)
     if(selected.some(t=>spans.has(t.r)))continue
     for(const {r,s,start} of selected){
       const left=Math.max(0,begin-start),right=end-start
       spans.set(r,{before:s.slice(0,left).trim(),ref:s.slice(left,right).trim(),
         after:s.slice(right).trim(),implicitStart:start<=begin})
     }
     expected+=count
     found=true
     i+=count-1
   }
 }
 function scan(){
   spans=new WeakMap();found=false
   let inList=false
   for(const r of rows){
     if(!custom){
       if(r.s==='参考文献'){spans.set(r,{before:'',ref:r.e,after:''});found=true}
       continue
     }
     const s=readable.source(r)
     const hit=inList?null:s.match(head)
     const start=inList?0:hit?.index??-1
     if(hit){const next=s.slice(start+hit[0].length);if(next&&!/^(?:\n|\[\d|\d+[.)]|[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ'-]+[,\s]+[A-Z])/.test(next))continue}
     if(start<0)continue
     const rest=s.slice(start),end=rest.search(tail)
     inList=end<0
     const ref=rest.slice(0,inList?undefined:end).trim()
     if(!ref)continue
     spans.set(r,{before:s.slice(0,start).trim(),ref,after:inList?'':rest.slice(end).trim()})
     found=true
   }
   if(custom&&!found)implicit()
   if(found&&custom)references28.group(spans,head)
 }
 const part=r=>spans.get(r)
 const text=r=>{
   const a=part(r)
   return a?[a.before,a.after].filter(Boolean).join('\n\n'):readable.source(r)
 }
 const only=r=>!!part(r)&&!text(r)
 function render(r){
   const a=part(r)
   if(!a)return ''
   return references28.render(a,r)

 }
 function compose(r,html){
   const a=part(r)
   if(!a)return html
   return a.before?html+render(r):render(r)+html
 }
 const label=()=>found?'<span class="refRule">@book-marked@ 参考文献は原文のまま表示</span>':''
 return {scan,part,text,only,render,compose,label,starts:s=>head.test(s)}
})()

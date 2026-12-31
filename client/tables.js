// Extract tables as a single PDF crop, never as translation units. Positions are
// offsets in the original PDF text stream with whitespace removed (see scholar).
const tables=(()=>{
 let byPage,removed,owners,all
 const fragments=new WeakMap()
 function reset(){byPage=new Map();removed=new WeakMap();owners=new Map();all=new Map()}
 reset()
 function inspect(p,pg,items){
   const parts=[]
   let n=0
   for(const it of items){
     const s=it.str?.trim()
     if(!s)continue
     const k=n;n+=scholar.flat(s).length
     parts.push({s,k,end:n,it,h:it.height||10})
   }
   const caption=/^(?:Table|表)\s*([SＡ-ＺA-Z]?\d{1,3})(?=$|[.:\s：])/i
   for(let j=0;j<parts.length;j++){
     const a=parts[j],mat=a.it.transform
     if(!/^(table\b|表)/i.test(a.s))continue
     const match=(a.s+' '+(parts[j+1]?.s||'')).match(caption)
     if(!match)continue
     if(/^(?:table|表)$/i.test(a.s)&&/^[)\],;]/.test(parts[j+2]?.s||''))continue
     const font=pg.commonObjs.has(a.it.fontName)?pg.commonObjs.get(a.it.fontName):{}
     const bold=/bold|demi|black|heavy/i.test(font.name||'')
     const angle=(Math.round(Math.atan2(mat[1],mat[0])*2/Math.PI)*90+360)%360
     const vp=pg.getViewport({scale:1,rotation:angle})
     const rect=b=>{
       const [x,y]=vp.convertToViewportPoint(...b.it.transform.slice(4))
       return {x,y,r:x+b.it.width,b:y+.26*b.h,t:y-.92*b.h}
     }
     const first=rect(a)
     if(!bold&&(a.s.length>35||first.x>vp.width*.62))continue
     if(j&&!bold&&!parts[j-1].it.hasEOL&&Math.abs(rect(parts[j-1]).y-first.y)<3)continue
     let x=first.x,y=first.t,r=first.r,b=first.b,last=j
     let nums=0,short=0
     const columns=new Map()
     for(let k=j+1;k<parts.length;k++){
       const el=parts[k],pos=rect(el)
       if(pos.y<first.y-a.h*.72||el.h>a.h*1.12||pos.x<first.x-8||pos.y>b+45||
         (k>j+2&&/^(?:Table|Fig(?:ure)?\.?|表|図)\s*\d+/.test(el.s)&&pos.y>b+4))break
       if(/^\d/.test(el.s)||/^\S{0,12}\d/.test(el.s))nums++
       if(el.s.length<20)short++
       if(el.s.length<40){
         const col=Math.round(pos.x/3)
         if(!columns.has(col))columns.set(col,new Set())
         columns.get(col).add(Math.round(pos.y/3))
       }
       x=Math.min(x,pos.x);r=Math.max(r,pos.r);b=Math.max(b,pos.b);last=k
     }
     if(last-j<6||short<5||nums<2||b-y<20||r-x<80)continue
     const repeated=[...columns.values()].filter(set=>set.size>=3).length
     if(!bold&&repeated<2)continue
     const begin=a.k,end=parts[last].end
     let idx=-1,front=false
     for(const [i,row] of rows.entries()){
       if(row.p!==p)continue
       const offset=scholar.offset(row)
       if(offset==null)continue
       const next=offset+scholar.flat(row.e).length
       if(next<=begin||offset>=end)continue
       if(idx===-1){idx=i;front=begin<=offset+2}
       const mask=removed.get(row)||[]
       mask.push([begin,end]);removed.set(row,mask)
     }
     if(idx<0)continue
     const key='tbl'+p+'_'+j,title='表 '+match[1]
     const f={key,p,title,i:idx,front,table:true,body:parts.slice(j,last+1).map(v=>v.s).join(' ').slice(0,4000),rect:{x:x-3,y:y-2,r:r+3,b:b+4,rotation:angle}}
     // Keep PDF coordinates for in-place reading. Never pass these to the
     // illustration endpoint or flatten them into the translated paragraphs.
     fragments.set(f,parts.slice(j,last+1).map(el=>({...rect(el),s:el.s})))
     all.set(key,f)
     if(!byPage.has(p))byPage.set(p,[])
     if(!owners.has(idx))owners.set(idx,[])
     byPage.get(p).push(f);owners.get(idx).push(f)
     j=last
   }
 }
 function text(row){
   const mask=[...(removed.get(row)||[]),...(plates29.mask(row)||[]).map(([start,end])=>[start+scholar.offset(row),end+scholar.offset(row)])]
   if(!mask.length)return row.e
   let n=scholar.offset(row),s='',was=false
   for(const ch of row.e){
     const skip=mask.some(([start,end])=>n>=start&&n<end)
     if(!skip)s+=(was?'\n\n':'')+ch
     was=skip
     if(!/\s/.test(ch))n+=ch.length
   }
   return s.trim()
 }
 const at=i=>owners.get(i)||[]
 const html=(i,front)=>at(i).filter(f=>f.front===front).map(f=>'<div class="pdfSource pdfTable" id="cap'+f.key+'" data-pdf-original="'+f.key+'" data-p="'+f.p+'"><div class="sourceWait">原表を読み込み中…</div></div>'+supplementSlot(f.key)).join('')
 function invert(btn){
   const el=btn.closest('.pdfTable')
   const on=el.classList.toggle('originalColors')
   btn.setAttribute('aria-pressed',String(on))
   btn.textContent=on?'夜間表示':'原色で表示'
 }
 return {reset,inspect,text,at,html,invert,cells:key=>fragments.get(all.get(key))||[],has:r=>removed.has(r),page:p=>byPage.get(p)||[],lookup:k=>all.get(k),list:()=>[...all.values()]}
})()

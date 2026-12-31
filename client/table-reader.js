// Follow the original PDF baselines, not a reconstructed spreadsheet. Geometry
// is local to the PDF crop; never transfer it to an illustration drawn by AI.
const tableReader=(()=>{
 const range=(cells,img)=>{
   const {x,y,w,h}=img.crop
   const left=Math.max(0,Math.min(...cells.map(c=>c.x))-x-2)
   const top=Math.max(0,Math.min(...cells.map(c=>c.t))-y-1)
   return [left,top,Math.min(w,Math.max(...cells.map(c=>c.r))-x+2)-left,
     Math.min(h,Math.max(...cells.map(c=>c.b))-y+1)-top]
 }
 function groups(cells){
   const lines=[]
   for(const c of cells.slice().sort((a,b)=>a.y-b.y)){
     const line=lines.at(-1)
     if(line&&c.y-line[0].y<=Math.max(1.5,(c.b-c.t)*.28))line.push(c)
     else lines.push([c])
   }
   return lines.map(line=>{
     const parts=[]
     for(const c of line.sort((a,b)=>a.x-b.x)){
       const prev=parts.at(-1)
       if(!prev||c.x-prev.r>Math.max(3,(c.b-c.t)*.45))parts.push({...c})
       else{
         prev.s+=(c.x-prev.r>.6?' ':'')+c.s
         prev.r=Math.max(prev.r,c.r);prev.t=Math.min(prev.t,c.t);prev.b=Math.max(prev.b,c.b)
       }
     }
     return parts
   })
 }
 // Only identify a column where consecutive rows leave a real gutter.
 // With spanning cells or uncertain headers keep the original text and
 // omit inferred label/value pairs rather than silently shifting a value.
 function columns(lines){
   const out=[]
   for(const c of lines.flat().sort((a,b)=>a.x-b.x)){
     const group=out.at(-1)
     if(!group||c.x>group.r+1)out.push({r:c.r,items:[c]})
     else{group.r=Math.max(group.r,c.r);group.items.push(c)}
   }
   const sorted=out.map(g=>g.items.sort((a,b)=>a.y-b.y))
   if(sorted.some(col=>col.length<2||col.some((c,i)=>i&&c.y-col[i-1].y<2)))return []
   return sorted.length>=2?sorted:[]
 }
 function create(f,img){
   const cells=tables.cells(f.key)
   const all=groups(cells)
   const caption=all[0]?.map(c=>c.s).join(' ').replace(/^(?:Table|表)\s*[A-Z]?\d+[.:\s|：]*/i,'')
   const lines=all.slice(1).filter(a=>a.length>=2&&!/^(?:note|source|abbreviations?)\s*[:.]/i.test(a[0].s))
   const cols=columns(lines)
   const header=cols.length&&cols.every(col=>col.length===lines.length)&&
     lines[0].every(c=>!/^[-+<>≈≤≥]?\d/.test(c.s))&&lines.slice(1).some(line=>line.some(c=>/\d/.test(c.s)))?lines[0]:null
   const body=header?lines.slice(1):lines
   const cards=[{label:'全体',original:{
     title:caption||f.title,kind:'表の読み方',
     body:header?'左端の「'+header[0].s+'」で対象を選び、「'+header[1].s+'」の列をたどります。値を比べる前に、単位と脚注を確認してください。':
       '上の見出しから指標と単位を、左端から比較する対象を確認します。空欄やダッシュの意味は原表の注記で確認してください。',
     note:img?.crop&&body.length?'下のタブで読みたい方向を選べます。':''
   }}]
   if(img?.crop&&!img.whole&&body.length){
     cards.push({label:'行を読む',axis:'row',choices:body.map(line=>({
       area:range(line,img),title:line[0].s,kind:header?'この行の値':'同じ高さに並ぶ項目',
       body:header?line.slice(1).map((c,i)=>header[i+1].s+'　'+c.s).join('\n'):line.slice(1).map(c=>c.s).join('　·　'),
       note:'矢印に沿って横に読みます。原表の別の行を押すと移動できます。'
     }))})
     if(cols.length){
       const values=header?cols.slice(1):cols
       cards.push({label:'列を読む',axis:'col',choices:values.map(col=>({
         area:range(col,img),title:header?col[0].s:'列の見比べ',kind:header?'対象別の値':'縦に並ぶ項目',
         body:header?col.slice(1).map((c,i)=>body[i][0].s+'　'+c.s).join('\n'):col.map(c=>c.s).join('\n'),
         note:'矢印に沿って縦に読みます。原表の別の列を押すと移動できます。'
       }))})
     }
   }
   return {cards,from:'ja'}
 }
 function generated(f,style){
   const help={
     callouts:'番号順に矢印の先をたどり、列見出し、対象の行、注記を原表と見比べてください。',
     chart:'共通の軸と単位を確認し、比較した対象の値と誤差の範囲を原表と見比べてください。',
     critical:'図に示された解釈の前提を、原表の標本数や脚注と照合してください。',
     easy:'まず何と何を比べているかを探します。絵が示す違いを原表で確かめてみましょう。'
   }
   return {cards:[{original:{title:styleTitle(style),kind:f.title+' の読み方',
     body:help[style]||'対象の名前と指標をたどり、どの条件に注目した図かを確認します。数値や単位は原表で確認してください。',
     note:'「原表」に切り替えると、行や列を矢印で追えます。'}}],from:'ja'}
 }
 return {create,generated}
})()

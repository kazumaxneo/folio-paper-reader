// Folio v1: magic, UInt32LE JSON length, UTF-8 manifest, then PDF and images.
// Only named fields cross the device boundary. Never serialize a settings or job object.
const folioTransfer=(()=>{
 const chatKey=()=> 'folio.chat.v1.'+idKey()
 const history=()=>get(chatKey(),[])
 function remember({sel,q,answer,pages,idx}){
   if(custom&&get('folio.keepChat',true))store(chatKey(),[...history(),{sel,q,answer,pages,idx}])
 }
 function conversations(){
   const all=history(),saved=new Set(all.map(a=>a.q+'\n'+a.answer))
   return [...notes.slice().reverse().filter(a=>!saved.has(a.q+'\n'+a.answer)),...all]
 }
 function passages(){
   const out=[],scope=imp.paperChunks()
   let prior=''
   for(const [i,r] of rows.entries()){
     const ref=biblio.part(r),block=typeset.sectionBlock(r),to=flow28.end(r)||r.p
     const page=Math.min(r.p,to),endPage=Math.max(r.p,to)
     function add(section,original,translation='',isHeading=false,isReference=false){
       const line={id:out.length,page,endPage,section,original,translation,isHeading,isReference,outline:'',sourceID:i}
       out.push(line)
       return line
     }
     if(ref&&!ref.before)add('参考文献',ref.ref,'',false,true)
     const text=readable.text(r).trim()
     if(text){
       const ready=custom?.demo||imp.translated(r)
       const parts=scope.get(r)||[]
       const saved=ready?r.sectionParts:null
       let pieces
       if(saved?.length&&saved.every((v,k)=>parts[k]?.text===v.text)&&parts.length===saved.length){
         pieces=parts.map((s,k)=>({...s,j:saved[k].j||''}))
       }else if(!ready&&parts.length&&parts.map(s=>s.text).join('\n\n')===text)pieces=parts
       else pieces=[{label:parts.find(s=>typeset.prose(r,s.text))?.label||parts[0]?.label||'本文',
                    text,j:ready?readable.display(r).j||'':''}]
       let first
       for(const piece of pieces){
         const section=custom?.demo?r.s:piece.label
         let s=piece.text,t=piece.j||''
         const head=block?.lines?.find(x=>(x.major||x.minor)&&s.split('\n')[0].trim()===x.raw.trim())
         if(prior!==section||head){
           const name=head?.raw.trim()||block?.lead?.raw||section.split(' › ').at(-1)
           if(head||block?.lead||custom?.demo||section!=='本文'&&prior!==section)add(section,name,'',true)
           prior=section
           if(head){
             s=s.slice(head.raw.trim().length).trim()
             if([head.raw.trim(),head.label].includes(t.split('\n')[0].trim()))t=t.split('\n').slice(1).join('\n').trim()
           }
         }
         if(!s&&!t)continue
         const p=add(section,s,t)
         first??=p
       }
       if(first){
         const bullets=a=>a?[a.title||'',...a.lines.map(l=>'  '.repeat(Math.max(0,l.depth-1))+'• '+l.text)].filter(Boolean).join('\n'):''
         first.outline=bullets(outline.items(i))
         const brief=outline.items(i,false,true)
         if(brief?.brief)first.brief=bullets(brief)
         first.sourceOutline=bullets(outline.items(i,true))
         if(!first.outline&&first.brief)first.outline=first.brief
       }
     }
     if(ref?.before)add('参考文献',ref.ref,'',false,true)
   }
   return out
 }
 const figures=()=>[...[...customFigs.values()].flat(),...tables.list()].sort((a,b)=>a.p-b.p||a.i-b.i)
 const validPage=n=>Number.isInteger(n)&&n>=1&&n<=custom.count?n:1
 const format=a=>[a?.title,a?.body].filter(Boolean).join('\n\n')
 function originalPanels(f,img){
   const cards=f.table?tableReader.create(f,img).cards:figurePanels.create(f,img).cards
   function bounds(box){
     if(!img||!box)return
     const [x,y,w,h]=box,clamp=x=>Math.max(0,Math.min(1,x))
     const r=[clamp(x/img.w),clamp(y/img.h),clamp((x+w)/img.w)-clamp(x/img.w),clamp((y+h)/img.h)-clamp(y/img.h)]
     if(r[2]>0&&r[3]>0)return r
   }
   return cards.flatMap(c=>c.choices?c.choices.map((a,i)=>({label:(c.axis==='row'?'行 ':'列 ')+(i+1),
       original:a.title||'',translation:format(a),rect:bounds(a.area)})):
       [{label:c.label,original:format(c.original),translation:f.table?format(c.original):format(c.translated),rect:bounds(c.rect)}]).slice(0,128)
 }
 async function build(personal=true,update=()=>{}){
   const book=custom,key=idKey(),assets=[new Blob([book.bytes],{type:'application/pdf'})]
   if(!book?.bytes||book.count>500||assets[0].size>128*1024*1024)throw Error('原本は500ページ、128 MBまでです。')
   const check=()=>{if(book!==custom||idKey()!==key)throw Error('論文が変わったため書き出しを中止しました。')}
   const body=passages(),visuals=[],list=figures()
   const pageOf=a=>validPage(rows[a.idx]?.p||a.pages?.[0])
   const chat=personal?conversations().map(a=>({id:crypto.randomUUID(),page:pageOf(a),question:a.q||'',text:a.answer||''})):[]
   const memos=personal?notes.map(a=>({page:pageOf(a),selection:a.sel||'',question:a.q||'',text:a.answer||''})):[]
   const saved=personal?marks.filter(i=>rows[i]):[]
   const savedPages=saved.map(i=>body.find(p=>p.sourceID===i&&!p.isHeading)?.page||validPage(rows[i].p))
   const review=appraisal.cards(body).map(c=>({...c,note:personal?c.note:undefined,analysis:personal?c.analysis:''}))
   const manifest={version:1,title:typeset.documentTitle()||book.title||'Folio',count:book.count,
     page:validPage(sheets.current()===4?parseInt($('pageAt').textContent):rows[active]?.p),passages:body,
     bookmarks:[...new Set(savedPages)],answers:chat,
     extras:{notes:memos,bookmarkRows:saved,visuals,review}}
   const add=blob=>{
     if(!blob?.size||blob.size>40*1024*1024)throw Error('読み込めない画像、または40 MBを超える画像があります。')
     return assets.push(blob)-1
   }
   const records=await artworkIO(key)
   check()
   for(const [i,f] of list.entries()){
     update('原図・表を収録中　'+(i+1)+' / '+list.length)
     const img=(await originals.get(f.p)).get(f.key)
     check()
     const asset=img?add(await (await fetch(img.src)).blob()):0
     check()
     visuals.push({title:f.title,page:validPage(f.p),base:f.key,style:f.table?'原表':'原図',
       kind:f.table?'table':'figure',asset,panels:originalPanels(f,img)})
   }
   const series=new Map()
   for(const art of records){
     const k=art.k,m=k.match(/^atlas(?:(?:-(\d+)-([a-z]+)-)?(\d+))$/)
     const [root,variant]=k.split('--'),style=m?m[2]||'detail':variant||'detail'
     let slot=artSlots.get(k)||artSlots.get(root)
     if(m&&!slot){
       const amount=+(m[1]||5),id=amount+style
       if(amount>0&&amount<=10){
         if(!series.has(id))series.set(id,atlas.series(amount,style))
         slot=series.get(id)?.[+m[3]]
       }
     }
     const title=m?'要約 '+(+m[3]+1)+'　'+(slot?.title||''):slot?.title||root
     const base=m?'summary-'+(m[1]||5)+'-'+m[3]:root
     const ref=visuals.find(v=>v.base===base)
     const detail=ref?.panels[0]
     visuals.push({kind:m?'summary':'supplement',asset:add(art.blob),title,base,
       style:styleTitle(style)||'補足図',page:validPage(slot?.p||ref?.page||rows[art.range?.first]?.p),
       pins:(art.pins||[]).map(p=>({x:Number(p.x)||0,y:Number(p.y)||0,text:String(p.text||'')})),
       panels:[{label:'全体',original:detail?.original||'',translation:detail?.translation||[slot?.question,slot?.brief].filter(Boolean).join('\n')||title}]})
   }
   // Keep the same figure's variants together in the switcher. Preserve numerical
   // slide order even when an earlier overview used a different number of images.
   const rank={figure:0,table:0,supplement:1,summary:2}
   visuals.sort((a,b)=>rank[a.kind]-rank[b.kind]||(a.kind==='summary'?
     a.base.localeCompare(b.base,'en',{numeric:true}):a.page-b.page))
   manifest.lengths=assets.map(blob=>blob.size)
   const meta=new TextEncoder().encode(JSON.stringify(manifest)),header=new Uint8Array(12)
   header.set(new TextEncoder().encode('FOLIO1\r\n'))
   new DataView(header.buffer).setUint32(8,meta.length,true)
   const blob=new Blob([header,meta,...assets],{type:'application/vnd.folioreader.paper'})
   if(meta.length>16*1024*1024||body.length>30000||blob.size>512*1024*1024||visuals.length>2048)
     throw Error('ファイルがiPhoneの読み込み上限を超えています。論文を分割してください。')
   return {blob,manifest}
 }
 function open(){
   if(!custom?.bytes)return popup('iPhoneに引き継ぐ','<p>ライブラリでPDFを開いてください。</p>')
   const title=typeset.documentTitle()||custom.title
   popup('iPhoneに引き継ぐ','<div class="studyBox"><h3>'+esc(title)+'</h3><p>原本 '+custom.count+'ページ　·　図表 '+figures().length+'点</p>'+
    '<p>保存済みの訳文、箇条書き、補足図の全種類、要約図、読解カードをまとめます。</p>'+
    '<label><input type="checkbox" checked id="folioPrivate"> 質問履歴 '+conversations().length+'件・しおり・メモも含める</label>'+
    '<details><summary>この端末の質問履歴</summary><label><input type="checkbox" id="keepStudyChat" '+(get('folio.keepChat',true)?'checked':'')+'> 今後の回答を記録</label>'+
    '<button id="clearStudyChat">履歴を消去</button><p>保存したAIメモは残ります。</p></details>'+
    '<p class="studyHint">暗号化されていません。自分のメールかiCloud Driveで転送し、iPhone版Folioで開いてください。</p>'+
    '<button class="studyCTA" id="saveFolio">@download@ .folio を保存</button><p role="status" id="folioStatus"></p></div>')
   $('keepStudyChat').onchange=e=>store('folio.keepChat',e.target.checked)
   $('clearStudyChat').onclick=()=>{if(confirm('この論文の質問履歴を削除しますか？')){localStorage.removeItem(chatKey());open()}}
   const button=$('saveFolio'),info=$('folioStatus')
   button.onclick=async()=>{
     button.disabled=true
     info.textContent='保存データを確認中…'
     try{
       const {blob,manifest}=await build($('folioPrivate').checked,t=>info.textContent=t)
       if(!button.isConnected)return
       const a=document.createElement('a')
       a.href=URL.createObjectURL(blob)
       a.download=title.replace(/[\\/:*?"<>|\x00-\x1f]/g,' ').trim().slice(0,90)+'.folio'
       a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
       info.textContent='書き出し完了　'+(blob.size/1048576).toFixed(2)+' MB　·　図版 '+manifest.extras.visuals.length+'点'+(blob.size>18*1048576?'　大きなファイルはiCloud Driveがおすすめです。':'')
     }catch(e){info.textContent='書き出せませんでした。'+e.message}
     finally{button.disabled=false}
   }
 }
 return {remember,open,build,passages,figures}
})()

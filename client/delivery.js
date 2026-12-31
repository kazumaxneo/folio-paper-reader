async function mailPaper(){
 if(offline)return
 const book=custom,title=book?.title||paper[0].j
 const ready=r=>book?imp.translated(r):r.j
 const omitted=book?imp.omitted():new Set()
 const count=rows.filter(r=>!omitted.has(r)&&readable.text(r)&&ready(r)).length,total=rows.filter(r=>!omitted.has(r)&&readable.text(r)).length
 popup('iPhone で読む・メール送信','<div class="modelForm"><b id="mailTitle"></b><div class="tiny">翻訳済み '+count+' / '+total+' 区分。未翻訳の箇所は原文で収録します。質問・メモ・APIキーは含みません。</div>'+
 '<label>形式<select id="mailFormat"><option value="pdf">iPhone 向け PDF　·　縦長・一段組</option><option value="html">HTML　·　画面幅に合わせて折り返し</option></select></label>'+
 '<label>本文<select id="mailMode"><option value="read">訳文優先</option><option value="outline">詳細箇条書き（未作成分は本文）</option><option value="both">原文と訳文</option><option value="original">原文のみ</option></select></label>'+
 '<label style="display:flex;align-items:center;gap:8px"><input style="width:auto" id="mailArt" type="checkbox" checked>原図・原表・作成済みの図解を含める</label><div class="tiny">表はPDFの原色で収録します。検出した原図は解説図の上に収録します。翻訳中は出力時点の内容になります。</div>'+
 (omitted.size?'<label><input type="checkbox" id="mailTail"> 翻訳対象外の謝辞・付記なども収録</label>':'')+
 '<label>宛先<input type="email" id="mailTo" autocomplete="off"></label>'+
 '<div class="row"><button id="mailSave" class="secondary">端末に保存</button><button id="mailDraft" class="secondary">下書き保存 (.eml)</button></div>'+
 '<details><summary style="cursor:pointer">Gmail から直接送る</summary><label>送信元 Gmail<input id="mailFrom" type="email" autocomplete="off"></label>'+
 '<label>Google アプリパスワード<input id="mailPass" type="password" autocomplete="off" placeholder="16文字 · 通常のパスワードは使いません"></label>'+
 '<p class="tiny">認証情報は保存しません。確認後に Gmail へ送信します。</p><button class="primary" id="mailSend">送信内容を確認</button></details><div id="mailInfo" role="status"></div></div>')
 $('mailTitle').textContent=title
 if(rows.some((r,i)=>outline.items(i,mode===2,true)?.brief)){
   const option=new Option('短めの箇条書き（未作成分は通常版か本文）','short')
   $('mailMode').add(option,2)
 }
 if(outline.enabled())$('mailMode').value=rows.some((r,i)=>outline.visibleItems(i,mode===2)?.brief)?'short':'outline'
 if(!rows.some((r,i)=>outline.items(i,mode===2)))$('mailMode').querySelector('[value="outline"]').disabled=true
 const to=$('mailTo'),from=$('mailFrom'),pass=$('mailPass'),info=$('mailInfo')
 const defaults=await fetch('/delivery-default',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(r=>r.json()).catch(()=>({}))
 if(!to.isConnected)return
 if(!to.value)to.value=get('folio.deliveryTo',defaults.address||'')
 if(!from.value)from.value=defaults.address||''
 const actions=[$('mailSave'),$('mailDraft'),$('mailSend')]
 for(const [i,action] of ['save','draft','send'].entries())actions[i].onclick=async()=>{
  const format=$('mailFormat').value,choice=$('mailMode').value,images=$('mailArt').checked
  const target=to.value.trim(),sender=from.value.trim()
  if(action!=='save'&&(!target||!to.checkValidity())){info.textContent='宛先を入力してください。';return}
  if(action==='send'&&(!sender||!pass.value.trim())){info.textContent='送信元とGoogleアプリパスワードが必要です。';return}
  const includeTail=$('mailTail')?.checked
  const snapshot=rows.map((r,i)=>{
    const ref=biblio.part(r)
    const source=readable.text(r)
    return {...r,omit:omitted.has(r)&&!includeTail,ref,e:source,j:book?readable.display(r).j:r.j,skip:!!(r.e&&!source),use:!!(source&&ready(r)),list:choice==='outline'||choice==='short'?outline.items(i,mode===2,choice==='short'):null}
  })
  const label=$('mailMode').selectedOptions[0].textContent+'　·　'+(choice==='original'||(choice==='outline'&&mode===2)?'原文':snapshot.filter(r=>r.use&&!r.omit).length+' / '+snapshot.filter(r=>r.e&&!r.omit).length+' 区分を翻訳済み')+(images?'　·　原図・原文ページと作成済みの図解を含む':'')
  if(action==='send'&&!confirm('宛先　'+target+'\n送信元　'+sender+'\n'+title+'\n'+format.toUpperCase()+'　'+label+'\n\nこの内容でメールを送信しますか？'))return
  const password=action==='send'?pass.value.replace(/\s/g,''):''
  pass.value=''
  actions.forEach(b=>b.disabled=true)
  info.textContent='読書版を作成中…'
  try{
   const parts=[]
   async function imagePart(src,caption){
    if(!images||!src)return
    const img=new Image();img.src=src;await img.decode()
    const c=document.createElement('canvas'),scale=Math.min(1,1400/Math.max(img.width,img.height))
    c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale))
    const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height)
    parts.push({img:c.toDataURL('image/jpeg',.84),caption})
   }
   async function appendVariants(base,title){
     for(const k of savedVariants(base))await imagePart(artURLs.get(k),title+' · '+styleTitle(k.split('--')[1]||'detail')+' · AI生成')
   }
   const abstract=abstractPlate()
   if(!savedVariants('cover').length)await imagePart(coverSrc(),'概要図 · AI生成')
   await appendVariants('cover','概要図')
   const summaries=atlas.chosen(5)
   for(const [i,s] of summaries.entries())await imagePart(artURLs.get(s.key),'論文要約の可視化　'+(i+1)+' / '+summaries.length+'　·　'+styleTitle(s.style)+' · AI生成')
   let last=''
   for(const [n,r] of snapshot.entries()){
    const heading=book?'p. '+r.p:r.h||r.s
    const text=!r.use||choice==='original'||(choice==='outline'&&mode===2)?r.e:choice==='both'?r.e+'\n\n'+r.j:r.j
    const addRef=()=>{
      const entries=r.ref.entries||[{text:r.ref.ref,p:r.p}]
      if(r.ref.title)parts.push({heading:r.ref.title,text:'',p:r.p})
      for(const e of entries){
        parts.push({heading:!r.ref.title&&heading!==last?heading:'',text:e.text,p:e.p,reference:!e.notice})
        last=heading
      }
    }
    async function addTables(front){
      if(!book||!images)return
      for(const f of tables.at(n).filter(f=>f.front===front)){
        const src=(await originals.get(f.p)).get(f.key)
        if(src)await imagePart(src.src,f.title+' · 原表　p. '+f.p)
        await appendVariants(f.key,f.title)
      }
    }
    if(r.omit){if(r.ref)addRef();continue}
    await addTables(true)
    if(r.ref&&!r.ref.before)addRef()
    if(!r.skip){parts.push({heading:heading!==last?heading:'',text:text||'［原文PDFを参照］',list:r.list,p:r.p});last=heading}
    if(r.ref?.before)addRef()
    await addTables(false)
    if(r.skip&&!customFigs.has(n))continue
    for(const s of [...introSlots,abstract].filter(Boolean))if((s.last??s.i)===n)await appendVariants(s.key,s.title)
    await appendVariants('para'+n,'解説図')
    if(book&&images){for(const f of customFigs.get(n)||[]){
      if(book!==custom)return
      const src=(await originals.get(f.p)).get(f.key)
      if(src)await imagePart(src.src,f.title+(src.whole?' · 原文ページ':' · 原図')+' p. '+f.p)
      await appendVariants(f.key,f.title)
    }}
    else if(n in after){
      const f=figs[after[n]]
      if(images)await imagePart(f.src,choice==='original'?f.e:f.j)
      await appendVariants('f'+after[n],'解説図')
    }
   }
   if(!info.isConnected||book!==custom)return
   function decorate(item){
     const spans=scholar.spans(item.text||'')
     if(spans.some(([,kind])=>kind))item.spans=spans
   }
   for(const part of parts){
     if(!part.img)decorate(part)
     for(const line of part.list?.lines||[])decorate(line)
   }
   const r=await fetch('/delivery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({format,action,title,label,parts,...(action==='save'?{}:{to:target}),...(action==='send'?{from:sender,password}:{})})})
   if(!r.ok)throw Error((await r.json()).error)
   if(action!=='save')store('folio.deliveryTo',target)
   if(action==='send'){info.textContent='Gmail に送信を依頼しました。';return}
   const link=document.createElement('a')
   link.href=URL.createObjectURL(await r.blob());link.download='Folio-'+title.replace(/[\\/:*?"<>|]/g,'-').slice(0,55)+'.'+(action==='draft'?'eml':format)
   link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000)
   info.textContent=action==='draft'?'添付済み下書きです。対応するメールアプリで開いて送信してください。':'保存を開始しました。'
  }catch(e){info.textContent=e.message||'出力に失敗しました。'}
  finally{actions.forEach(b=>b.disabled=false)}
 }
}
if(offline)$('mailButton').hidden=true

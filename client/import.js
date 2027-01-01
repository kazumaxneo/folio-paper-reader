// PDF source, extracted text, and per-block translations are kept separately.
// Finishing one translation never rewrites the PDF or other blocks.
const imp = (() => {
  let dbPromise, loading = false, running = false, paused = false, pending = null
  let stopped=false,serialMode=false
  let status = '', scanLabel = '', currentIndex = -1, single = false
  const safe = text => esc(String(text ?? ''))
  const blocked = () => loading || running || outline.busy()
  const artBusy = () => !!artJob
  const libraryBlocked = () => blocked() || artBusy()
  const drawingBlocked = () => loading || artBusy() || jobs.waiting('images') || (blocked()&&!isLocalModel())
  const storeNames = ['index', 'source', 'blocks', 'translations']

  function db() {
    if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open('folio-local-articles', 1)
      req.onupgradeneeded = () => {
        for (const name of storeNames) if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name)
      }
      req.onerror = () => reject(req.error)
      req.onsuccess = () => {
        req.result.onversionchange = () => { req.result.close(); dbPromise = null }
        resolve(req.result)
      }
    }).catch(e => { dbPromise = null; throw e })
    return dbPromise
  }

  async function access(names, mode, work) {
    const d = await db()
    return new Promise((resolve, reject) => {
      const tx = d.transaction(names, mode)
      let requests
      tx.oncomplete = () => resolve((requests || []).map(req => req.result))
      tx.onabort = () => reject(tx.error || Error('保存を中断しました。'))
      try { requests = work(name => tx.objectStore(name)) }
      catch (err) { tx.abort(); reject(err) }
    })
  }

  function showError(e) {
    if (e?.name === 'QuotaExceededError') return '保存領域の空きが足りません。空き容量をご確認ください。'
    if (e?.name === 'PasswordException') return 'パスワード保護されたPDFは読み込めません。'
    if (e?.name === 'InvalidPDFException') return 'PDFを読み込めませんでした。ファイル形式をご確認ください。'
    if (e?.name === 'TypeError' && /fetch|network/i.test(e.message)) return '翻訳エンジンに接続できません。Folio を起動し直してから再開してください。'
    return String(e?.message || '処理に失敗しました。').slice(0, 280)
  }

  async function loadBook(id) {
    const [book, bytes, rows, pairs, skips] = await access(storeNames, 'readonly', get => [
      get('index').get(id), get('source').get(id), get('blocks').get(id),
      get('translations').getAll(IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER])),
      get('translations').getAll(IDBKeyRange.bound('skip:'+id+':','skip:'+id+':\uffff'))
    ])
    if (!book || !rows || !bytes) throw Error('PDFが見つかりません。もう一度取り込んでください。')
    for (const pair of pairs) if (rows[pair.idx]) Object.assign(rows[pair.idx], versionOf(pair), {versions:pair.versions || []})
    for(const info of skips)if(rows[info.idx])rows[info.idx].skipInfo=info
    return { ...book, bytes, rows }
  }

  function importStatus(msg) {
    scanLabel = msg
    if ($('impStatus')) $('impStatus').textContent = msg
  }
  function refresh() {
    if ($('job')){
      const scope=custom&&!outline.enabled()?sections():null
      $('job').innerHTML = job(scope)
      sectionButtons(scope)
    }
    if(outline.enabled())outline.refresh()
    if ($('impPick')) $('impPick').disabled = libraryBlocked()
    if ($('urlGo')) $('urlGo').disabled = offline || libraryBlocked()
    $('impBooks')?.querySelectorAll('button').forEach(el => el.disabled = libraryBlocked())
    if ($('impStatus') && !loading) importStatus(libraryBlocked() ? '処理を停止するか、完了してから論文を切り替えてください。' : '')
  }
  let importCtrl
  modal.addEventListener('cancel',e=>{if(document.body.classList.contains('welcome')||loading)e.preventDefault()})
  async function library() {
    const home=document.body.classList.contains('welcome')
    popup(home?'Folio　論文を開く':'ライブラリ', '<div class="paperOpen"><button class="primary" id="impPick">@file-up@ この端末のPDFを選択</button><div class="urlLine"><input id="paperURL" type="url" aria-label="論文ページまたはPDFのURL" placeholder="論文ページまたはPDFのURL（https://）"><button id="urlGo" class="secondary">開く</button></div><small>'+(offline?'URLの読み込みはFolioアプリで利用できます。':'公開PDF・論文ページ　最大64 MB')+'</small></div><div id="impStatus" role="status"></div><button class="secondary" id="loadStop" hidden>読み込みを停止</button><h4>保存済み・収録論文</h4><div id="impBooks"></div>')
    if(!offline){
      batchHome.attach(home)
      $('pickPDF').multiple=true
      $('impPick').title='PDFを複数選ぶと、バッチモードでまとめて翻訳できます。'
    }
    modelSetup.attach()
    $('impPick').onclick = () => { if (!libraryBlocked()) $('pickPDF').click() }
    $('loadStop').onclick=()=>importCtrl?.abort()
    $('urlGo').disabled=$('paperURL').disabled=offline
    $('paperURL').onkeydown=e=>{if(e.key==='Enter')$('urlGo').click()}
    $('urlGo').onclick=()=>load(async()=>{
      const url=$('paperURL').value.trim()
      if(!/^https:\/\//i.test(url))throw Error('https:// から始まるURLを入力してください。')
      const res=await fetch('/paper-url',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url}),signal:importCtrl.signal}).catch(()=>null)
      if(!res?.ok)throw Error('公開PDFを取得できません。PDFの直接リンクを指定するか、保存したPDFを選んでください。')
      await readFile(new File([await res.blob()],'論文.pdf',{type:'application/pdf'}))
    })
    const target = $('impBooks')
    function item(id, title, desc) {
      const b = document.createElement('button')
      b.className = 'nav'
      b.style.cssText = 'text-align:left;white-space:normal;height:auto;width:100%;padding:14px 10px;display:block;overflow-wrap:anywhere'
      b.innerHTML = '<b>' + safe(title) + '</b><br><small>' + safe(desc) + (!home && (custom?.id || null) === id ? '　·　閲覧中' : '') + '</small>'
      b.disabled = libraryBlocked()
      b.onclick = () => openStored(id)
      target.append(b)
    }
    item('demo','夜空の明るさと星座の見え方','サンプル　·　架空の観察記録')
    refresh()
    if (loading) importStatus(scanLabel)
    try {
      const [books] = await access(['index'], 'readonly', get => [get('index').getAll()])
      for (const book of books.sort((a,b) => b.added - a.added)) item(book.id, book.title, book.count + 'ページ　·　' + book.total + '区分')
    } catch (e) { importStatus(showError(e)) }
  }
  async function switchTo(book) {
    status = ''
    paused = false
    const prefLang=get('folio.lang.'+book?.id,{})
    from=languages[prefLang?.from]?prefLang.from:'en'
    to=languages[prefLang?.to]?prefLang.to:'ja'
    sectionPrefs.clear();scopeOpen=false;artStatus=''
    jobs.clear()
    document.body.classList.remove('welcome')
    await usePaper(book)
    if(book)restoreProgress()
    document.body.classList.remove('open')
    modal.close()
  }
  async function load(fn) {
    if (libraryBlocked()) return
    importCtrl=new AbortController()
    if($('loadStop'))$('loadStop').hidden=false
    loading = true
    refresh()
    importStatus('読み込み中…')
    let problem = ''
    try { await fn() }
    catch(e) { problem = importCtrl.signal.aborted?'読み込みを停止しました。':showError(e) }
    finally {
      if($('loadStop'))$('loadStop').hidden=true
      loading = false
      refresh()
      if (problem) {
        if ($('impStatus') && modal.open) importStatus(problem)
        else popup('読み込みを完了できませんでした', '<p>' + safe(problem) + '</p>')
      }
    }
  }
  function openStored(id) {
    if(id==='demo')return load(()=>switchTo(examplePaper()))
    return load(async () => switchTo(id ? await loadBook(id) : null))
  }

  // Keep PDF.js order and all glyphs, including page furniture and hyphens.
  // Use line geometry only to distinguish spaces, wraps and paragraph breaks.
  function pageText(items) {
    const lines = []
    let line = null
    for (const item of items) {
      if (typeof item.str !== 'string') continue
      const str = item.str, x = item.transform?.[4], y = item.transform?.[5]
      const em = Math.max(1,Math.abs(item.height || item.transform?.[3] || 10))
      if (line && str.trim() && Math.abs(y-line.y) > Math.max(line.em,em)*0.85) line = null
      if (!line && str.trim()) {
        line = {str:'',x,y,em,right:x}
        lines.push(line)
      }
      if (line) {
        if (line.str && x-line.right > em*0.15 && !/\s$/.test(line.str) && !/^\s/.test(str)) line.str += ' '
        line.str += str
        if (str) line.right = x + (item.width || 0)
      }
      if (item.hasEOL) line = null
    }
    let out = '', prev = null
    for (const l of lines) {
      const t = l.str.trim()
      if (!t) continue
      if (prev) {
        const step = (prev.y-l.y)/Math.max(prev.em,l.em)
        const indent = (l.x-prev.x)/l.em
        const strong = step > 1.65 || step < -0.8 || Math.abs(indent)>7 || Math.abs(l.em-prev.em)>l.em*0.22
        const end = /[.!?。！？][”"'’)\]]*$/.test(prev.str.trim()) && !/\b(?:e\.g|i\.e|et al|Fig|Figs|Eq|Dr|Prof|sp|vs|[A-Z])\.$/.test(prev.str.trim())
        const para = strong || end && (indent > 0.55 || /^[A-Z0-9]/.test(t)) || /^[•▪●]/.test(t)
        out += para ? '\n\n' : /[\u00ad\u2010-]$/.test(prev.str.trim()) && /^[a-z]/.test(t) ? '' : ' '
      }
      out += t
      prev = l
    }
    return out
  }
  function splitText(text) {
    const chunks = []
    let i = 0
    while (i < text.length) {
      const part = text.slice(i, i + 900)
      let n = part.length
      if (i + n < text.length) {
        for (const pattern of [/\n{2,}/g, /[.!?。！？][”"'’)\]]*\s+/g, /[;:]\s+/g, /\s+/g]) {
          let last = 0
          for (const m of part.matchAll(pattern)) {
            if (m[0][0] === '.' && /\b(?:e\.g|i\.e|et al|Fig|Figs|Eq|Dr|Prof|sp|vs|[A-Z])$/.test(part.slice(0,m.index))) continue
            last = m.index + m[0].length
          }
          if (last > 0 && part.slice(0,last).trim()) { n = last; break }
        }
        if (/[\uD800-\uDBFF]/.test(part[n-1])) n--
      }
      const chunk = text.slice(i, i+n).trim()
      if (chunk) chunks.push(chunk)
      i += n
    }
    return chunks
  }
  async function readFile(file,signal=importCtrl.signal,progress) {
    const bytes = new Uint8Array(await file.arrayBuffer())
    signal.throwIfAborted()
    const id = 'pdf-' + Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)), b => b.toString(16).padStart(2,'0')).join('')
    const [prior] = await access(['index'], 'readonly', get => [get('index').get(id)])
    signal.throwIfAborted()
    if (prior) return progress?loadBook(id):switchTo(await loadBook(id))
    const doc = await openDoc(bytes)
    const count = doc.numPages, rows = []
    let title = file.name.replace(/\.pdf$/i,'') || 'PDF'
    try {
      const meta = await doc.getMetadata().catch(() => null)
      const supplied = meta?.info?.Title?.trim()
      if (supplied && supplied.length < 450 && !/^untitled$|^Microsoft Word/i.test(supplied)) title = supplied
      for(let p = 1; p <= count; p++) {
        signal.throwIfAborted()
        if(progress)progress(p,count);else importStatus('原文の抽出　' + p + ' / ' + count + ' ページ')
        let text = '', flag = ''
        const section = 'p. ' + p
        try {
          const pdfPage = await doc.getPage(p)
          const {items} = await pdfPage.getTextContent()
          text = pageText(items)
          pdfPage.cleanup?.()
        } catch { flag = 'このページのテキストを抽出できませんでした。原文PDFをご確認ください。' }
        const chunks = splitText(text)
        if (!chunks.length) rows.push({s:section, h:'', p, e:'', j:'', flag:flag || '文字情報がありません。原文PDFでこのページをご確認ください。'})
        else for (const e of chunks) rows.push({s:section, h:'', p, e, j:'', flag})
      }
    } finally { await doc.destroy() }
    signal.throwIfAborted()
    const book = {id, count, title, total: rows.length, added: Date.now()}
    await access(['index','source','blocks'],'readwrite',get => {
      get('index').put(book,id)
      get('source').put(bytes,id)
      get('blocks').put(rows,id)
    })
    if(progress)return {...book,bytes,rows}
    await switchTo({...book,bytes,rows})
  }
  $('pickPDF').addEventListener('change', e => {
    const files = Array.from(e.target.files||[])
    e.target.value = ''
    if(!offline&&files.length>1&&$('bArea')){
      if(libraryBlocked()||pendingAI())return importStatus('処理の完了後にPDFを選択してください。')
      return batchHome.addFiles(files)
    }
    if (files.length) load(() => readFile(files[0]))
  })
  function compare(a,b,target=to) {
    const words=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen']
    const numbers = s => (s.normalize('NFKC').replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen)\b/gi,n=>words.indexOf(n.toLowerCase())).replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1').match(/\d+(?:\.\d+)?/g) || []).sort().join('|')
    const warn = []
    const normID=s=>s.normalize('NFKC').replace(/[‐‑–−-]/g,'-').replace(/\s/g,'')
    const ids=new Set(a.match(/\b[A-Z]{2,9}[- ]\s*\d{3,7}\b|\b(?:nif|vnf|anf)[A-Z][a-zA-Z0-9]*/g)||[])
    const missing=[...ids].filter(id=>!normID(b).includes(normID(id)))
    if(missing.length)warn.push('訳文で見つからない識別子　'+missing.slice(0,5).join('、'))
    const terms=[
      [/\bheterocyst(?:ous|s)?\b/i,/ヘテロシスト|異質細胞|異形細胞|異質胞|heterocyst/i,'heterocyst'],
      [/\bnitrogenase\b/i,/ニトロゲナーゼ|窒素固定酵素|nitrogenase/i,'nitrogenase'],
      [/\bnitrogen[- ]fix(?:ation|ing)\b/i,/窒素.{0,4}固定|N[₂2].{0,3}固定|nitrogen[- ]fix/i,'nitrogen fixation'],
      [/\buncult(?:ured|ivated)\b/i,/未培養|難培養|未分離|培養.{0,8}(?:ない|ず|困難|不可)|uncult/i,'uncultured']
    ]
    const omitted=target!=='ja'?[]:terms.filter(([src,dst])=>src.test(a)&&!dst.test(b)).map(t=>t[2])
    if(omitted.length)warn.push('訳語を確認　'+omitted.join('、'))
    if(/(?:^|[^0-9])\d{2,}つ/.test(b.normalize('NFKC')))warn.push('数の後の助数詞を確認してください。')
    if(/\b(?:genome|chromosom\w*|genes?)\b/i.test(a)&&/\d[- ]*(?:kb|Mb)\b/.test(a)&&/(?:キロ|メガ)バイト/.test(b))warn.push('塩基長の単位を確認してください。')
    if (numbers(a) !== numbers(b)) warn.push('原文と訳文で数値の表記または個数が異なります。')
    if (a.length > 120 && b.replace(/\s/g,'').length < a.replace(/\s/g,'').length * 0.21) warn.push('訳文が短いため、省略がないかご確認ください。')
    if (target==='ja' && a.length > 70 && !/[ぁ-んァ-ヺ一-龥]/.test(b)) warn.push('日本語訳が得られていない可能性があります。')
    return warn.join(' ')
  }
  // Old records have no model ID. Do not infer one from the current selection.
  function versionOf(r) {
    return {j:r.j,sectionParts:r.sectionParts||null,flowSource:r.flowSource,bodyOnly:!!r.bodyOnly,filtered:!!r.filtered,combined:r.combined||null,from:r.from||'en',to:r.to||'ja',flag:r.flag || '',edited:!!r.edited,model:r.model || '',at:r.at || 0}
  }
  const invalidMessage='日本語訳に原文が残っています。未訳部分を再翻訳してください。'
  function checkSaved(){
    if(!custom)return
    for(const r of rows){
      if(r.skipInfo?.from===from&&r.skipInfo.to===to&&r.skipInfo.source===readable.text(r)&&(!r.j||!flow28.valid(r)||(r.from||"en")!==from||(r.to||"ja")!==to)){r.untranslated=true;r.flag=r.skipInfo.flag;continue}
      if(!r.j||r.sectionParts||r.edited||!flow28.valid(r)||!readable.text(r))continue
      const s=readable.text(r),v=translation32.inspect(s,r.j,r.from||'en',r.to||'ja',r.combined)
      // The original record stays in IndexedDB until an explicit edit/retry.
      r.untranslated=!!v.problem
      if(v.problem){r.flag=invalidMessage;continue}
      if(v.j!==r.j){r.j=v.j;r.combined=v.combined;r.flag=compare(s,v.j,r.to||'ja')}
    }
  }
  const issue=r=>r.untranslated&&(!r.j||((r.from||'en')===from&&(r.to||'ja')===to))&&to==='ja'
  function promptFor(i){
    if(mode===2||!issue(rows[i]))return ''
    return '<div class="langIssue"><span>未訳 · 原文を表示中</span></div>'
  }
  function rejectOutput(book,idx){
    const r=book.rows[idx]
    if(custom===book&&!translated(r)){
      r.untranslated=true;r.flag=invalidMessage;updateUnit(idx)
    }
    return Object.assign(Error(invalidMessage),{badOutput:true,untranslated:true,failedIndex:idx})
  }
  async function saveVersion(book,idx,version) {
    const row=book.rows[idx],key=[book.id,idx],next=versionOf(version)
    let saved
    await access(['translations'],'readwrite',get=>{
      const table=get('translations'),read=table.get(key)
      // Read and append in the same transaction, including edits in another window.
      read.onsuccess=()=>{
        const prior=read.result || row
        const all=prior.j?[versionOf(prior),...(prior.versions || [])]:[]
        const versions=all.filter(v=>v.from!==next.from || v.to!==next.to || v.j!==next.j || v.model!==next.model || v.edited!==next.edited)
        saved={idx,...next,versions}
        table.put(saved,key);table.delete('skip:'+book.id+':'+idx)
      }
    })
    Object.assign(row,saved,{untranslated:false,skipInfo:null});if(parent!==window)parent.postMessage({type:'folio-persist',id:book.id},location.origin)
    if(!saved.sectionParts&&!saved.edited&&saved.j&&saved.to==='ja'){
      const v=translation32.inspect(saved.flowSource||readable.text(row),saved.j,saved.from,saved.to,saved.combined)
      if(v.problem){row.untranslated=true;row.flag=invalidMessage}
      else if(v.j!==saved.j)Object.assign(row,v,{flag:compare(readable.text(row),v.j,saved.to)})
    }
    if(custom===book)updateUnit(idx)
  }
  const attribution=v=>languages[v.from||'en']+' → '+languages[v.to||'ja']+' · '+(v.model||(v.edited?'手入力':'モデル記録なし'))
  function historyHTML(row,idx) {
    if(!row.j)return ''
    const count=row.versions?.length || 0
    return '<span class="translationBy"><span>'+safe(attribution(row))+'</span>'+
      (count?'<button class="smallAction" onclick="imp.history('+idx+')">@history@ 訳を比較（'+count+'）</button>':'')+'</span>'
  }
  function history(idx) {
    const book=custom,row=book?.rows[idx],versions=row?.versions
    if(!row?.j||!versions?.length)return
    function label(v){
      const stamp=v.at?new Date(v.at).toLocaleString('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):''
      return safe(attribution(v)+(v.edited&&v.model?' · 編集済み':'')+(stamp?'　'+stamp:''))
    }
    popup('訳文を比較　·　p. '+row.p,
      '<div class="versionPanel"><details><summary>原文を表示</summary><div class="editSource" lang="en">'+safe(readable.text(row))+'</div></details>'+
      '<div class="versionPair"><div><div class="versionHead"><b>表示中の訳</b><span>'+label(row)+'</span></div>'+
      '<div class="versionText">'+safe(row.j)+'</div></div>'+
      '<div><label class="versionHead"><b>以前の訳</b><select id="priorVersion">'+
      versions.map((v,i)=>'<option value="'+i+'">'+(i+1)+'　'+label(v)+'</option>').join('')+
      '</select></label><div id="priorText" class="versionText"></div></div></div>'+
      '<div class="row"><small id="versionStatus" role="status">採用した後も、現在の訳は履歴に残ります。</small>'+
      '<button class="primary" id="restoreVersion">以前の訳を採用</button></div></div>',true)
    const pick=$('priorVersion'),save=$('restoreVersion'),info=$('versionStatus')
    pick.onchange=()=>$('priorText').textContent=versions[pick.selectedIndex].j
    pick.onchange()
    save.onclick=async()=>{
      if(custom!==book)return
      if(blocked()){info.textContent='翻訳を一時停止してから操作してください。';return}
      if(row.versions!==versions){history(idx);return}
      save.disabled=pick.disabled=true
      try{
        await saveVersion(book,idx,versions[pick.selectedIndex])
        if(custom===book){refresh();if(save.isConnected)modal.close()}
      }catch(e){info.textContent=showError(e);save.disabled=pick.disabled=false}
    }
  }
  function edit(idx) {
    if (!custom) return
    if (blocked()) return popup('訳文の編集','翻訳を一時停止してから編集してください。')
    const book=custom, row=book.rows[idx]
    popup('訳文の編集　·　p. '+row.p,'<div class="editSource" lang="en">'+safe(readable.text(row))+'</div><textarea aria-label="訳文" id="editedText"></textarea><div class="row"><small id="editStatus">編集内容はこの端末に保存されます。</small><button id="editSave" class="primary">保存</button></div>')
    const field=$('editedText'),save=$('editSave'),info=$('editStatus')
    field.value=row.j
    save.onclick=async()=>{
      const j=field.value.trim()
      if(!j){info.textContent='訳文を入力してください。';return}
      if(custom!==book||blocked())return
      const record={j,flowSource:readable.text(row),bodyOnly:true,from:row.from,to:row.to,flag:compare(readable.text(row),j,row.to||'ja'),edited:true,model:row.model,at:Date.now()}
      save.disabled=true
      try {
        await saveVersion(book,idx,record)
        if(custom===book){restoreProgress();refresh();if(field.isConnected)modal.close()}
      }catch(e){info.textContent=showError(e);save.disabled=false}
    }
    field.focus()
  }
  function groups(book,ids,limit=batchLimit()){
    const max=isGPUModel(chosenModel)?7000:isLocalModel()?1400:4200
    const arr=[]
    let length=0
    for(const i of ids){
      const prev=arr.at(-1),len=readable.text(book.rows[i]).length
      if(!prev||len>1400||readable.text(book.rows[prev.at(-1)]).length>1400||prev.length>=limit||i!==prev.at(-1)+1||length+len>max){arr.push([i]);length=len}
      else{prev.push(i);length+=len}
    }
    return arr
  }
    // Retry only missing rows. Never store truncated text as a completed translation.
  const outputFailure=e=>e?.badOutput||e?.untranslated||/途中で切れ|訳文が途中|訳文の件数|訳文の数|階層を照合|翻訳結果の照合|区分を照合|文数を確認|翻訳する原文は1/.test(e?.message||'')
  function pieces(s,max){
    const result=[]
    while(s.length>max){
      const head=s.slice(0,max)
      const stops=[...head.matchAll(/(?:[.!?;。！？]\s+|\n+|[。！？])/g)]
      let p=stops.at(-1)
      if(!p||p.index<max*.26)p=[...head.matchAll(/(?:[,，、]\s*|\s+)/g)].at(-1)
      let pos=p&&p.index>=max*.15?p.index+p[0].length:max
      if(/[\uD800-\uDBFF]/.test(s[pos-1]))pos--
      result.push(s.slice(0,pos));s=s.slice(pos)
    }
    result.push(s)
    return result.filter(t=>t.trim())
  }
  async function salvage(book,i,signal,together){
    const source=typeset.prose(book.rows[i]),ctrl=new AbortController()
    const stop=()=>ctrl.abort(),guard=()=>{
      signal?.throwIfAborted();ctrl.signal.throwIfAborted()
      if(book!==custom||running&&paused)throw Error('停止しました。')
    }
    pending=ctrl
    signal?.addEventListener('abort',stop,{once:true})
    async function translatePart(part,depth){
      guard()
      const response=await credits.send('/translate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...modelParams(),from,to,text:part.trim(),combined:false,repair:true}),signal:ctrl.signal})
      const result=await response.json().catch(()=>({}));guard()
      if(!response.ok&&response.status!==422&&!(response.status===502&&/訳文|件数|文数|途中で/.test(result.error||'')))throw Error(result.error||'翻訳モデルに接続できません。')
      const check=response.ok&&typeof result.translation==='string'&&result.translation.trim()?translation32.inspect(part.trim(),result.translation.trim(),from,to,null):null
      if(check&&!check.problem&&check.j?.trim())return check.j.trim()
      if(!depth||part.trim().length<65)throw Object.assign(Error('短く分けても訳文を確認できませんでした。'),{badOutput:true})
      return merge(pieces(part,Math.ceil(part.length/2)),depth-1)
    }
    async function merge(parts,depth){
      let t=''
      for(const part of parts){
        const value=await translatePart(part,depth)
        t+=value+(/\n\s*\n\s*$/.test(part)?'\n\n':/[\w)]$/.test(value)||!['ja','zh'].includes(to)?' ':'')
      }
      return t.trim()
    }
    try{
      const j=await merge(pieces(source,Math.min(420,Math.max(90,Math.ceil(source.length/2)))),1)
      guard()
      const check=translation32.inspect(source,j,from,to,null)
      if(!j||check.problem)throw Object.assign(Error(invalidMessage),{badOutput:true})
      await saveVersion(book,i,{j:check.j,flowSource:readable.text(book.rows[i]),bodyOnly:true,filtered:readable.tidy()&&readable.uncut(book.rows[i])!==book.rows[i].e,combined:together?outline.simple(check.j):null,from,to,model:modelTitle(),flag:compare(source,check.j),at:Date.now()})
    }finally{signal?.removeEventListener('abort',stop);if(pending===ctrl)pending=null}
  }
  async function group(book,ids,signal,together=false,notice=null){
    const guard=()=>{
      signal?.throwIfAborted()
      if(running&&paused||book!==custom)throw Error('停止しました。')
    }
    let failure
    try{await rawGroup(book,ids,signal,together,notice)}
    catch(e){
      guard()
      if(!outputFailure(e))throw e
      failure=e
    }
    const skipped=[]
    for(const i of ids){
      guard()
      const r=book.rows[i]
      if(translated(r)&&!(single&&running&&failure&&ids.length===1))continue
      notice?.(i)
      try{
        await salvage(book,i,signal,together)
        if(!translated(r))throw Object.assign(Error(invalidMessage),{badOutput:true})
      }catch(e){
        guard()
        if(!outputFailure(e))throw e
        if(single&&running&&translated(r))throw Error('出力を確認できなかったため、以前の訳を残しました。')
        const flag='未訳 · 再試行後も訳文を確認できなかったため、原文を保持しました。'
        const info={idx:i,flag,from,to,source:readable.text(r)}
        await access(['translations'],'readwrite',g=>[g('translations').put(info,'skip:'+book.id+':'+i)])
        r.untranslated=true;r.flag=flag;r.skipInfo=info;skipped.push(i);updateUnit(i)
      }
    }
    return skipped
  }

  async function rawGroup(book,ids,signal,together=false,notice=null){
    const check=()=>{
      signal?.throwIfAborted()
      if(book!==custom||running&&paused)throw Error('停止しました。')
    }
    check()
    if(ids.some(i=>!readable.text(book.rows[i])))throw Error('本文以外の区分は翻訳できません。')
    const textIds=ids.filter(i=>typeset.prose(book.rows[i]))
    for(const i of ids)if(!textIds.includes(i))await one(book,i,signal,together)
    ids=textIds
    if(!ids.length)return
    if(ids.length===1)return one(book,ids[0],signal,together)
    const ctrl=new AbortController(),cancel=()=>ctrl.abort(),model=modelTitle(),gpu=isGPUModel(chosenModel)
    pending=ctrl
    signal?.addEventListener('abort',cancel,{once:true})
    const timer=setTimeout(cancel,(chosenModel==='codex'||gpu)?610000:245000)
    const retry=[],wrong=new Set()
    try{
      const r=await credits.send('/translate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...modelParams(),from,to,combined:together,texts:ids.map(i=>typeset.prose(book.rows[i]))}),signal:ctrl.signal})
      const data=await r.json().catch(()=>({}))
      ctrl.signal.throwIfAborted()
      if(r.status===422&&!gpu&&isLocalModel()){
        const mid=Math.ceil(ids.length/2)
        clearTimeout(timer)
        await rawGroup(book,ids.slice(0,mid),signal,together,notice)
        return await rawGroup(book,ids.slice(mid),signal,together,notice)
      }
      if(!r.ok&&!(gpu&&[422,502].includes(r.status)))throw Object.assign(Error(data.error||'翻訳できませんでした。'),{badOutput:r.status===422})
      const valid=Array.isArray(data.results)&&data.results.length===ids.length
      if(!valid&&!gpu)throw Error('翻訳結果の照合に失敗しました。')
      for(const [k,idx] of ids.entries()){
        ctrl.signal.throwIfAborted()
        const entry=valid&&data.results[k]
        if(typeof entry?.translation!=='string'||!entry.translation.trim()||together&&entry.combined?.lines?.join('')!==entry.translation){
          retry.push(idx);continue
        }
        const source=typeset.prose(book.rows[idx])
        const {j,combined,problem}=translation32.inspect(source,entry.translation,from,to,entry.combined)
        if(problem){
          wrong.add(idx);retry.push(idx)
          if(!isLocalModel())rejectOutput(book,idx)
          continue
        }
        await saveVersion(book,idx,{j,flowSource:readable.text(book.rows[idx]),combined,from,to,model,bodyOnly:true,filtered:readable.tidy()&&readable.uncut(book.rows[idx])!==book.rows[idx].e,flag:compare(source,j),at:Date.now()})
      }
    }catch(e){
      if(ctrl.signal.aborted&&!signal?.aborted&&!paused)throw Error('翻訳が時間内に完了しませんでした。1区分ずつ再開できます。')
      throw e
    }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);if(pending===ctrl)pending=null}
    if(!retry.length)return
    if(!isLocalModel()&&wrong.size)throw rejectOutput(book,[...wrong][0])
    if(!gpu&&retry.some(i=>!wrong.has(i)))throw Error('一部の区分を照合できませんでした。確認済みの訳は保存しました。')
    // A failed GPU slot must never cause the other slots to be translated twice.
    let firstError
    for(const idx of retry){
      check()
      notice?.(idx)
      try{await one(book,idx,signal,together,wrong.has(idx))}
      catch(e){
        check()
        if(!e.badOutput)throw Object.assign(e,{failedIndex:idx})
        firstError??=Object.assign(e,{failedIndex:idx})
      }
    }
    if(firstError)throw firstError
  }

  async function one(book, idx, signal, together=false, repair=false, excerpt) {
    signal?.throwIfAborted()
    if(book!==custom||running&&paused)throw Error('停止しました。')
    const row = book.rows[idx], model = modelTitle(),full=excerpt||readable.text(row),source=typeset.prose(row,full)
    if(full&&!source){
      if(excerpt)return full
      return saveVersion(book,idx,{j:full,flowSource:full,bodyOnly:true,from,to,model:'原見出し',at:Date.now()})
    }
    if(!source)throw Error('本文以外の区分は翻訳できません。')
    const ctrl = new AbortController()
    const stopOne=()=>ctrl.abort()
    signal?.addEventListener("abort",stopOne,{once:true})
    pending = ctrl
    const timer = setTimeout(() => ctrl.abort(), (chosenModel==='codex'||isGPUModel(chosenModel))?610000:240000)
    try {
      async function request(text,list,retry=false){
        ctrl.signal.throwIfAborted()
        const response=await credits.send('/translate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...modelParams(),from,to,text,combined:list,repair:retry}),signal:ctrl.signal})
        const result=await response.json().catch(()=>({}))
        ctrl.signal.throwIfAborted()
        if(list&&isLocalModel()&&[422,502].includes(response.status)&&/階層|文数|件数/.test(result.error||''))return request(text,false,true)
        if(!response.ok||result.error||typeof result.translation!=='string'||!result.translation.trim()){
          throw Object.assign(Error(result.error?.message||result.error||(response.status===409?'他の生成処理の終了後に再開してください。':'訳文を取得できません。接続を確認して再開してください。')),{badOutput:response.status===422||response.status===502&&/訳文|件数|文数|途中で/.test(result.error||""),failedIndex:idx})
        }
        const j=result.translation.trim()
        if(list&&(!Array.isArray(result.combined?.lines)||result.combined.lines.join('')!==j||!Array.isArray(result.combined.levels)||result.combined.levels.length!==result.combined.lines.length))return translation32.inspect(text,j,from,to,null)
        return translation32.inspect(text,j,from,to,list?result.combined:null)
      }
      let value
      if(!(isLocalModel()&&(repair||issue(row))))value=await request(source,together)
      if((!value||value.problem)&&isLocalModel()){
        const parts=translation32.chunks(source,from),out=[]
        for(const part of parts){
          const v=await request(part.trim(),false,true)
          if(v.problem)throw rejectOutput(book,idx)
          out.push(v.j+(/\n\s*\n\s*$/.test(part)?'\n\n':''))
        }
        value=translation32.inspect(source,out.join('').trim(),from,to,null)
      }
      if(value.problem)throw rejectOutput(book,idx)
      if(excerpt)return value.j
      const j=value.j,flag=compare(source,j)
      const combined=together?(value.combined||outline.simple(j)):null
      await saveVersion(book,idx,{j,flowSource:full,bodyOnly:true,filtered:readable.tidy()&&readable.uncut(row)!==row.e,combined,from,to,flag,model,at:Date.now()})
    } catch(e) {
      if (ctrl.signal.aborted && !paused) throw Error('翻訳が時間内に完了しませんでした。再開するとこの箇所から再試行します。')
      throw e
    } finally { clearTimeout(timer);signal?.removeEventListener("abort",stopOne);pending=null }
  }
  const languages={auto:'自動検出',en:'英語',ja:'日本語',zh:'中国語（簡体字）',ko:'韓国語',fr:'フランス語',de:'ドイツ語',es:'スペイン語',pt:'ポルトガル語',it:'イタリア語'}
  let from='en',to='ja',artStatus=''
  const translated=r=>r.j&&!r.untranslated&&flow28.valid(r)&&(!biblio.part(r)||r.bodyOnly&&!biblio.only(r))&&(!r.filtered||readable.tidy())&&(r.from||'en')===from&&(r.to||'ja')===to
  function languageChange(a,b){
    if(blocked())return
    from=a;to=b;status='';paused=false
    store('folio.lang.'+custom.id,{from,to});restoreProgress()
    if(mode!==2)setMode(2)
    outline.refresh()
    refresh()
  }
  function viewMode(which){
    scopeOpen=false
    outline.display(which===3,which===3?0:which)
  }
  function flowControls(action){
    const lock=blocked()&&!loading?' disabled':''
    function select(id,label,value){
      return '<label class="toolSelect"><span>'+label+'</span><select id="'+id+'"'+lock+' onchange="imp.languageChange(document.getElementById(&quot;fromLang&quot;).value,document.getElementById(&quot;toLang&quot;).value)">'+Object.entries(languages).filter(([k])=>id==='fromLang'||k!=='auto').map(([k,n])=>'<option value="'+k+'"'+(k===value?' selected':'')+'>'+n+'</option>').join('')+'</select></label>'
    }
    return '<div class="toolsMain">'+modelControl('翻訳モデル',lock)+
      '<div class="toolPair">'+select('fromLang','翻訳元',from)+'<button class="toolSwap" type="button" title="言語を入れ替える" aria-label="言語を入れ替える" onclick="imp.languageChange(document.getElementById(&quot;toLang&quot;).value,document.getElementById(&quot;fromLang&quot;).value)"'+(from==='auto'?' disabled':lock)+'>@arrow-right-left@</button>'+select('toLang','翻訳先',to)+'</div>'+action+'</div>'
  }
  // Keep the PDF row IDs stable, including when a section starts inside a row.
  const sectionPrefs=new Map()
  let scopeOpen=false,activeSection=null
  const optional=new Set(['謝辞','著者の貢献','研究資金','データの利用','申告事項','補足情報','利益相反','免責事項','巻末の図説明','その他の情報'])
  const includesSection=(key,label)=>key===label||label.startsWith(key+' › ')
  const partReady=(r,c,i)=>!r.sectionParts||r.sectionParts[i]?.text===c.text&&!!r.sectionParts[i].j
  function sections(only=null,allChunks=null){
    const labels=new Map(),byRow=new Map(),omitted=new Set(),targets=new Map()
    const resultHeading=rows.some(r=>typeset.sectionBlock(r)?.lines.some(x=>x.major&&x.label.startsWith('結果')))
    let main='本文',key=main,afterRefs=false
    const pick=name=>only===null?(sectionPrefs.get(name)??!optional.has(name)):includesSection(only,name)
    const tail=rows.findLastIndex((r,i)=>readable.text(r).length>180&&!plates29.caption(i)&&!biblio.only(r)&&!/^fig(?:ure)?\.?\s*\d/i.test(readable.text(r)))
    for(const [i,r] of rows.entries()){
      const b=typeset.sectionBlock(r)
      if(biblio.part(r)&&!biblio.part(r).before)afterRefs=true
      if(!readable.text(r))continue
      const chunks=[]
      if(b?.lead)key=main=b.lead.label
      const lines=b?.lines?.length?b.lines:[{raw:readable.text(r)}]
      for(const x of lines){
        const t=x.raw.trim()
        if(!t)continue
        const legend=/^(?:extended data |supplementary )?(?:fig(?:ure)?\.?|図)\s*[Ss]?\d/i.test(t)
        if(x.major&&!x.abstractPart)key=main=x.label
        else if(/^(?:figure legends?|figure captions?|図の説明|図説明|図注)\s*[:：]?$/i.test(t))key=main='巻末の図説明'
        else if(/^(?:disclaimer|publisher['’]s note|免責事項)\b/i.test(t))key=main='免責事項'
        else if(/^(?:online content|reporting summary|additional information|code availability|ethics declarations|correspondence and requests|open access\b|copyright\b)/i.test(t))key=main='その他の情報'
        else if(/^(?:credit authorship contribution|authors?['’]? contributions?)\b/i.test(t))key=main='著者の貢献'
        else if(/^(?:declaration of competing interest|competing interests?|conflicts? of interest)\b/i.test(t))key=main='利益相反'
        else if(x.minor&&!optional.has(main)&&!legend){
          if(main==='序論'&&!resultHeading)main='本文'
          key=main+' › '+t
        }
        const label=(legend||plates29.caption(i))&&(afterRefs||i>tail||optional.has(main))?'巻末の図説明':key
        labels.set(label,pick(label))
        if(!targets.has(label)){
          const lead=x===lines[0]&&b?.lead?.label===label?b.lead:x
          targets.set(label,{i,p:r.p,part:lead.key,missing:false})
        }
        if(chunks.at(-1)?.label===label)chunks.at(-1).text+='\n\n'+t
        else chunks.push({label,text:t,on:pick(label)})
      }
      if(chunks.length&&chunks.every(c=>optional.has(c.label)&&!c.on))omitted.add(r)
      const ready=translated(r)
      chunks.forEach((c,j)=>{
        if(!typeset.prose(r,c.text)||ready&&partReady(r,c,j))return
        targets.get(c.label).missing=true
        const parent=targets.get(c.label.split(' › ')[0])
        if(parent)parent.missing=true
      })
      if(allChunks)allChunks.set(r,chunks)
      if(chunks.some(c=>c.on&&typeset.prose(r,c.text)))byRow.set(r,chunks)
      if(biblio.part(r))afterRefs=true
    }
    return {labels,byRow,omitted,targets}
  }
  function paperChunks(){
    const all=new Map()
    sections(null,all)
    return all
  }
  function chooseSection(index,value){
    if(blocked())return
    const keys=[...sections().labels.keys()]
    if(index===-2)sectionPrefs.clear()
    else for(const k of keys)if(index===-1||includesSection(keys[index],k))sectionPrefs.set(k,value)
    scopeOpen=true;status='';refresh()
  }
  function sectionUI(scope,lock){
    const a=[...scope.labels],n=a.filter(x=>x[1]).length
    if(!a.length)return ''
    const button=(s,i,v)=>'<button type="button"'+lock+' onclick="imp.chooseSection('+i+','+v+')">'+s+'</button>'
    return '<details class="txScope" '+(scopeOpen?'open':'')+' ontoggle="if(this.isConnected)imp.scopeToggle(this.open)"><summary>翻訳範囲　'+(sectionPrefs.size?n+' / '+a.length+' 項目':'主要な章')+'</summary><div>'+button('主要な章',-2,true)+button('すべて選択',-1,true)+button('すべて解除',-1,false)+'</div><div class="scopeList">'+
      a.map(([k,v],i)=>{
        const [parent,child]=k.split(' › '),nested=child&&scope.labels.has(parent)
        return '<label class="'+(nested?'scopeChild':'')+'" data-page="'+scope.targets.get(k).p+'"><input type="checkbox"'+lock+(v?' checked':'')+' onchange="imp.chooseSection('+i+',this.checked)"><span>'+safe(child||k)+'</span></label>'
      }).join('')+'</div><div class="toolsBottom">'+readable.control()+'</div></details>'
  }
  // Place one action at the first occurrence, even if only a later page is missing.
  function sectionButtons(scope){
    if(!custom||offline||mode===2||outline.enabled())return
    scope??=sections()
    const old=new Map(Array.from(page.querySelectorAll('.scopeTranslate'),el=>[el.dataset.scope,el]))
    for(const [label,target] of scope.targets){
      if(!target.missing)continue
      let button=old.get(label)
      if(!button){
        // In bilingual mode only the original column always contains the headings.
        const field=$('u'+target.i)?.querySelector(':scope > .formatted')
        if(!field)continue
        const anchor=target.part&&field.querySelector('[data-part="'+target.part+'"]')
        button=document.createElement('button')
        button.type='button'
        button.className='scopeTranslate'
        button.dataset.scope=label
        button.title=label+' の未訳部分を翻訳'
        button.setAttribute('aria-label',label+'を翻訳')
        button.onclick=()=>start(undefined,false,false,false,label)
        if(anchor?.matches('p'))anchor.before(button)
        else (anchor||field).prepend(button)
      }
      old.delete(label)
      button.disabled=blocked()
      const text=activeSection===label?'翻訳中':'翻訳'
      if(button.textContent!==text)button.textContent=text
    }
    for(const button of old.values())button.remove()
  }
  function covered(r,scope){
    if(!translated(r))return false
    if(!r.sectionParts)return true
    return scope.byRow.get(r)?.every((c,i)=>!c.on||!typeset.prose(r,c.text)||partReady(r,c,i))
  }
  async function sectionRow(book,i,chunks){
    const r=book.rows[i],parts=[]
    for(const [idx,c] of chunks.entries()){
      const old=translated(r)&&r.sectionParts?.[idx]
      const j=old?.text===c.text&&old.j?old.j:c.on?await one(book,i,undefined,false,false,c.text):''
      parts.push({text:c.text,j})
    }
    if(book!==custom||paused)throw Error('停止しました。')
    const j=parts.map(p=>p.j||p.text).join('\n\n')
    await saveVersion(book,i,{j,sectionParts:parts,flowSource:readable.text(r),from,to,bodyOnly:true,model:modelTitle(),at:Date.now()})
  }

  async function start(idx,serial=false,restoreList,repairOnly=false,only=null) {
    if (!custom || blocked()) return
    if(pendingAI()){status=artBusy()&&!isLocalModel()?'作図と並行するにはローカルの翻訳モデルを選んでください。':'同じGPUで質問に回答中です。';refresh();return}
    const book = custom
    if(from===to){status='翻訳元と翻訳先に異なる言語を指定してください。';refresh();return}
    single = Number.isInteger(idx)
    if(single&&(!book.rows[idx]||!readable.text(book.rows[idx])))return
    const scope=sections(only),doneRow=r=>single?translated(r):covered(r,scope)
    const list=!repairOnly&&restoreList===true,ids=single?[idx]:book.rows.map((r,i)=>i).filter(i=>scope.byRow.has(book.rows[i])&&(!repairOnly||issue(book.rows[i])))
    if(!ids.length)return
    const completed=()=>ids.filter(i=>doneRow(book.rows[i])).length
    const listed=()=>ids.filter(i=>doneRow(book.rows[i])&&outline.items(i)).length
    if(single && book.rows[idx].edited && !confirm('編集した訳文を履歴に残して再翻訳しますか？'))return
    if(!single&&ids.some(i=>book.rows[i].edited&&!flow28.valid(book.rows[i]))&&!confirm('本文の区切りが変わった箇所に手入力の訳があります。以前の訳を履歴に残し、つながった文章を翻訳しますか？'))return
    const needText=single||completed()<ids.length||(list&&listed()<ids.length)
    if(needText&&(!await allowModel('translate')||book!==custom||blocked()||pendingAI()))return
    if(needText&&!isLocalModel()){
      const todo=ids.filter(i=>single||!doneRow(book.rows[i]))
      const old=list&&!single?ids.filter(i=>doneRow(book.rows[i])&&!outline.items(i)):[]
      const cost=chosenModel==='codex'?'Codex 利用枠を使います。':credits.estimate(chosenModel,[...todo.map(i=>readable.text(book.rows[i])),...old.map(i=>book.rows[i].j)],groups(book,todo,serial?1:batchLimit()).length+old.length)+'\n'+credits.state()
      if(!confirm(modelTitle()+' に対象の文章を送ります。\n'+cost+'\n開始しますか？'))return
    }
    if(book!==custom||blocked()||pendingAI())return
    if(list!==outline.enabled())outline.display(list,0)
    else if(mode===2)setMode(0)
    jobs.clear(true)
    running=true;paused=false;stopped=false;serialMode=serial;status=''
    activeSection=only
    const resume=solo=>start(idx,solo,list,repairOnly,only)
    const name=modelTitle(),size=ids.length
    const taskTitle=only?'翻訳 · '+only.split(' › ').at(-1):list?'全文訳＆箇条書き':'翻訳'
    const tx=single||completed()<size?jobs.add('translate',taskTitle,name+(serial?' · 1区分ずつ':''),size,single?0:completed(),'待機中',resume,!single&&size>1&&batchLimit()>1):null
    const backlog=list&&!single?ids.filter(i=>doneRow(book.rows[i])&&!outline.items(i)):[]
    const ob=backlog.length?jobs.add('outline','既存訳の箇条書き',name,backlog.length,0,'待機中',resume):null
    let arranged=0
    const tracks=[tx,ob].filter(Boolean)
    let current;const skipped=new Set()
    try{
      const mixed=i=>!single&&scope.byRow.get(book.rows[i])?.length>1
      const batches=groups(book,ids.filter(i=>single||!doneRow(book.rows[i])),serial?1:batchLimit())
      for(const pack of batches.flatMap(g=>g.some(mixed)?g.map(i=>[i]):[g])){
        if(paused||custom!==book)break
        const i=pack[0];currentIndex=i
        if(single||!doneRow(book.rows[i])){
          artStatus='p. '+book.rows[i].p+'　'+pack.length+' 区分を'+(isGPUModel(chosenModel)&&pack.length>1?'並列':'')+'翻訳中';current=tx;tx(null);ob?.(null,'待機中');refresh()
          try{
            if(mixed(i)){
              try{await sectionRow(book,i,scope.byRow.get(book.rows[i]))}
              catch(e){
                if(!outputFailure(e))throw e
                skipped.add(i)
                // A failed neighbour must not hide or discard a previously saved part.
                const row=book.rows[i]
                row.flag=invalidMessage
                if(!translated(row))row.untranslated=true
              }
              continue
            }
            const lost=await group(book,pack,undefined,list,idx=>{
              currentIndex=idx;artStatus='p. '+book.rows[idx].p+'　区分 '+(idx+1)+' を単独で再試行中'
              tx(completed(),'実行中',artStatus);refresh()
            })
            lost.forEach(i=>skipped.add(i))
          }finally{if(!single)tx(completed()+skipped.size,'待機中')}
          if(single&&!paused)tx(1)
        }
      }

      for(const i of backlog){
        if(jobs.skipped('outline'))break
        if(paused||book!==custom)break
        currentIndex=i
        if(!outline.items(i)){
          current=ob;tx?.(null,'待機中');ob(null);artStatus='p. '+book.rows[i].p+' を箇条書きに整形中'
          refresh()
          pending=new AbortController()
          await outline.make(i,false,pending.signal,modelParams(),name)
          ob(++arranged,'待機中')
        }
      }
      if(!paused&&book===custom&&completed()+skipped.size!==size){
        current=tx
        throw Error('未処理の区分があります。翻訳を再開してください。')
      }
      if(!paused&&book===custom){
        status='処理が完了しました。'+(skipped.size?'翻訳済み '+completed()+' / '+size+' 区分。未訳 '+skipped.size+' 区分は原文を保持しました。':'')+(list?outline.summary():'')
      }
    }catch(e){
      if(!paused){
        const i=e.failedIndex??(current===tx?ids.find(k=>!doneRow(book.rows[k])):null)??currentIndex
        status='p. '+book.rows[i]?.p+' · 区分 '+(i+1)+'　'+showError(e)
      }
    }finally{
      for(const track of tracks){
        const phase=status.startsWith('処理が完了しました。')?'完了':track!==current?'停止':paused?(stopped?'停止':'一時停止'):'エラー'
        track(track===tx&&!single?completed()+skipped.size:null,phase,phase==='エラー'||track===tx&&skipped.size&&phase==='完了'?status:'')
      }
      serialMode=false;activeSection=null
      artStatus='';pending=null;currentIndex=-1;running=false;refresh()
    }
  }
  function translationCounts(){
    const scope=sections(),all=[...scope.byRow.keys()],done=all.filter(r=>covered(r,scope)).length
    const skipped=all.filter(r=>!translated(r)&&issue(r)).length
    return {done,total:all.length,skipped}
  }
  function restoreProgress(){
    if(!custom||offline||running||outline.busy())return
    const scope=sections(),all=[...scope.byRow.keys()],done=all.filter(r=>covered(r,scope)).length
    radarProgress.saved(custom.id,{total:all.length,done,skipped:all.filter(r=>!translated(r)&&issue(r)).length})
    jobs.clear(true)
    const left=all.filter(r=>!translated(r)&&issue(r)).length
    if(left&&done+left===all.length){const t=jobs.add('translate','全文訳の処理',currentModelTitle(),all.length,all.length,'完了');t(all.length,'完了','翻訳済み '+done+' / '+all.length+' 区分。未訳 '+left+' 区分は原文を保持しました。');return}
    if(done>0&&done<all.length)jobs.add('translate','保存済みの翻訳',currentModelTitle(),all.length,done,'停止',solo=>start(undefined,solo),true)
  }
  function dismiss(){status='';paused=true;refresh()}
  function pause(stop=false) {
    stopped=stop
    if(loading)importCtrl?.abort()
    paused = true
    pending?.abort()
    refresh()
  }
  function warnings() {
    if (!custom) return
    const pages=[...new Set(rows.filter(r=>!r.e).map(r=>r.p))]
    const scans=pages.map(n=>'<button class="nav hit" onclick="sourcePage('+n+')">p. '+n+'　テキストなし　原文PDF @arrow-up-right@</button>').join('')
    popup('翻訳の確認箇所', scans+custom.rows.map((r,i) => !r.flag||issue(r)||!readable.text(r)||biblio.only(r) ? '' :
      '<button class="nav hit" onclick="jump('+i+')" style="display:block;height:auto;white-space:normal;overflow-wrap:anywhere;text-align:left;width:100%;padding:12px">'+
      '<b>p. '+r.p+'　区分 '+(i+1)+'</b><br><small>'+safe(r.flag)+'</small><br>'+safe(readable.text(r).slice(0,105))+'</button>'
    ).join('') || '<p>確認が必要な箇所はありません。</p>')
  }
  function job(scope){
    if(!custom||outline.enabled())return ''
    scope??=sections()
    const available=[...scope.byRow.keys()],n=available.length,done=available.filter(r=>covered(r,scope)).length
    const failed=new Set(rows.filter(r=>!r.e).map(r=>r.p)).size
    const check=available.filter(r=>r.flag&&!issue(r)&&!biblio.only(r)).length,misses=available.filter(issue)
    const lock=blocked()&&!loading?' disabled':''
    const run='<button class="primary toolAction" onclick="imp.start()"'+lock+'>'
    const action=running?'<button class="secondary toolAction" onclick="imp.pause(true)">@square@ 停止</button>':
      !n?'<span class="toolDone">対象なし</span>':
      done<n?run+'@play@ '+(done?'翻訳を再開':'翻訳を開始')+'</button>':
      '<span class="toolDone">@circle-check@ 翻訳済み</span>'
    const warnings=[]
    if(!running&&status&&!status.startsWith('処理が完了しました。'))warnings.push(safe(status))
    if(!running&&available.some(r=>r.j&&!flow28.valid(r)))warnings.push('本文の変更箇所は再開時に翻訳します。')
    const extra=(misses.length&&!running?'<button onclick="jump('+rows.indexOf(misses[0])+')">未訳 '+misses.length+' 件</button><button onclick="imp.start(undefined,true,false,true)"'+lock+'>@rotate-ccw@ 未訳だけ再翻訳</button>':'')+
      (check||failed?'<button onclick="imp.warnings()">要確認 '+(check+failed)+' 件 @arrow-up-right@</button>':'')
    const direct=running&&activeSection?sections(activeSection):null
    const progress=direct
      ?safe(activeSection)+'　'+[...direct.byRow.keys()].filter(r=>covered(r,direct)).length+' / '+direct.byRow.size+' 区分'
      :done+' / '+n+' 区分'
    return '<div class="toolDeck" aria-label="翻訳設定"><div class="toolsTitle"><span role="status">'+(running?'翻訳中':paused?'停止中':'翻訳')+' <b>'+progress+'</b></span>'+extra+'</div>'+
      flowControls(action)+sectionUI(scope,lock)+(warnings.length?'<ul role="status" class="toolNotices">'+warnings.map(w=>'<li>'+w+'</li>').join('')+'</ul>':'')+'</div>'
  }
  return {paperChunks,targetLanguage:()=>languages[to],omitted:()=>sections().omitted,chooseSection,sectionButtons,scopeToggle:v=>scopeOpen=v,readFile,loadBook,splitText,showError,languages,batchLang:(a,b)=>{from=a;to=b;paused=false;stopped=false},checkSaved,promptFor,artBusy,drawingBlocked,stopImages:pause=>atlas.stop(pause),translationCounts,restoreProgress,dismiss,groups,group,viewMode,sameLanguage:()=>from===to,one,access,refresh,translated,languageChange,sourceLang:()=>from==='auto'?'und':from,library, job, start, pause, warnings, edit, historyHTML, history, openStored, busy:blocked}
})()
function lib() {return imp.library()}
function jobHTML() {return imp.job()}
function translateRow(idx) {return imp.start(Number(idx))}

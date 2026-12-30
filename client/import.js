// PDF source, extracted text, and per-block translations are kept separately.
// Finishing one translation never rewrites the PDF or other blocks.
const imp = (() => {
  let dbPromise, loading = false, running = false, paused = false, pending = null
  let status = '', scanLabel = '', currentIndex = -1, single = false
  const safe = text => esc(String(text ?? ''))
  const blocked = () => loading || running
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
    const [book, bytes, rows, pairs] = await access(storeNames, 'readonly', get => [
      get('index').get(id), get('source').get(id), get('blocks').get(id),
      get('translations').getAll(IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]))
    ])
    if (!book || !rows || !bytes) throw Error('PDFが見つかりません。もう一度取り込んでください。')
    for (const pair of pairs) if (rows[pair.idx]) Object.assign(rows[pair.idx], versionOf(pair), {versions:pair.versions || []})
    return { ...book, bytes, rows }
  }

  function importStatus(msg) {
    scanLabel = msg
    if ($('impStatus')) $('impStatus').textContent = msg
  }
  function refresh() {
    if ($('job')) $('job').innerHTML = job()
    if ($('impPick')) $('impPick').disabled = blocked()
    $('impBooks')?.querySelectorAll('button').forEach(el => el.disabled = blocked())
    if ($('impStatus') && !loading) importStatus(running ? '翻訳中です。中断してから論文を切り替えてください。' : '')
  }
  async function library() {
    popup('ライブラリ', '<div class="row"><button class="primary" id="impPick">英語のPDFを追加</button><small>この端末に保存</small></div><p class="tiny" style="margin:12px 0">文字を選択できるPDFに対応しています。段組み・数式・表は原図と照合してください。画像だけのページは翻訳できません。</p><div id="impStatus" role="status"></div><div id="impBooks"></div>')
    $('impPick').onclick = () => { if (!blocked()) $('pickPDF').click() }
    const target = $('impBooks')
    function item(id, title, desc) {
      const b = document.createElement('button')
      b.className = 'nav'
      b.style.cssText = 'text-align:left;white-space:normal;height:auto;width:100%;padding:14px 10px;display:block;overflow-wrap:anywhere'
      b.innerHTML = '<b>' + safe(title) + '</b><br><small>' + safe(desc) + ((custom?.id || null) === id ? '　·　閲覧中' : '') + '</small>'
      b.disabled = blocked()
      b.onclick = () => openStored(id)
      target.append(b)
    }
    item('demo',examplePaper().title,'表示用サンプル')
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
    await usePaper(book)
    document.body.classList.remove('open')
    modal.close()
  }
  async function load(fn) {
    if (blocked()) return
    loading = true
    refresh()
    importStatus('読み込み中…')
    let problem = ''
    try { await fn() }
    catch(e) { problem = showError(e) }
    finally {
      loading = false
      refresh()
      if (problem) {
        if ($('impStatus') && modal.open) importStatus(problem)
        else popup('読み込みを完了できませんでした', '<p>' + safe(problem) + '</p>')
      }
    }
  }
  function openStored(id) {
    return load(async () => switchTo(id==='demo'?examplePaper():await loadBook(id)))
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
  async function readFile(file) {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const id = 'pdf-' + Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)), b => b.toString(16).padStart(2,'0')).join('')
    const [prior] = await access(['index'], 'readonly', get => [get('index').get(id)])
    if (prior) return switchTo(await loadBook(id))
    const doc = await openDoc(bytes)
    const count = doc.numPages, rows = []
    let title = file.name.replace(/\.pdf$/i,'') || 'PDF'
    try {
      const meta = await doc.getMetadata().catch(() => null)
      const supplied = meta?.info?.Title?.trim()
      if (supplied && supplied.length < 450 && !/^untitled$|^Microsoft Word/i.test(supplied)) title = supplied
      for(let p = 1; p <= count; p++) {
        importStatus('原文の抽出　' + p + ' / ' + count + ' ページ')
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
    const book = {id, count, title, total: rows.length, added: Date.now()}
    await access(['index','source','blocks'],'readwrite',get => {
      get('index').put(book,id)
      get('source').put(bytes,id)
      get('blocks').put(rows,id)
    })
    await switchTo({...book,bytes,rows})
  }
  $('pickPDF').addEventListener('change', e => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) load(() => readFile(file))
  })
  function compare(a,b) {
    const words=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen']
    const numbers = s => (s.normalize('NFKC').replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen)\b/gi,n=>words.indexOf(n.toLowerCase())).replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1').match(/\d+(?:\.\d+)?/g) || []).sort().join('|')
    const warn = []
    const normID=s=>s.normalize('NFKC').replace(/[‐‑–−-]/g,'-').replace(/\s/g,'')
    const ids=new Set(a.match(/\b[A-Z]{2,9}[- ]\s*\d{3,7}\b/g)||[])
    const missing=[...ids].filter(id=>!normID(b).includes(normID(id)))
    if(missing.length)warn.push('訳文で見つからない識別子　'+missing.slice(0,5).join('、'))
    if(/(?:^|[^0-9])\d{2,}つ/.test(b.normalize('NFKC')))warn.push('数の後の助数詞を確認してください。')

    if (numbers(a) !== numbers(b)) warn.push('原文と訳文で数値の表記または個数が異なります。')
    if (a.length > 120 && b.replace(/\s/g,'').length < a.replace(/\s/g,'').length * 0.21) warn.push('訳文が短いため、省略がないかご確認ください。')
    if (a.length > 70 && !/[ぁ-んァ-ヺ一-龥]/.test(b)) warn.push('日本語訳が得られていない可能性があります。')
    return warn.join(' ')
  }
  // Old records have no model ID. Do not infer one from the current selection.
  function versionOf(r) {
    return {j:r.j,flag:r.flag || '',edited:!!r.edited,model:r.model || '',at:r.at || 0}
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
        const versions=all.filter(v=>v.j!==next.j || v.model!==next.model || v.edited!==next.edited)
        saved={idx,...next,versions}
        table.put(saved,key)
      }
    })
    Object.assign(row,saved)
    if(custom===book)updateUnit(idx)
  }
  const attribution=v=>v.model || (v.edited?'手入力':'モデル記録なし')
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
      '<div class="versionPanel"><details><summary>原文を表示</summary><div class="editSource" lang="en">'+safe(row.e)+'</div></details>'+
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
    popup('訳文の編集　·　p. '+row.p,'<div class="editSource" lang="en">'+safe(row.e)+'</div><textarea aria-label="訳文" id="editedText"></textarea><div class="row"><small id="editStatus">編集内容はこの端末に保存されます。</small><button id="editSave" class="primary">保存</button></div>')
    const field=$('editedText'),save=$('editSave'),info=$('editStatus')
    field.value=row.j
    save.onclick=async()=>{
      const j=field.value.trim()
      if(!j){info.textContent='訳文を入力してください。';return}
      if(custom!==book||blocked())return
      const record={j,flag:compare(row.e,j),edited:true,model:row.model,at:Date.now()}
      save.disabled=true
      try {
        await saveVersion(book,idx,record)
        if(custom===book){refresh();if(field.isConnected)modal.close()}
      }catch(e){info.textContent=showError(e);save.disabled=false}
    }
    field.focus()
  }
  async function one(book, idx) {
    const row = book.rows[idx], model = modelTitle()
    const ctrl = new AbortController()
    pending = ctrl
    const timer = setTimeout(() => ctrl.abort(), 240000)
    try {
      const response = await fetch('/translate', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({...modelParams(),text:row.e}), signal:ctrl.signal})
      const result = await response.json().catch(() => ({}))
      if (ctrl.signal.aborted) throw Error('翻訳を中断しました。')
      if (!response.ok || result.error || typeof result.translation !== 'string' || !result.translation.trim()) {
        throw Error(result.error?.message || result.error || (response.status===409 ? '他の生成処理の終了後に再開してください。' : '訳文を取得できません。接続を確認して再開してください。'))
      }
      const j = result.translation.trim(), flag = compare(row.e,j)
      await saveVersion(book,idx,{j,flag,model,at:Date.now()})
    } catch(e) {
      if (ctrl.signal.aborted && !paused) throw Error('翻訳が時間内に完了しませんでした。再開するとこの箇所から再試行します。')
      throw e
    } finally { clearTimeout(timer);pending=null }
  }
  async function start(idx) {
    if (!custom || blocked()) return
    const book = custom
    single = Number.isInteger(idx)
    if(single && book.rows[idx].edited && !confirm('編集した訳文を履歴に残して再翻訳しますか？'))return
    if(!await allowModel('translate')||book!==custom||blocked())return

    running = true
    paused = false
    status = ''
    try {
      for (let i = single ? idx : 0; i < book.rows.length; i++) {
        if (paused || custom!==book) break
        const row = book.rows[i]
        if (!row?.e || (!single && row.j)) {if (single) break;continue}
        currentIndex = i
        refresh()
        await one(book,i)
        if (single) break
      }
    } catch (e) {
      if (!paused) status = 'p. ' + book.rows[currentIndex]?.p + '　' + showError(e)
    } finally {
      currentIndex = -1
      running = false
      refresh()
    }
  }
  function pause() {
    paused = true
    pending?.abort()
    refresh()
  }
  function warnings() {
    if (!custom) return
    popup('翻訳の確認箇所', custom.rows.map((r,i) => !r.flag ? '' :
      '<button class="nav hit" onclick="jump('+i+')" style="display:block;height:auto;white-space:normal;overflow-wrap:anywhere;text-align:left;width:100%;padding:12px">'+
      '<b>p. '+r.p+'　区分 '+(i+1)+'</b><br><small>'+safe(r.flag)+'</small><br>'+safe(r.e.slice(0,105))+'</button>'
    ).join('') || '<p>確認が必要な箇所はありません。</p>')
  }
  function job() {
    if(!custom) return ''
    const rows = custom.rows, available = rows.filter(r=>r.e), n = available.length, done = available.filter(r=>r.j).length
    const failed = new Set(rows.filter(r=>!r.e).map(r=>r.p)).size
    const check = available.filter(r=>r.flag).length
    const detail = running ? 'p. '+rows[currentIndex]?.p+' を翻訳中' : status || (paused ? '一時停止中' : (done===n && n ? '翻訳済み' : ''))
    let action = ''
    if (running) action = '<button class="secondary" onclick="imp.pause()">一時停止</button>'
    else if (done<n) action = '<button class="primary" onclick="imp.start()">'+(paused || done || status ? '翻訳を再開' : '全文を翻訳')+'</button>'
    return '<div class="note"><div class="row"><b>翻訳　'+done+' / '+n+' 区分</b>'+
      '<button class="jobModel" onclick="modelSettings()" title="翻訳モデルを変更">'+safe(currentModelTitle())+' · '+'ローカル'+' @chevron-down@</button>'+
      action +'</div><div role="status">'+safe(detail)+'</div>'+
      (failed?'文字を取得できないページが '+failed+' ページあります。':'')+
      (check?' 数値や訳文の確認が必要な箇所が '+check+' 件あります。':'')+
      (failed||check?' <button class="smallAction" onclick="imp.warnings()">確認箇所を開く ↗</button>':'')+
      '<div class="tiny">訳文は区分ごとに自動保存されます。モデルを切り替えて「再翻訳」すると、以前の訳と比較できます。段組み・表・数式は原文PDFと照合してください。</div></div>'
  }
  return {library, job, start, pause, warnings, edit, historyHTML, history, busy:blocked}
})()
function lib() {return imp.library()}
function jobHTML() {return imp.job()}
function translateRow(idx) {return imp.start(Number(idx))}

'use strict'
// Only build markup here, from plain strings and browser-rasterised images.
// A saved edition needs no server, scripts, external resources or credentials.
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const css=
'html{color-scheme:light dark;scroll-padding-top:80px}*{box-sizing:border-box}body{--bg:#fcfbf6;--ink:#182f33;--sub:#566c72;--ac:#066d63;--line:#d3dfdc;--tint:#e7f2ed;margin:0 auto;max-width:940px;padding:36px 5% 70px;background:var(--bg);color:var(--ink);font:16px/1.95 system-ui,"Yu Gothic",Meiryo,sans-serif;overflow-wrap:anywhere}'+
'@media(prefers-color-scheme:dark){body{--bg:#10191e;--ink:#e2ebea;--sub:#a7bdbf;--ac:#8aded0;--line:#324345;--tint:#19302f}}'+
'a,summary{color:var(--ac);text-underline-offset:4px}summary{cursor:pointer}small,footer,figcaption,.meta{color:var(--sub);font:13px/1.8 system-ui,sans-serif}.brand{font:bold 17px Georgia,serif;letter-spacing:.12em;color:var(--ac);display:flex;align-items:center;gap:14px}.brand:after{content:"";flex:1;background:var(--line);height:1px}'+
'h1{font:600 clamp(23px,4vw,38px)/1.35 Georgia,"Yu Mincho",serif;margin:26px 0 12px}h2{font-size:21px;margin:44px 0 12px;border-top:1px solid var(--line);padding-top:18px}h3{font-size:16px;margin:20px 0 4px}nav,.switch,.pages{display:flex;gap:6px 12px;flex-wrap:wrap;font-size:14px;align-items:center}nav{margin:24px 0}nav a,.pages a,.switch label{padding:4px 10px;border:1px solid var(--line);border-radius:8px;text-decoration:none}.pages a{padding:0 7px}.switch{position:sticky;top:0;z-index:1;background:var(--bg);padding:10px 0;border-bottom:1px solid var(--line);gap:5px}.switch label{cursor:pointer}.switch a{margin-left:auto}'+
'input[type=radio]{position:absolute;opacity:0;width:1px;height:1px}#j:checked~.switch [for=j],#b:checked~.switch [for=b],#e:checked~.switch [for=e],#d:checked~.switch [for=d]{background:var(--ac);color:var(--bg)}input:focus-visible~.switch{outline:2px solid var(--ac)}'+
'#j:checked~article :is(.src,.bul),#b:checked~article :is(.src,.ja),#e:checked~article :is(.ja,.bul),#d:checked~article .bul{display:none}p{margin:.5em 0 1.15em;white-space:pre-line}.src{font:17px/1.65 Georgia,serif;color:var(--sub)}li{margin:.45em 0}li::marker{color:var(--ac)}li.sub{margin-left:1.6em;list-style:circle}ul{padding-left:1.5em}.guide{padding:18px 23px;border-radius:14px;background:var(--tint)}.guide p{margin:0 0 8px}'+
'figure{margin:24px 0 36px;break-inside:avoid}img{display:block;width:100%;height:auto;background:white;border:1px solid var(--line);border-radius:10px}figcaption{padding-top:9px}figcaption b{color:var(--ac)}details{margin:12px 0}details p{font:15px/1.7 Georgia,serif}.warn{border-left:3px solid #c3852e;padding-left:14px;color:var(--sub);font-size:14px}footer{margin-top:3em;border-top:1px solid var(--line);padding-top:1em}'+
'@media(max-width:540px){body{padding:22px 16px 52px;font-size:15px}.switch{font-size:13px}.switch label{padding:4px 7px}.guide{padding:14px}html{scroll-padding-top:100px}}@media print{body{background:white;color:black;padding:0;--sub:#333;--ac:#155b50;--bg:white;--line:#bbb;font-size:11pt}.switch,nav,.pages{display:none}h1,h2,h3{break-after:avoid}figure img{max-height:72vh;object-fit:contain}}'
function shell(title,body){
 return '<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; img-src data:; style-src &#39;unsafe-inline&#39;; base-uri &#39;none&#39;; form-action &#39;none&#39;"><title>'+esc(title)+'</title><style>'+css+'</style></head><body id="top"><div class="brand">FOLIO　/　READING COPY</div>'+body+'</body></html>'
}
const page=n=>Number.isSafeInteger(n)&&n>0&&n<=1000000
const required=x=>typeof x==='string'&&x.trim()
function render(x){
 const bullets=x.bullets!==false,srcLang=x.from==='auto'?'und':esc(x.from||'en'),destLang=esc(x.to||'ja')
 if(!required(x.title)||!page(x.count)||!Array.isArray(x.rows)||!x.rows.length||!Array.isArray(x.pics)||(x.lesson&&(!required(x.lesson.text)||!Array.isArray(x.lesson.pages))))throw Error('incomplete')
 const all=x.rows.filter(r=>r.src)
 if(!all.length||all.length!==x.total||all.some(r=>r.skipped?!required(r.src)||!!r.ja:!required(r.ja)||!required(r.src)||(bullets&&(!Array.isArray(r.list?.lines)||r.list.lines.map(l=>l.text).join('')!==r.ja))))throw Error('incomplete')
 const pageSet=new Set(),art=[],orig=[],refs=[],flags=[]
 let body=''
 for(const r of x.rows){
   if(!page(r.p))throw Error('page')
   for(const f of r.refs||[])if(required(f.text))refs.push('<p><small>p. '+esc(f.p)+'</small>　'+esc(f.text)+'</p>')
   if(!r.src)continue
   if(!pageSet.has(r.p)){
     pageSet.add(r.p)
     body+='<h2 id="p'+r.p+'">p. '+r.p+(x.ocr?.includes(r.p)?'　<small>自動文字認識（英語OCR） · 原文画像と照合してください</small>':'')+'</h2>'
   }
   if(r.flag)flags.push('<li><a href="#p'+r.p+'">p. '+r.p+'</a>　'+esc(r.flag)+'</li>')
   if(r.skipped){body+='<div class="unit"><p class="warn">未訳　·　原文を保持</p><p lang="'+srcLang+'">'+esc(r.src)+'</p></div>';continue}
   body+='<div class="unit"><p class="src" lang="'+srcLang+'">'+esc(r.src)+'</p><p class="ja" lang="'+destLang+'">'+esc(r.ja)+'</p>'+(bullets?'<div class="bul">'+(r.list.simple?'':'<h3>'+esc(r.list.title)+'</h3>')+'<ul>'+r.list.lines.map(l=>'<li'+(l.depth===2?' class="sub"':'')+'>'+esc(l.text)+'</li>').join('')+'</ul></div>':'')+'</div>'
 }
 for(const f of x.pics){
   if(!page(f.p)||!/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(f.img))throw Error('image')
   const tag='<figure><img loading="lazy" alt="'+esc(f.label)+'" src="'+f.img+'"><figcaption><b>'+esc(f.label)+'</b>　'+(f.ai?'AI生成の模式図':'PDFから抽出')+'　'+(pageSet.has(f.p)?'<a href="#p'+f.p+'">p. '+f.p+'</a>':'p. '+f.p)+(f.detail?'　'+esc(f.detail):'')+'</figcaption></figure>'
   ;(f.ai?art:orig).push(tag)
 }
 if(art.length!==x.artCount||orig.length!==x.originalCount)throw Error('incomplete')
 const pages=[...pageSet].map(p=>'<a href="#p'+p+'">'+p+'</a>').join('')
 const n=all.filter(r=>r.list?.simple).length
 const links=[...(x.lesson?[['lesson','先生の解説']]:[]),['body',bullets?'全文訳・箇条書き':'全文訳'],...(art.length?[['art','全体像・AI図解']]:[]),...(orig.length?[['originals','原図・原表']]:[]),...(refs.length?[['refs','参考文献']]:[])]
 return shell(x.title,'<h1>'+esc(x.title)+'</h1><div class="meta">'+esc(x.name)+'　 · 　'+x.count+' ページ　 · 　翻訳 '+all.filter(r=>!r.skipped).length+' / '+all.length+' 区分　 · 　AI図解 '+art.length+' 枚　 · 　原図・原表等 '+orig.length+' 点</div>'+
 '<nav>'+links.map(([id,label])=>'<a href="#'+id+'">'+label+'</a>').join('')+'</nav>'+
 (x.warnings?.length?'<div class="warn">'+x.warnings.map(esc).join('<br>')+'</div>':'')+
 (x.missing?.length?'<p class="warn">文字を抽出できなかったページ　'+x.missing.map(esc).join('、')+'。原文ページを画像で収録しました。画像内の文字は未翻訳です。</p>':'')+
 (x.lesson?'<h2 id="lesson">先生の解説</h2><div class="guide"><p>'+esc(x.lesson.text)+'</p><small>AIによる要点整理　 · 　'+esc(x.lesson.model)+'　 · 　参照候補 '+x.lesson.pages.filter(page).map(p=>'p. '+p).join(' / ')+'</small></div>':'')+
 (art.length?'<h2 id="art">全体像とAI図解</h2><small>本文や図注から生成した補足図です。数値や位置関係は原図と照合してください。</small>'+art.join(''):'')+
 (orig.length?'<h2 id="originals">原図・原表と原文ページ</h2>'+orig.join(''):'')+
 '<h2 id="body">本文</h2><p class="meta">ページ番号はPDFの通し番号です。'+(bullets?'箇条書きも訳文の全ての文を保持しています。':'')+''+(n?n+' 区分は本文順の箇条書きです。':'')+'</p>'+
 (flags.length?'<details class="warn"><summary>数値・用語などの確認候補 '+flags.length+' 件</summary><ul>'+flags.join('')+'</ul></details>':'')+
 '<div class="pages">'+pages+'</div>'+(bullets?['j','b','d','e']:['j','d','e']).map(k=>'<input aria-label="'+({j:'全文訳',b:'箇条書き',d:'対訳',e:'原文'})[k]+'" type="radio" name="view" id="'+k+'"'+(k==='j'?' checked':'')+'>').join('')+
 '<div class="switch"><label for="j">全文訳</label>'+(bullets?'<label for="b">箇条書き</label>':'')+'<label for="d">対訳</label><label for="e">原文</label><a href="#top">先頭 ↑</a></div><article>'+body+'</article>'+
 (refs.length?'<h2 id="refs">参考文献</h2><div lang="'+srcLang+'">'+refs.join('')+'</div>':'')+
 '<footer>Folio　·　'+esc(x.models)+'<br>抽出した本文と図注を翻訳し、参考文献は原文で収録しています。表や図中の文字、原本のPDF、別ファイルの補足資料は翻訳対象に含みません。段組みや数式の認識、機械翻訳、AIの解説は原著で確認してください。再利用時は原著のライセンスをご確認ください。<br><a href="#top">先頭へ ↑</a></footer>')
}
function index(files){
 return shell('Folio　論文一覧','<h1>論文一覧</h1><div class="meta">保存済み '+files.length+' 本　·　各論文は1つのHTMLファイルで読めます。</div><ol>'+files.map(f=>'<li><a href="./'+encodeURIComponent(f)+'">'+esc(f.slice(0,-5))+'</a></li>').join('')+'</ol>')
}
module.exports={render,index}

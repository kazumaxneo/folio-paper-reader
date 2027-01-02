function sectionHTML(sec,k){
const groupName=custom?sec.name:sectionEn[k]||sec.name
return `<section id="sec${k}" class="${k===0?'abstract':sec.name==='参考文献'?'bibliog':''}" data-k="${k}"><h2>${custom?"":"<span>"+fmt(k)+"</span>"} ${esc(groupName)}</h2>`+sec.subs.map((sub,b)=>{
let head=k>0&&sec.subs.length>1
let heading=mode===2&&sub.he?sub.he:sub.h
if(mode===2&&k===1)heading=''
let a=head&&heading?`<h3 class="subhead" id="sub${sub.start}"><span>${k}.${b+1}</span> ${esc(heading)}</h3>`:''
if(!custom&&mode===1&&k>1&&sub.he&&head)a+='<div lang="en" class="subEn">'+esc(sub.he)+'</div>'
let isList=!outline.enabled()&&pref.list&&mode!==2&&k>0&&k<5&&!custom
return a+'<div class="'+(isList?'detailList':'prose')+'">'+sub.items.map((i,j)=>{
let r=rows[i]
let item=`<div id="u${i}" data-i="${i}" data-page="${r.p}" ${isList?'data-mark="'+String.fromCharCode(97+j%26)+'."':''} class="unit ${custom?plates29.classFor(i):''} ${biblio.only(r)?'refOnly':''} ${mode===1?'paired':''} ${r.h==='キーワード'?'keys':''}">${unitBody(r,i)}</div>`
if(custom)item=plates29.tag(i)+tables.html(i,true)+item+tables.html(i,false)
if(custom&&customFigs.has(i))item+=customFigs.get(i).map(f=>captionGuide(f)).join('')
return item
}).join('')+'</div>'
}).join('')+'</section>'
}
function drawToc(){
$('chapters').innerHTML=sections.map((sec,k)=>{
const subs=!custom&&k>0&&sec.subs.length>1
return `<div class="branch"><button class="nav" data-nav="${k}" onclick="go(${k})">${custom?"":"<span>"+fmt(k)+"</span>"}${esc(sec.name)}</button>${subs?'<button class="toggle" title="節を表示" aria-expanded="'+expanded.has(k)+'" onclick="toggleBranch('+k+')">@chevron-down@</button>':''}</div>`+(subs&&expanded.has(k)?sec.subs.map((b,n)=>`<button data-ch="${b.start}" class="sub" onclick="moveTo($('sub${b.start}')||$('u${b.start}'))">${k}.${n+1}　${esc(b.h)}</button>`).join(''):'')
}).join('');compact.pages();navMark()
}
function toggleBranch(k){if(expanded.has(k))expanded.delete(k);else expanded.add(k);drawToc()}
function fold(){expanded=expanded.size?new Set():new Set(sections.map((s,i)=>i));drawToc()}
// Scroll on the existing layout first. Reflowing a long bilingual paper during
// the animation would move the viewport before the first frame.
let topFrame=0
function cancelTop(reason){
  if(!topFrame)return
  cancelAnimationFrame(topFrame)
  topFrame=0
  document.documentElement.classList.remove('returning')
  if(reason!=='complete')originals.mount()
}
function topMode(i){
  cancelTop()
  const y=scrollY,book=custom
  function finish(){
    cancelTop('complete')
    if(custom!==book||modal.open)return
    window.scrollTo({top:0,left:0,behavior:'instant'})
    progress()
    if(i===4||i===5||i===6)sheets.show(i)
    else {sheets.close();imp.viewMode(i)}
    progress()
  }
  if(y<3||matchMedia('(prefers-reduced-motion: reduce)').matches)return finish()
  const duration=Math.min(460,190+85*Math.log2(1+y/Math.max(innerHeight,1)))
  let start
  function step(t){
    if(custom!==book||modal.open)return cancelTop()
    start??=t
    const u=Math.min(1,(t-start)/duration)
    if(u>=1)return finish()
    const ease=u*u*(3-2*u)
    window.scrollTo({top:y*(1-ease),behavior:'instant'})
    topFrame=requestAnimationFrame(step)
  }
  document.documentElement.classList.add('returning')
  originals.suspend()
  topFrame=requestAnimationFrame(step)
}
for(const ev of ['wheel','touchstart','pointerdown','keydown','pagehide'])addEventListener(ev,cancelTop,{passive:true,capture:true})
function openRelatedPapers(){
 if(!custom)return
 const start=rows.slice(0,12).filter(r=>r.p===1).map(r=>readable.source(r)).join(' ').slice(0,3000)
 const doi=start.match(/\b10\.\d{4,9}\/[-a-z\d._;()/:]+/i)?.[0]?.replace(/[.,;:]+$/,'')
 const query=(doi||custom.titleEn||typeset.documentTitle()||custom.title||'').slice(0,500)
 if(window.parent!==window)window.parent.postMessage({type:'folio-related',id:custom.id,query},location.origin)
 else window.open('/paper#related?'+new URLSearchParams({query}),'_blank','noopener')
}
function modeButtons(){
 const selected=sheets.current()||(mode===0&&outline.enabled()?3:mode)
 const items=offline?[0,1,2,4]:[0,3,1,2,4,6,5]
 const labels=['@book-open@ 全文訳','@columns-2@ 対訳','@file-text@ 原文','@list@ 箇条書き','@file@ PDF','@gallery-horizontal-end@ <span class="atlasFull">論文要約の可視化</span><span class="atlasShort">要約図</span><small></small>','@image@ 補足図生成']
 $('modes').innerHTML=items.map(i=>'<button type="button" '+(i===5?'id="atlasOpen" aria-label="論文要約の可視化" ':i===6?'id="supplementOpen" ':i===4?'id="pdfOpen" title="原文PDFを全ページ表示" ':'')+'onclick="topMode('+i+')" aria-pressed="'+(selected===i)+'">'+labels[i]+'</button>').join('')
 if(!offline&&custom)$('modes').insertAdjacentHTML('beforeend','<button type="button" id="relatedOpen" onclick="openRelatedPapers()" aria-label="関連論文" title="この論文から関連論文を探索">@network@ <span>関連<span>論文</span></span></button>')
 atlas.updateBadge()
}
function render(){
modeButtons()
page.classList.toggle('bilingual',mode===1);page.classList.toggle('importedPaper',!!custom)
page.innerHTML=headerBlock()+sections.map(sectionHTML).join('')+'<div class="bookend"><button class="smallAction" onclick="folioCredits()">クレジット</button></div>'
$('figbutton').hidden=!!custom&&!customFigs.size&&!tables.list().length
$('nf').textContent=custom?[...customFigs.values()].flat().length+tables.list().length:11
;($('job')||page.querySelector('.intro')).insertAdjacentHTML('afterend',introGuide())
activateGuides();originals.mount()
;($('job')||page.querySelector('.intro')).insertAdjacentHTML('afterend',outline.bar())
outline.refresh()
imp.sectionButtons()
drawToc();inlineNotes();lastCursor=0
nodes=[...page.querySelectorAll('section,.subhead,.unit:not(:empty),figure,.paperPlate')].map(el=>{
const k=+el.closest('section').dataset.k
const i=el.matches('section')?sections[k].start:el.matches('.subhead')?+el.id.slice(3):el.matches('figure')?+Object.keys(after).find(x=>after[x]===+el.dataset.fig):+el.dataset.i
return {el,k,i,p:+el.dataset.page||rows[i].p}
})
progress()
}
function navMark(){
document.querySelectorAll('[data-nav]').forEach(n=>n.classList.toggle('active',+n.dataset.nav===current))
let item=sections[current]?.subs.filter(r=>r.start<=active).at(-1)
document.querySelectorAll('[data-ch]').forEach(n=>n.classList.toggle('here',+n.dataset.ch===item?.start))
$('prev').disabled=current===0;$('next').disabled=current>=sections.length-1
let on=marks.includes(active);$('save').classList.toggle('on',on);$('save').title=on?'しおりを外す':'ここにしおりを挟む'
}
function progress(){
if(sheets.current())return sheets.progress()
if(!nodes.length)return
let n=Math.min(lastCursor,nodes.length-1)
while(n>0&&nodes[n].el.getBoundingClientRect().top>125)n--
while(n<nodes.length-1&&nodes[n+1].el.getBoundingClientRect().top<=125)n++
lastCursor=n;active=nodes[n].i;current=nodes[n].k
const fraction=Math.max(0,Math.min(1,scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight)))
const pct=Math.round(fraction*100)
$('readingEdge').style.setProperty('--read',fraction)
$('pct').textContent=pct+'%';$('progress').style.width=pct+'%';$('pageAt').textContent=nodes[n].p+' / '+(custom?.count||22)+' ページ';navMark()
}
function moveTo(node,high=true){cancelTop();sheets.close();if(modal.open)modal.close();document.body.classList.remove('open');if(!node){scrollTo(0,0)}else{scrollTo(0,Math.max(0,node.getBoundingClientRect().top+scrollY-88));if(high){node.classList.remove('jumped');void node.offsetWidth;node.classList.add('jumped')}}progress()}
function jump(i){const u=$('u'+i);moveTo(u?.childNodes.length?u:u?.closest('section'))}
function go(k){if(k<0||k>=sections.length)return;if(sheets.current()===4)return sheets.jump(rows[sections[k].start].p);if(k&&!custom){expanded.clear();expanded.add(k);drawToc()}moveTo(k?$('sec'+k):null,false)}
function setMode(i){sheets.close();let was=active,top=scrollY<140,anchor=nodes[lastCursor]?.el.id;mode=i;render();lumen.turn();moveTo(top?null:$(anchor)||$('u'+was),false)}
function mark(){marks=marks.includes(active)?marks.filter(i=>i!==active):[...marks,active];store('marks.'+idKey(),marks);navMark()}
function saved(){popup('ブックマーク',marks.map(i=>hit(i)).join('')||'<p>右上のしおりで、読んでいる段落を保存できます。</p>')}
function hit(i){let r=rows[i];return r?`<button class="nav hit" onclick="jump(${i})"><small>${esc(r.s)}　${esc(r.h)}　p. ${r.p}</small>${esc((biblio.only(r)?r.e:r.j||r.e).slice(0,100))}</button>`:''}
function search(){popup('論文内を検索','<input type="search" id="query" placeholder="日本語・英語・図表を検索" oninput="results(this.value)"><div id="hits"></div>');$('query').focus();results('')}
function results(q){q=q.trim().toLowerCase();$('hits').innerHTML=(!q?sections.map((s,k)=>'<button class="nav" onclick="go('+k+')">'+esc(s.name)+'</button>').join(''):rows.map((r,i)=>((biblio.only(r)?'':r.j)+' '+r.e+' '+r.h).toLowerCase().includes(q)?hit(i):'').join('')+(custom?'':figs.map((f,i)=>(f.j+f.e+labels[i]+(f.table||[]).flat().join(" ")).toLowerCase().includes(q)?'<button class="nav" onclick="figure('+i+')">'+labels[i]+'</button>':'').join('')))||'該当する箇所はありません。'}
function references(str){
let ns=str.split(/[,，]/).flatMap(s=>{let [a,b]=s.split(/[–−-]/).map(Number);return b&&b<106&&b>a?Array.from({length:b-a+1},(_,i)=>a+i):[a]})
popup('参考文献',ns.filter(n=>n>0&&n<=105).map(n=>'<div class="unit">'+biblio.render(paper[n+220])+'<button class="smallAction" onclick="jump('+(n+220)+')">文献一覧で見る @arrow-right@</button></div>').join(''))
}
function folioCredits(){popup('Folio　·　クレジット','<div class="tiny">翻訳・再組版版　｜　Noto Sans JP / Noto Serif JP / Inter / Source Serif 4 / Lucide / PDF.js</div><pre style="white-space:pre-wrap;overflow-wrap:anywhere"></pre>');content.lastChild.textContent=lic}
async function usePaper(doc,background=null){
narration.close();appraisal.cancel()
sheets.close();if(pending)pending.abort()
resetDesk();closeDesk();if(!background)modal.close();else{nodes=[];page.replaceChildren()}custom=doc;rows=custom?.rows||paper;pdfDoc=null;expanded.clear();mode=custom&&!custom.demo?2:0;current=0;active=0
marks=get('marks.'+idKey(),[]);notes=get('notes.'+idKey(),[])
originals.reset();await typeset.inspect(background);background?.throwIfAborted();readable.inspect(custom);typeset.scan();biblio.scan();typeset.index();imp.checkSaved();await outline.load();prepare();mapFigures();if(background)return;apply();render();scrollTo(0,0);progress();loadPaintings()
}
addEventListener('scroll',()=>{if(!scrollTick)scrollTick=requestAnimationFrame(()=>{progress();scrollTick=0})},{passive:true})
addEventListener('resize',progress)
addEventListener('keydown',e=>{if(!document.body.classList.contains('welcome')&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();search()}})

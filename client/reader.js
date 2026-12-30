function sectionHTML(sec,k){
let groupName=mode===2?rows[sec.start].se||sec.name:sec.name
return `<section id="sec${k}" class="${k===0?'abstract':sec.name==='参考文献'?'bibliog':''}" data-k="${k}"><h2>${esc(groupName)}</h2>`+sec.subs.map((sub,b)=>{
let head=k>0&&sec.subs.length>1
let heading=mode===2&&sub.he?sub.he:sub.h

let a=head&&heading?`<h3 class="subhead" id="sub${sub.start}"><span>${k}.${b+1}</span> ${esc(heading)}</h3>`:''

let isList=pref.list&&mode!==2&&sub.items.length>1
return a+'<div class="'+(isList?'detailList':'prose')+'">'+sub.items.map((i,j)=>{
let r=rows[i]
let item=`<div id="u${i}" data-i="${i}" data-page="${r.p}" ${isList?'data-mark="'+String.fromCharCode(97+j%26)+'."':''} class="unit ${mode===1?'paired':''} ${r.h==='キーワード'?'keys':''}">${unitBody(r,i)}</div>`
return item
}).join('')+'</div>'
}).join('')+'</section>'
}
function drawToc(){
 $('chapters').innerHTML=sections.map((sec,k)=>'<button class="nav" data-nav="'+k+'" onclick="go('+k+')">'+esc(sec.name)+'</button>').join('')
 navMark()
}
function render(){
$('modes').innerHTML=modes.map((n,i)=>`<button onclick="setMode(${i})" aria-pressed="${mode===i}">${icons[i]}${n}</button>`).join('')+(custom.demo?'':'<button onclick="sourcePage(nodes[lastCursor]?.p||rows[active]?.p||1)" title="PDFの原本">@file@ PDF</button>')
page.classList.toggle('bilingual',mode===1)
page.innerHTML=headerBlock()+sections.map(sectionHTML).join('')+'<div class="bookend">'+(custom.demo?esc(mode===2?custom.noteEn:custom.note):'ローカル文書')+' <button class="smallAction" onclick="credits()">クレジット</button></div>'
drawToc();inlineNotes();lastCursor=0
nodes=[...page.querySelectorAll('section,.subhead,.unit')].map(el=>{
const k=+el.closest('section').dataset.k
const i=el.matches('section')?sections[k].start:el.matches('.subhead')?+el.id.slice(3):+el.dataset.i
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
if(!nodes.length)return
let n=Math.min(lastCursor,nodes.length-1)
while(n>0&&nodes[n].el.getBoundingClientRect().top>125)n--
while(n<nodes.length-1&&nodes[n+1].el.getBoundingClientRect().top<=125)n++
lastCursor=n;active=nodes[n].i;current=nodes[n].k
const pct=Math.max(0,Math.min(100,Math.round(scrollY*100/Math.max(1,document.documentElement.scrollHeight-innerHeight))))
$('pct').textContent=pct+'%';$('progress').style.width=pct+'%';$('pageAt').textContent=nodes[n].p+' / '+(custom.count)+' ページ';navMark()
}
function moveTo(node,high=true){if(modal.open)modal.close();document.body.classList.remove('open');if(!node){scrollTo(0,0)}else{scrollTo(0,Math.max(0,node.getBoundingClientRect().top+scrollY-88));if(high){node.classList.remove('jumped');void node.offsetWidth;node.classList.add('jumped')}}progress()}
function jump(i){moveTo($('u'+i))}
function go(k){if(k<0||k>=sections.length)return;moveTo(k?$('sec'+k):null,false)}
function setMode(i){let was=active,top=scrollY<140,anchor=nodes[lastCursor].el.id;mode=i;render();moveTo(top?null:$(anchor)||$('u'+was),false)}
function mark(){marks=marks.includes(active)?marks.filter(i=>i!==active):[...marks,active];store('marks.'+idKey(),marks);navMark()}
function saved(){popup('ブックマーク',marks.map(i=>hit(i)).join('')||'<p>右上のしおりで、読んでいる段落を保存できます。</p>')}
function hit(i){let r=rows[i];return r?`<button class="nav hit" onclick="jump(${i})"><small>${esc(r.s)}　${esc(r.h)}　p. ${r.p}</small>${esc((r.j||r.e).slice(0,100))}</button>`:''}
function search(){popup('論文内を検索','<input type="search" id="query" placeholder="日本語・英語・図表を検索" oninput="results(this.value)"><div id="hits"></div>');$('query').focus();results('')}
function results(q){q=q.trim().toLowerCase();$('hits').innerHTML=(!q?sections.map((s,k)=>'<button class="nav" onclick="go('+k+')">'+esc(s.name)+'</button>').join(''):rows.map((r,i)=>(r.j+' '+r.e+' '+r.s).toLowerCase().includes(q)?hit(i):'').join(''))||'該当する箇所はありません。'}
function credits(){popup('Folio　·　クレジット','<div class="tiny">翻訳・再組版版　｜　Noto Sans JP / Noto Serif JP / Inter / Source Serif 4 / Lucide / PDF.js</div><pre style="white-space:pre-wrap;overflow-wrap:anywhere"></pre>');content.lastChild.textContent=lic}
async function usePaper(doc){
if(pending)pending.abort()
document.body.dataset.document=doc.demo?'demo':'pdf'
resetDesk();closeDesk();modal.close();custom=doc;rows=custom.rows;pdfDoc=null;expanded.clear();mode=0;current=0;active=0
marks=get('marks.'+idKey(),[]);notes=get('notes.'+idKey(),[])
prepare();apply();render();scrollTo(0,0);progress()
}
addEventListener('scroll',()=>{if(!scrollTick)scrollTick=requestAnimationFrame(()=>{progress();scrollTick=0})},{passive:true})
addEventListener('resize',progress)
addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();search()}})

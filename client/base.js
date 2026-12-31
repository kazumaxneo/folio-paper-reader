const $=id=>document.getElementById(id),modal=$('modal'),content=$('content'),page=$('page')
const doi='',labels=[]
let custom=null,rows=paper,mode=0,current=0,sections=[],pdfDoc=null,active=0,marks=[],expanded=new Set(),lastCursor=0,scrollTick=0,nodes=[]
const def={d:0,auto:true,font:0,size:15,lh:1.72,width:990,list:true,layoutVersion:2},pref={...def}
const store=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}},get=(k,d)=>{try{return JSON.parse(localStorage.getItem(k)??'null')??d}catch{return d}}
const earlierStyle=get('folio.full',{})||{}
Object.assign(pref,earlierStyle)
if(!earlierStyle.layoutVersion&&pref.width===850)pref.width=def.width
const idKey=()=>custom?'user.'+custom.id:'home'
const dark=matchMedia('(prefers-color-scheme:dark)')
function apply(){
document.body.dataset.d=pref.auto&&dark.matches?2:pref.d
const night=[2,5,9,10,11].includes(+document.body.dataset.d)
$('setupTheme').setAttribute('aria-pressed',night)
$('setupTheme').title=night?'ライトモードに切り替える':'ダークモードに切り替える'
document.body.dataset.font=pref.font
document.querySelectorAll('[data-quick-design]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.quickDesign===document.body.dataset.d))
for(const [prop,value] of Object.entries({'--size':pref.size+'px','--lh':pref.lh,'--measure':pref.width+'px'}))document.body.style.setProperty(prop,value)
store('folio.full',pref)
}
dark.onchange=apply
const sectionEn=['Abstract','Introduction','Results','Discussion','Materials and methods','Data availability','References','Additional information']
const modes=['全文訳','対訳','原文'],icons=['@book-open@','@columns-2@','@file-text@']
const after={40:0,51:1,57:8,65:9,76:2,84:3,94:10,101:4,106:5,119:6,172:7}
function cite(p,end){return '<button class="cite" title="PDFを表示" onclick="sourcePage('+p+')">p. '+p+'</button>'+(end>p?cite(end):'')}
function popup(h,html,wide=false){$('heading').textContent=h;content.innerHTML=html;modal.classList.toggle('wide',wide);if(!modal.open)modal.showModal();modal.scrollTop=0;toolsBox.hidden=true}
modal.onclick=e=>{if(!document.body.classList.contains('welcome')&&e.target===modal){let b=modal.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)modal.close()}}
modal.onclose=()=>{if(!modal.open)content.replaceChildren()}
const fmt=n=>String(n).padStart(2,'0')
function format(s){return scholar.inline(s)}
function dual(r,cls='tx'){
const ready=custom?imp.translated(r):r.j
let j=ready?format(r.j):esc(r.e)
return (mode?'<div class="'+cls+'" lang="'+(custom?imp.sourceLang():'en')+'">'+format(r.e)+(mode===2?cite(r.p,r.end):'')+'</div>':'')+(mode!==2?'<div class="'+cls+'" lang="'+(custom?(ready?r.to||'ja':imp.sourceLang()):'ja')+'">'+(mode===1&&!ready?'未翻訳':j)+cite(r.p,r.end)+'</div>':'')
}
function headerBlock(){
if(custom?.demo)return sampleHeader()
return '<div class="intro customIntro"><div class="kicker">@file-text@ ローカルPDF　'+custom.count+'ページ</div><h1>'+typeset.titleHTML()+'</h1>'+prose30.metadata()+'</div><div id="job">'+jobHTML()+'</div>'
}
function unitBody(r,i){
if(biblio.only(r))return biblio.render(r)
const notice=custom?readable.card(r,i):''
const illustration=artURLs.has('para'+i)||artURLs.has('para'+i+'--easy')?supplementSlot('para'+i):''
if(custom&&r.e&&!readable.text(r))return notice+illustration
const ob=outline.view(r,i)
let html=(custom?imp.promptFor(i):'')+(ob||(custom?typeset.body(r,i):dual(r)))+illustration
if(custom||outline.enabled())html+='<button type="button" class="paraMore" title="段落の操作・原文・翻訳履歴" aria-label="段落の操作" aria-haspopup="dialog" onclick="paragraphMenu('+i+',this)">…</button>'
return biblio.compose(r,html+notice)
}
function paragraphMenu(i,button){
 const r=rows[i],a=outline.enabled()?outline.visibleItems(i,mode===2):null
 const pop=document.createElement('div')
 pop.className='paraMenu'
 pop.setAttribute('popover','auto')
 pop.setAttribute('role','dialog')
 pop.setAttribute('aria-label','段落の操作')
 const action=(label,code)=>'<button onclick="this.closest(\'.paraMenu\').hidePopover();'+code+'">'+label+'</button>'
 pop.innerHTML='<b>段落の操作　·　p. '+r.p+'</b>'+
 action('原文PDFを開く','sourcePage('+r.p+')')+
   '<details><summary>原文を読む</summary><p>'+scholar.inline(readable.text(r))+'</p></details>'+
 (a?.simple?action('この段落をAIで階層化し直す','outline.retry('+i+')'):'')+
 (a?'<details><summary>整形前の本文</summary><p>'+esc(mode===2?readable.text(r):r.j||r.e)+'</p><small>'+(a.brief?'短めの箇条書き':a.simple?'本文順':'AI見出し')+' · '+a.lines.length+'文 · '+esc(a.model)+'</small></details>':'')+
 (custom&&r.e?(r.j?action('訳文を編集','imp.edit('+i+')'):'')+action(r.j?'再翻訳':'この段落を翻訳','translateRow('+i+')'):'')+
 (custom?imp.historyHTML(r,i)+'<small>'+esc((r.edited?'編集済み　':'')+(r.flag||''))+'</small>':'')
 pop.querySelector('.translationBy button')?.addEventListener('click',()=>pop.hidePopover(),true)
 document.body.append(pop)
 pop.addEventListener('toggle',e=>{if(e.newState==='closed')pop.remove()})
 pop.showPopover()
 const rect=button.getBoundingClientRect()
 pop.style.left=Math.max(6,Math.min(innerWidth-pop.offsetWidth-8,rect.right-pop.offsetWidth))+'px'
 pop.style.top=Math.max(8,Math.min(innerHeight-pop.offsetHeight-10,rect.bottom+4))+'px'
}
function updateUnit(i){let node=$('u'+i);if(node){
 const h=node.getBoundingClientRect(),before=scrollY
 node.innerHTML=unitBody(rows[i],i)
 figureReader.updated(i)
 if(h.bottom<=0)scrollBy(0,node.getBoundingClientRect().height-h.height-(scrollY-before))
}}
function prepare(){
sections=[]
rows.forEach((r,i)=>{
if(!custom&&i<3)return
let sec=sections.at(-1)
if(sec?.name!==r.s){sec={name:r.s,start:i,subs:[]};sections.push(sec)}
let sub=sec.subs.at(-1)
if(sub?.h!==r.h){sub={h:r.h,he:r.he,items:[],start:i};sec.subs.push(sub)}
sub.items.push(i)
})
}

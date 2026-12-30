const $=id=>document.getElementById(id),modal=$('modal'),content=$('content'),page=$('page')
let custom=null,rows=[],mode=0,current=0,sections=[],pdfDoc=null,active=0,marks=[],expanded=new Set(),lastCursor=0,scrollTick=0,nodes=[]
const def={d:0,auto:true,font:0,size:15,lh:1.72,width:990,list:true,layoutVersion:2},pref={...def}
const store=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}},get=(k,d)=>{try{return JSON.parse(localStorage.getItem(k)??'null')??d}catch{return d}}
const earlierStyle=get('folio.full',{})||{}
Object.assign(pref,earlierStyle)
if(!earlierStyle.layoutVersion&&pref.width===850)pref.width=def.width
const idKey=()=>'user.'+custom.id
const dark=matchMedia('(prefers-color-scheme:dark)')
function apply(){
document.body.dataset.d=pref.auto&&dark.matches?2:pref.d
document.body.dataset.font=pref.font
document.querySelectorAll('[data-quick-design]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.quickDesign===document.body.dataset.d))
for(const [prop,value] of Object.entries({'--size':pref.size+'px','--lh':pref.lh,'--measure':pref.width+'px'}))document.body.style.setProperty(prop,value)
store('folio.full',pref)
}
dark.onchange=apply
const modes=['全文訳','対訳','原文'],icons=['@book-open@','@columns-2@','@file-text@']
function cite(p,end){if(custom.demo)return '';return '<button class="cite" title="PDFを表示" onclick="sourcePage('+p+')">p. '+p+'</button>'+(end>p?cite(end):'')}
function popup(h,html,wide=false){$('heading').textContent=h;content.innerHTML=html;modal.classList.toggle('wide',wide);if(!modal.open)modal.showModal();modal.scrollTop=0;toolsBox.hidden=true}
modal.onclick=e=>{if(e.target===modal){let b=modal.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)modal.close()}}
modal.onclose=()=>{if(!modal.open)content.replaceChildren()}
const fmt=n=>String(n).padStart(2,'0')
const format=escText=>esc(escText)
function dual(r,cls='tx'){
let j=r.j?format(r.j):'<span data-status>未翻訳</span> '+esc(r.e)
return (mode?'<div class="'+cls+'" lang="en">'+format(r.e)+(mode===2?cite(r.p,r.end):'')+'</div>':'')+(mode!==2?'<div class="'+cls+'" lang="ja">'+(mode===1&&!r.j?'未翻訳':j)+cite(r.p,r.end)+'</div>':'')
}
function headerBlock(){
if(custom.demo)return sampleHeader()
return '<div class="intro customIntro"><div class="kicker">@file-text@ ローカルPDF　'+custom.count+'ページ</div><h1>'+esc(custom.title)+'</h1><div class="tiny">自動抽出したテキストの試訳です。図表や段組み、数値はPDFで確認してください。</div></div><div id="job">'+jobHTML()+'</div>'
}
function unitBody(r,i){
let html=dual(r)
if(!custom.demo)html+='<div class="row toolsRow">'+imp.historyHTML(r,i)+'<span data-status>'+(r.edited?'編集済み　':'')+esc(r.flag||'')+'</span>'+(r.e?'<div>'+(r.j?'<button class="smallAction" onclick="imp.edit('+i+')">訳文を編集</button>':'')+'<button class="smallAction" onclick="translateRow('+i+')">'+(r.j?'再翻訳':'この段落を翻訳')+'</button></div>':'')+'</div>'
return html
}
function updateUnit(i){let node=$('u'+i);if(node)node.innerHTML=unitBody(rows[i],i)}
function prepare(){
sections=[]
rows.forEach((r,i)=>{

let sec=sections.at(-1)
if(sec?.name!==r.s){sec={name:r.s,start:i,subs:[]};sections.push(sec)}
let sub=sec.subs.at(-1)
if(sub?.h!==r.h){sub={h:r.h,he:r.he,items:[],start:i};sec.subs.push(sub)}
sub.items.push(i)
})
}

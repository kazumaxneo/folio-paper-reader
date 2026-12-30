// A fictional illustration, with the same 24 positions for all three views.
let skyLevel=0
function nightSky(n){
 const points=[[62,155],[128,118],[188,88],[264,66],[338,56],[406,54],[476,60],[548,79],[619,107],[687,145],[754,191],[838,202],[40,69],[224,183],[693,45],[325,143],[777,81],[667,193],[854,137],[852,43],[426,167],[498,123],[166,207],[544,210]]
 const strength=[.86,1,.76,.55,.22,.18,.58,.82,1,.98,.59,.34,.22,.88,.35,.73,.44,.39,.86,.27,.64,.49,.12,.63]
 const dots=points.map(([x,y],i)=>{
   const v=strength[i],a=Math.max(.04,Math.min(1,v*1.7-n*.45))
   return '<g opacity="'+a+'"><circle cx="'+x+'" cy="'+y+'" r="'+(v*1.95+.75)+'" fill="#fff"/>'+
     (v<.70?'':'<circle cx="'+x+'" cy="'+y+'" r="15" fill="url(#shine)"/><path d="M'+x+' '+(y-7)+'v14M'+(x-7)+' '+y+'h14" stroke="#fff" stroke-width=".8"/>')+'</g>'
 }).join('')
 return '<svg class="stars" role="img" aria-label="星の並びを比較する模式図" viewBox="0 0 900 240" style="background:'+['#10243c','#365679','#7494b1'][n]+'"><defs><radialGradient id="shine"><stop stop-color="#ebf9fa" stop-opacity=".65"/><stop offset="1" stop-color="#bfd9fc" stop-opacity="0"/></radialGradient></defs>'+dots+'</svg>'
}
function changeSky(n){
 skyLevel=n
 $('skyFigure').innerHTML=nightSky(n)
 $('skyMedian').textContent=[23,18,11][n]+' 個'
 document.querySelectorAll('[data-sky]').forEach((btn,i)=>btn.setAttribute('aria-pressed',n===i))
}
function sampleHeader(){
 const title=mode===2?custom.titleEn:custom.title
 return '<div class="intro"><div class="row sampleLead"><div class="kicker">@telescope@ サンプル　·　架空の観察記録</div><button onclick="lib()" class="smallAction">@file-plus@ PDFを開く</button></div>'+
 '<h1>'+esc(title)+'</h1>'+(mode===1?'<div class="englishTitle">'+esc(custom.titleEn)+'</div>':'')+
 '<div id="skyFigure">'+nightSky(skyLevel)+'</div><div class="skyTools"><div class="modes">'+
 ['暗い空','中間','明るい空'].map((s,i)=>'<button data-sky="'+i+'" onclick="changeSky('+i+')" aria-pressed="'+(skyLevel===i)+'">'+s+'</button>').join('')+
 '</div><div>見えた星の数の中央値　<b id="skyMedian">'+[23,18,11][skyLevel]+' 個</b></div></div></div>'
}

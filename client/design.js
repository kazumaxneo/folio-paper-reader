const looks=[
 {name:'ルーメン・昼',bg:'#fdfcf8',ink:'#172f32',accent:'#066b61',font:0,size:15,lh:1.72,width:990},
 {name:'クリア',bg:'#f6f9fd',ink:'#1b3347',accent:'#33699c',font:0,size:14.5,lh:1.64,width:1070},
 {name:'ルーメン・夜',bg:'#10171f',ink:'#e6edf2',accent:'#78e1d0',font:0,size:15,lh:1.8,width:990},
 {name:'学術誌',bg:'#fff',ink:'#232227',accent:'#943b39',font:1,size:15.5,lh:1.85,width:955},
 {name:'ノート',bg:'#edf4ef',ink:'#173d32',accent:'#2f745e',font:0,size:14,lh:1.65,width:1140},
 {name:'墨紺',bg:'#1b1f2e',ink:'#e6e6ef',accent:'#d9b991',font:1,size:16,lh:1.85,width:995},
 {name:'桜',bg:'#fff7f6',ink:'#412934',accent:'#9c385a',font:0,size:15,lh:1.78,width:990},
 {name:'藤',bg:'#f7f5ff',ink:'#302949',accent:'#6542a5',font:0,size:15,lh:1.75,width:1000},
 {name:'砂丘',bg:'#f8efdb',ink:'#3f3024',accent:'#8a4a23',font:1,size:15.5,lh:1.8,width:990},
 {name:'深海',bg:'#101f30',ink:'#e1edf7',accent:'#78d5eb',font:0,size:15,lh:1.8,width:990},
 {name:'葡萄',bg:'#261c2e',ink:'#f0e8f5',accent:'#e4b4f7',font:0,size:15,lh:1.8,width:990},
 {name:'黒鉛',bg:'#191a1c',ink:'#ececeb',accent:'#bdd3a4',font:0,size:15,lh:1.8,width:990},
 {name:'純白',bg:'#ffffff',ink:'#1d2732',accent:'#265e91',font:0,size:15,lh:1.78,width:1000},
 {name:'白麦',bg:'#fff9e9',ink:'#342e23',accent:'#86560f',font:0,size:15,lh:1.78,width:1000}
]
function initDesign(){
 const theme=$('setupTheme')
 theme.onclick=()=>{
   const night=theme.getAttribute('aria-pressed')==='true'
   store(night?'folio.nightScheme':'folio.dayScheme',+document.body.dataset.d)
   const next=night?get('folio.dayScheme',0):get('folio.nightScheme',2)
   pref.d=looks[next]?next:(night?0:2)
   pref.auto=false
   apply()
 }
 const old=document.querySelector('.foot button[onclick="stylePanel()"]')
 old?.querySelector('.swatch')?.remove()
 if(old){
  const line=document.createElement('div')
  line.className='styleQuick'
  old.replaceWith(line)
  line.append(old)
  line.insertAdjacentHTML('beforeend','<div class="designDots">'+looks.map((item,i)=>'<button type="button" title="'+item.name+'" aria-label="'+item.name+'" data-quick-design="'+i+'" onclick="setLook('+i+')" style="--sample:'+item.bg+';--trim:'+item.accent+'"></button>').join('')+'</div>')
 }
 const btn=document.querySelector('header button[onclick="stylePanel()"]')
 if(btn){btn.id='designOpen';btn.title='デザイン・本文幅・書体';btn.setAttribute('aria-label',btn.title)}
}
function keepLine(action){
 const a=nodes[lastCursor]?.el,top=scrollY<100
 const y=a?.getBoundingClientRect().top
 action()
 const target=a?.isConnected?a:a?.id&&$(a.id)
 if(target&&!top&&Number.isFinite(y))scrollBy(0,target.getBoundingClientRect().top-y)
 progress()
}
function showMeasure(){
 const line=$('lineLength')
 if(!line)return
 const tx=page.querySelector('.unit:not(.keys) .tx[lang=ja]')||page.querySelector('.unit .tx')
 if(!tx)return
 const style=getComputedStyle(tx)
 const w=tx.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)
 const count=Math.max(1,Math.floor(w/(pref.size*1.012)))
 line.textContent='この画面で全角約'+count+'字／行'
}
function setLook(i){
 const {font,size,lh,width}=looks[i]
 keepLine(()=>{Object.assign(pref,{d:i,auto:false,font,size,lh,width});apply()})
 if($('designOptions')){stylePanel();document.querySelector('[data-look="'+i+'"]')?.focus({preventScroll:true})}
}
function changeSetting(k,v,rebuild=false){
 keepLine(()=>{pref[k]=v;apply();if(rebuild)render()})
 showMeasure()
}
function stylePanel(){
 const d=+document.body.dataset.d
 const pack=looks.map((it,i)=>'<button class="look" data-look="'+i+'" onclick="setLook('+i+')" aria-pressed="'+(d===i)+'" style="--sample:'+it.bg+';--text:'+it.ink+';--trim:'+it.accent+';--face:var(--'+(it.font?'ser':'sans')+')"><span class="sample"><span>論文を読む</span><i></i><i></i></span><span class="lookName">'+it.name+' @check@</span></button>').join('')
 const fields=[['size','文字サイズ',12,22,.5,'px'],['lh','行間',1.35,2.4,.01,''],['width','本文幅の上限',520,1550,5,'px']].map(([k,label,min,max,step,unit])=>'<label class="readField"><span>'+label+'</span><input type="range" data-setting="'+k+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+pref[k]+'" oninput="changeSetting(\''+k+'\',+this.value);this.nextElementSibling.textContent=this.value+\''+unit+'\'"><output>'+pref[k]+unit+'</output></label>').join('')
 popup('デザインと表示','<div id="designOptions"><div class="lookGrid">'+pack+'</div><label class="readField">端末に合わせて夜間はナイトに切り替える<input type="checkbox" '+(pref.auto?'checked':'')+' onchange="if(this.checked&&[2,5,9,10,11].includes(pref.d))pref.d=0;changeSetting(\'auto\',this.checked);stylePanel()"></label><label class="readField">本文の書体<select onchange="changeSetting(\'font\',+this.value)"><option value="0">Noto Sans JP</option><option value="1" '+(pref.font?'selected':'')+'>Noto Serif JP</option></select></label>'+fields+(custom?readable.control().replace('id="tidyPdf"','id="tidyPdfPanel"'):'')+'<div id="lineLength"></div><label class="readField">段落に記号を付ける<input type="checkbox" '+(pref.list?'checked':'')+' onchange="changeSetting(\'list\',this.checked,true)"></label><div class="row"><button class="smallAction" id="restoreLook" onclick="keepLine(()=>{Object.assign(pref,def);apply();render()});stylePanel()">初期設定に戻す</button><button class="primary" onclick="modal.close()">完了</button></div></div>')
 showMeasure()
}
addEventListener('resize',showMeasure)

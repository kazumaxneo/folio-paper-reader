const compact=(()=>{
 let saved=get('folio.panels27',{})||{}
 const root=k=>k==='toc'?document.querySelector('#libraryPane .toc'):$('jobs')
 function update(k){
   const off=!!saved[k],el=root(k)
   el.classList.toggle('collapsed',off)
   const btn=el.querySelector('[data-collapse]')
   if(btn){btn.setAttribute('aria-expanded',String(!off));btn.title=off?'展開する':'折りたたむ'}
 }
 function flip(k){
   saved[k]=!saved[k];store('folio.panels27',saved);update(k)
 }
 function init(){
   const label=root('toc').querySelector('.label')
   label.firstChild?.remove()
   label.insertAdjacentHTML('afterbegin','<button data-collapse aria-controls="chapters" onclick="compact.flip(\'toc\')">@chevron-down@ 目次</button>')
   update('toc')
 }
 function pages(){
   $('fold').hidden=!!custom
   const box=$('chapters')
   box.classList.toggle('pdfToc',!!custom)
   if(!custom)return
   const grid=document.createElement('div')
   grid.className='pageGrid'
   grid.append(...box.children)
   box.append(grid)
   box.insertAdjacentHTML('beforeend',typeset.menu())
 }
 return {init,flip,pages,update}
})()

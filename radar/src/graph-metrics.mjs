// Pairwise measurements never depend on the order, page size or OA filter.
const stop = new Set(('the and but with for are was were has have had been which that this their its there '+
  'from into among more these those use using used results found show shows new novel study studies different '+
  'may how can also whether than through such where analysis other both role based between all some our most '+
  'reveals revealed provide provides here across via first case report data method methods abstract background '+
  'discussion conclusions conclusion approach review research insights understanding during their two one from').split(' '))
const japanese= /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u
let segments
function vector(p){
  const terms=new Map()
  function add(text,isTitle){
    let tokens=text?.normalize('NFKC').replace(/[‐‑–—]/g,'-')||''
    if(japanese.test(tokens)){
      segments??=new Intl.Segmenter('ja',{granularity:'word'})
      tokens=Array.from(segments.segment(tokens),t=>t.segment).join(' ')
    }
    for(const word of tokens.match(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu)||[]){
      const key=word.toLowerCase()
      if(stop.has(key)||/^\d+$/.test(key)||key.length<(japanese.test(key)?2:3))continue
      const term=terms.get(key)??{word,inTitle:false,n:0}
      term.inTitle ||= isTitle
      term.n++
      terms.set(key,term)
    }
  }
  add(p.title,true)
  add(p.abstract,false)
  let square=0
  for(const v of terms.values()){
    // Give title words 4x the base weight and cap the effect of repetition.
    v.weight=(v.inTitle?4:1)+Math.log2(Math.min(4,v.n))*.55
    square+=v.weight**2
  }
  return {terms,norm:Math.sqrt(square)}
}

export const profiles={
  balanced:{name:'総合',weights:[40,24,16,20]},
  focus:{name:'問い重視',weights:[60,10,10,20]},
  subject:{name:'対象重視',weights:[10,60,10,20]},
  method:{name:'手法重視',weights:[10,10,60,20]}
}
export function evidenceFor(seed){
  const a=vector(seed)
  const title=vector({title:seed.title}),abstract=vector({abstract:seed.abstract})
  const cosine=(v,w)=>{
    if(!v.norm||!w.norm)return null
    let dot=0
    for(const [k,t] of w.terms)dot+=t.weight*(v.terms.get(k)?.weight||0)
    return Math.min(100,Math.round(100*dot/(v.norm*w.norm)))
  }
  return p=>{
    const b=vector(p),same=[],distinct=[]
    let dot=0
    for(const [key,v] of b.terms){
      const other=a.terms.get(key)
      if(other){
        const weight=v.weight*other.weight
        dot+=weight
        same.push({word:other.word,weight})
      }else if(v.inTitle)distinct.push(v)
    }
    const overlap=a.norm&&b.norm?Math.min(100,Math.round(100*dot/(a.norm*b.norm))):null
    const shared=same.sort((l,r)=>r.weight-l.weight).slice(0,5).map(t=>t.word)
    const topic=distinct.sort((l,r)=>r.weight-l.weight)[0]?.word
    const short=[topic, ...shared].filter(Boolean).slice(0,2).join(' · ')
    return {overlap,shared,short:short||p.title,title:cosine(title,vector({title:p.title})),abstract:cosine(abstract,vector({abstract:p.abstract}))}
  }
}

export function weighted(item,profile='balanced'){
  const {ai,evidence}=item
  const {weights}=profiles[profile]
  const {overlap}=evidence
  if(!ai)return {...item,score:overlap,parts:[],weights}
  const raw=[ai.focus*10,ai.subject*10,ai.method*10,overlap]
  // Redistribute the text share only when there are no comparable words.
  const total=overlap===null?80:100
  const parts=raw.map((v,i)=>v===null?null:v*weights[i]/total)
  return {...item,score:Math.round(parts.reduce((s,v)=>s+(v||0),0)),parts,weights}
}

// Retain an absolute component and expand close scores for legibility.
// No bonus for being cited, selected, or at a particular place in the list.
export function strokeScale(rows){
  const scores=rows.map(t=>t.score).filter(n=>n!==null)
  const lo=Math.min(...scores),range=Math.max(18,Math.max(...scores)-lo)
  return score=>score==null?1:1.15+score*.045+5.7*(score-lo)/range
}

export const labels=['問い','対象','手法','共通語']
export const year=p=>p.pubYear||p.date?.slice(0,4)||'年不明'
export const author=p=>p.authors?.split(',')[0]?.trim().replace(/\s+[A-Z]{1,4}\.?$/,'')||p.journal||'著者不明'
export const tone=it=>it.routes.includes('cited')?'#07867c':it.routes.includes('references')?'#b04784':'#465bd0'
export const route=it=>it.routes.includes('cited')?(it.source?'比較元を引用':'起点を引用'):it.routes.includes('references')?(it.source?'比較元の参考文献':'起点の参考文献'):it.routes.includes('similar')?'PubMed 関連':'タイトルの一致'
export const heading=it=>it.ai?.topic?.trim().replace(/[。．.]$/,'')||it.evidence.short
export function why(it){
  if(it.ai?.reason)return it.ai.reason
  const words=it.evidence.shared
  const link=it.routes.includes('references')?'起点がこの論文を引用しています。':
    it.routes.includes('cited')?'この論文が起点を引用しています。':
      it.routes.includes('similar')?'PubMedで関連論文に選ばれています。':''
  return (it.source?link.replace('起点','比較元'):link)+(words.length?'両論文に「'+words.slice(0,3).join('」「')+'」が登場します。':'共通する主要語は見つかりませんでした。')
}

export const factors=[
  ['focus','問い','#4c50df'],['subject','対象','#058778'],['method','手法','#c04479'],
  ['title','タイトル','#ca750a'],['abstract','抄録','#1878c8'],
  ['similar','PubMed関連','#8052b4'],['citation','直接引用','#537132']
]
export function channels(row,count){
  const values=[row.ai?.focus,row.ai?.subject,row.ai?.method].map(n=>n==null?null:n*10)
  values.push(row.evidence.title,row.evidence.abstract,row.routes.includes('similar')?100:0,
    row.routes.some(k=>k==='cited'||k==='references')?100:0)
  return factors.slice(0,count).map(([id,name,color],i)=>({
    id,name,color,value:values[i],binary:i>4,
    text:i>4?(values[i]?'あり':'未確認'):values[i]==null?'—':values[i]+'%'
  }))
}

// Keep parallel strokes inside the circles, even at maximum width.
export function strokes(row,count,scale,size){
  if(count===1)return [{color:tone(row),width:scale(row.score)*size,offset:0}]
  const parts=channels(row,count).filter(f=>f.value>0).map(f=>({...f,width:(f.binary?1.65:.42+2.72*f.value/100)*size}))
  if(!parts.length)return [{color:'#9daabd',width:.9,offset:0}]
  const gap=.95*size,total=parts.reduce((all,p)=>all+p.width+gap,-gap)
  const ratio=Math.min(1,27/total)
  let x=-total/2
  return parts.map(p=>{
    const offset=(x+p.width/2)*ratio
    x+=p.width+gap
    return {...p,width:p.width*ratio,offset}
  })
}

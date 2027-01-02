const clean=v=>String(v??'').replace(/[\r\n\t]+/g,' ').trim()
const norm=v=>clean(v).normalize('NFKC').toLowerCase()
export const yearOf=p=>String(p.pubYear||p.date||'').match(/^\d{4}/)?.[0]||''
export function matches(p,f){
 const date=String(p.date||'').slice(0,7)
 return (!f.year||yearOf(p)===f.year)&&(!f.month||date.slice(5,7)===f.month)
}
export const normalizeSearch=norm
export function containsTerms(p,title,fields,terms,body){
 if(!terms.length)return true
 const text=norm([p.title,title,fields.includeAbstract?p.abstract:''].join(' '))
 return terms.every(term=>text.includes(term)||(fields.includePdf&&body.includes(term)))
}
export function years(rows,oldest){
 const map=new Map()
 for(const p of rows){
  const id=yearOf(p)
  if(!map.has(id))map.set(id,{id:'yr'+id,name:id?id+'年':'出版年不明',color:'#287872',items:[]})
  map.get(id).items.push(p)
 }
 const unknown=map.get('')
 map.delete('')
 const groups=[...map.values()].sort((a,b)=>a.id.localeCompare(b.id))
 if(!oldest)groups.reverse()
 if(unknown)groups.push(unknown)
 return groups
}
export function serialize(items,format){
 const unique=[...new Map(items.map(p=>[p.uid,p])).values()]
 return unique.map((p,i)=>{
  const authors=clean(p.authors).replace(/\.$/,'').split(/\s*[,;，；]\s*/).filter(Boolean)
  const keywords=[...new Set(p.genreNames||[])]
  const fields={title:p.title,journal:p.journal,year:yearOf(p),doi:p.doi,url:p.url,abstract:p.abstract,volume:p.volume,pages:p.pages}
  if(format==='bib'){
   const escape=v=>clean(v).replace(/[\\{}%$#&_~^]/g,x=>({'\\':'\\textbackslash{}','~':'\\textasciitilde{}','^':'\\textasciicircum{}'}[x]||'\\'+x))
   const pairs=Object.entries({...fields,author:authors.join(' and '),keywords:keywords.join(', ')}).filter(([,v])=>clean(v))
   return '@article{Folio'+(p.pmid||yearOf(p))+'_'+(i+1)+',\n'+pairs.map(([k,v])=>'  '+k+' = {'+escape(v)+'}').join(',\n')+'\n}\n'
  }
  const values=[['TY','JOUR'],['TI',p.title],...authors.map(a=>['AU',a]),['JO',p.journal],['PY',yearOf(p)],['DA',clean(p.date).replaceAll('-','/')],['DO',p.doi],['UR',p.url],...keywords.map(g=>['KW',g]),['AB',p.abstract]]
  return values.filter(([,v])=>clean(v)).map(([tag,v])=>tag+'  - '+clean(v)).join('\r\n')+'\r\nER  - \r\n'
 }).join('\r\n')
}

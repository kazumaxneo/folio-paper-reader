import {evidenceFor,weighted} from './graph-metrics.mjs'

export const keyOf=row=>row.paper.uid
export const pdfText=status=>({saved:'PDF Available',available:'PDF Available',none:'PDF なし',unknown:'PDF 未確認'})[status]||'PDF 確認中'
export const hasPDF=status=>status==='available'||status==='saved'

export function mergeGraph(result,previous,args){
  const byId=new Map(result.items.map(it=>[keyOf(it),it]))
  const measures=new Map()
  const old=new Map(previous?.relations.map(row=>[row.pair,row]))
  function make(source,uid,routes,extra){
    const original=byId.get(uid)
    const base=source?byId.get(source).paper:result.seed
    const pair=JSON.stringify([source,uid])
    if(!measures.has(source))measures.set(source,evidenceFor(base))
    const prev=old.get(pair)
    return {...original,base,source,routes,pair,extra,
      evidence:prev?.evidence||measures.get(source)(original.paper),
      ai:prev?.ai||original.ai}
  }
  const relations=[
    ...result.items.map(it=>make(it.source||'',keyOf(it),it.routes,false)),
    ...(result.links||[]).map(e=>make(e.source,e.uid,e.routes,true))
  ]
  return {seed:result.seed,relations,map:result.map,warnings:result.warnings,added:result.added,
    args,workspace:previous?.workspace||{},rootKey:previous?.rootKey||result.map}
}

export function projectGraph(graph,profile,oa,threshold,statuses,registered){
  const rows=(graph?.relations||[]).map(row=>weighted({...row,
    pdf:statuses[keyOf(row)]||row.pdf,
    saved:row.saved||!!registered[keyOf(row)]},profile))
  const available=rows.filter(row=>!row.extra&&(!oa||row.paper.oa))
  const ids=new Set(available.map(keyOf))
  const links=rows.filter(row=>ids.has(keyOf(row))&&(!row.source||ids.has(row.source))&&(row.score??0)>=threshold)
  const visible=new Set(links.flatMap(row=>[keyOf(row),row.source]))
  const items=threshold?available.filter(row=>visible.has(keyOf(row))):available
  return {rows,available,items,links}
}

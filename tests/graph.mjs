import assert from 'node:assert/strict'
import {evidenceFor, weighted, profiles, heading, why, strokeScale} from '../radar/src/graph-metrics.mjs'
import {channels,strokes} from '../radar/src/graph-metrics.mjs'
import {mergeGraph,projectGraph} from '../radar/src/graph-data.mjs'
import {layoutFor, fitScene, placed, curve, zoomAt, pivot} from '../radar/src/graph-layout.mjs'

const source={title:'Mapping the night sky',abstract:'Data from a telescope'}
const measure=evidenceFor(source)
assert.equal(measure(source).overlap,100)
assert.equal(measure({title:'Coffee beans'}).overlap,0)
assert.equal(measure({title:'The study'}).overlap,null)
assert.ok(measure({title:'Night'}).overlap>measure({title:'Telescope'}).overlap)
assert.ok(evidenceFor({title:'銀河の観測'})({title:'銀河を分類する'}).shared.includes('銀河'))
const draft={routes:['references'],evidence:measure({title:'Night sky',abstract:'telescope'})}
assert.equal(weighted(draft).score,draft.evidence.overlap)
assert.ok(why(draft).includes('引用')&&why(draft).includes('night'))
const row={...draft,evidence:{...draft.evidence,overlap:50},ai:{focus:9,subject:5,method:1,reason:'共通の問い'}}
assert.equal(heading(row),row.evidence.short)
assert.equal(heading({...row,ai:{...row.ai,topic:'夜空の観測。'}}),'夜空の観測')
assert.equal(why(row),'共通の問い')
assert.deepEqual(weighted(row).parts,[36,12,1.6,10])
assert.equal(weighted(row).score,60)
assert.equal(weighted(row,'focus').score,70)
assert.equal(weighted(row,'method').score,30)
assert.equal(weighted({...row,evidence:{overlap:null}}).score,62)
for(const profile of Object.keys(profiles)){
  assert.equal(profiles[profile].weights.reduce((x,y)=>x+y),100)
  for(const v of [0,10]){
    const ai={focus:v,subject:v,method:v}
    assert.equal(weighted({ai,evidence:{overlap:v*10}},profile).score,v*10)
  }
}
for(const scores of [[0,9,49,55,90,100],[49,50,51],[0],[null],[75,75]]){
  const scale=strokeScale(scores.map(score=>({score})))
  scores.forEach((s,i)=>{
    assert.ok(Number.isFinite(scale(s))&&scale(s)>0)
    if(i&&scores[i-1]<s)assert.ok(scale(s)>scale(scores[i-1]))
  })
}

const point={x:156,y:318},camera={x:-5,y:72,k:.8}
const zoom=zoomAt(camera,point,1.4)
for(const axis of ['x','y']){
  assert.ok(Math.abs((point[axis]-zoom[axis])/zoom.k-(point[axis]-camera[axis])/camera.k)<1e-6)
}
for(const [w,h] of [[530,315],[848,403],[1050,560],[1520,860]]){
  for(let count=0;count<=30;count++){
    const rows=Array.from({length:count},(_,i)=>({paper:{uid:'p'+i,pubYear:2026-i},score:i*5}))
    for(const mode of ['orbit','rank','time']){
      const geometry=layoutFor(mode,rows,w,h)
      const {nodes,root}=placed(geometry,{})
      assert.equal(nodes.length,count)
      assert.equal(root.uid,pivot)
      if(!count)continue
      if(mode==='rank')assert.equal(nodes[0].item.score,rows.at(-1).score)
      if(mode==='time')assert.equal(nodes[0].uid,rows.at(-1).paper.uid)
      const boxes=[]
      for(const n of nodes){
        const link=curve(mode,root,n)
        assert.ok(!link.d.includes('NaN')&&Number.isFinite(link.point(.66).y))
        const {x,y,side,axis,label}=n
        const rect=axis?[x-label/2,x+label/2,y-(axis<0?70:22),y+(axis>0?70:22)]:
          [x-(side<0?label+25:22),x+(side>0?label+25:22),y-22,y+22]
        for(const [l,r,t,b] of boxes){
          assert.ok(rect[0]>=r||rect[1]<=l||rect[2]>=b||rect[3]<=t,mode+' has overlapping labels at '+count)
        }
        boxes.push(rect)
      }
      const moved=placed(geometry,{[pivot]:{x:100,y:130},p0:{x:-125,y:-160}})
      const view=fitScene(moved,w,h)
      assert.equal(moved.root.x,100)
      assert.equal(moved.nodes.find(n=>n.uid==='p0').y,-160)
      for(const n of [...moved.nodes,moved.root]){
        assert.ok(n.x*view.k+view.x>=0&&n.x*view.k+view.x<=w)
        assert.ok(n.y*view.k+view.y>=0&&n.y*view.k+view.y<=h)
      }
    }
  }
}
const first={paper:{...source,uid:'one'},routes:['references','similar'],source:''}
const full={...row,ai:{focus:8,subject:7,method:9},routes:first.routes,
  evidence:{overlap:90,title:85,abstract:37},score:76}
for(const n of [1,5,7]){
  const lines=strokes(full,n,strokeScale([full]),1)
  assert.equal(lines.length,n)
  assert.ok(lines.every(it=>it.width>0))
  for(const [i,line] of lines.entries()){
    if(i)assert.ok(line.offset-lines[i-1].offset>(line.width+lines[i-1].width)/2)
  }
}
assert.equal(channels(full,7).at(-1).text,'あり')
assert.deepEqual(strokes({...full,ai:null,routes:[]},7,()=>2,1).map(b=>b.id),['title','abstract'])
const graph=mergeGraph({map:'a',seed:source,items:[first]},null,{})
graph.relations[0].ai=full.ai
const expanded=mergeGraph({map:'b',seed:source,items:[first,
  {...first,source:'one',paper:{...source,uid:'two'}},
  {...first,source:'two',paper:{...source,uid:'three'}}],
  links:[{source:'',uid:'two',routes:['cited']}]},graph,{})
assert.equal(expanded.workspace,graph.workspace)
assert.equal(expanded.relations[0].ai,full.ai)
const view=projectGraph(expanded,'balanced',false,0,{},{})
assert.equal(view.items.length,3)
assert.equal(view.links.length,4)
assert.equal(view.links[1].base.uid,'one')
assert.equal(view.links[3].base,source)
for(const mode of ['orbit','time','rank']){
  const g=layoutFor(mode,view.items,900,510)
  const scene=placed(g,{one:{x:375,y:90}})
  const camera=fitScene(scene,900,510)
  assert.equal(scene.nodes.find(it=>it.uid==='one').x,375)
  assert.ok(scene.nodes.every(n=>n.x*camera.k+camera.x>=0&&n.x*camera.k+camera.x<=900))
}
console.log('Related papers: 0–30 candidates, 1/5/7 lines, expansion, cross-links, layout and zoom OK')

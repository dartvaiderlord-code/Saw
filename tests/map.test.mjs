import {check} from './checks.mjs'
import {arena,range} from '../dist/layout.js'
import {distance,createNavigation} from '../dist/navigation.js'
import {rayBox} from '../dist/hitboxes.js'
function rects(map) {
 return map.blocks.map(({x,z,w,d,h})=>({x0:x-w/2,x1:x+w/2,z0:z-d/2,z1:z+d/2,h}))
}
check('every spawn has a collision-free route to the objective',assert=>{
  const nav=createNavigation(rects(arena))
  for(const [x,z] of arena.spawn.concat(arena.defend)){
    const start={x,z}
    assert.ok(nav.canStand(start))
    const path=nav.route(start,arena.site)
    assert.ok(path.length>0,JSON.stringify(start))
    let prev=start
    let length=0
    for(const node of path) {
      const segment=distance(prev,node)
      length+=segment
      for(let t=0;t<=1;t+=.04/segment) {
        const point={x:prev.x+(node.x-prev.x)*t,z:prev.z+(node.z-prev.z)*t}
        assert.ok(nav.canStand(point,.32),JSON.stringify(point))
      }
      prev=node
    }
    assert.ok(length<distance(start,arena.site)*1.5)
  }
})
check('range spawn has clear sight lines to heads, arms and legs of all dummies',assert=>{
  const [x,z]=range.spawn[0]
  for(const [cx,cz] of range.defend) {
    for(const [dx,y] of [[0,1.66],[.33,1.15],[-.33,1.15],[-.135,.425],[.135,.425]]) {
      for(const b of rects(range)){
        const t=rayBox(x,1.6,z,cx+dx-x,y-1.6,cz-z,b.x0,b.x1,0,b.h,b.z0,b.z1)
        assert.ok(t>1,JSON.stringify({cx,cz,dx,y,b}))
      }
    }
  }
})

check('all nine opposing spawn sight lines are broken by hard cover',assert=>{
  for (const [x,z] of arena.spawn) for (const [tx,tz] of arena.defend) {
    const cover=rects(arena).some(b=>rayBox(x,1.6,z,tx-x,0,tz-z,
      b.x0,b.x1,0,b.h,b.z0,b.z1)<1)
    assert.ok(cover,JSON.stringify({x,z,tx,tz}))
  }
})
check('market, corniche and colonnade remain passable from the south square to A',assert=>{
  const nav=createNavigation(rects(arena))
  const [x,z]=arena.spawn[0]
  for(const [name,points] of [
    ['market',[[-10,11],[-10,1],[-5,0]]],
    ['colonnade',[[0,11],[0,5],[6,4]]],
    ['corniche',[[15,12],[18,6],[14,0],[12,-5]]]
  ]) {
    let prev={x,z}
    for(const node of [...points.map(([x,z])=>({x,z})),arena.site]){
      const context=name+' '+JSON.stringify({prev,node})
      assert.ok(nav.canStand(node),context)
      const route=nav.route(prev,node)
      assert.ok(route.length>0,context)
      const len=route.reduce((sum,p,i)=>sum+distance(i?route[i-1]:prev,p),0)
      assert.ok(len<distance(prev,node)*1.75,context+' detour '+len)
      prev=node
    }
  }
})
check('all arches provide walking clearance and the district includes three impact materials',assert=>{
  const nav=createNavigation(rects(arena))
  for(const a of arena.archways){
    assert.ok(nav.canStand(a,.6),JSON.stringify(a))
    assert.ok(a.h>1.82)
  }
  for(const map of [range,arena]) {
    const materials=new Set(map.blocks.map(b=>b.mat))
    for(const mat of ['wood','metal','concrete'])assert.ok(materials.has(mat))
  }
})

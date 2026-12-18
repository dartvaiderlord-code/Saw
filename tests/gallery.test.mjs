import {check} from './checks.mjs'
import {createBastion,reindex} from '../dist/bastion.js'

check('Gallery preserves the outer approaches, objectives and destructible floors',assert=>{
  const base=createBastion(),m=createBastion(1)
  assert.equal(base.variant,0)
  assert.equal(m.variant,1)
  assert.equal(m.title,'Северная галерея')
  assert.equal(m.rooms.length,112)
  assert.equal(m.sites.length,28)
  const points=b=>b.sites.map(({name,x,y,z})=>[name,x,y,z])
  assert.deepEqual(points(m),points(base))
  for(const key of ['spawnZones','stairs','footprints'])assert.deepEqual(m[key],base[key])
  const ropes=b=>b.ropes.map(({panel,panels,...position})=>position)
  assert.deepEqual(ropes(m),ropes(base))
  const outer=b=>b.doors.filter(d=>d.exterior).map(d=>[d.x,d.y,d.z,d.panel.removed])
  assert.deepEqual(outer(m),outer(base))
  for(const kind of ['floor','hatch','window']){
    const panels=b=>b.panels.filter(p=>p.kind===kind).map(p=>[p.x,p.y,p.z])
    assert.deepEqual(panels(m),panels(base))
  }
  assert.ok(m.panels.filter(p=>p.kind==='wall').length>=60)
  assert.ok(m.spans.length>100)
  assert.ok(m.doors.length<.5*base.doors.length)
  assert.equal(m.blocks.filter(b=>b.kind==='sculpture').length,8)
})

// Estimate a 360° field of view by summing circular sectors to each first hit.
// Unlike nominal room bounds this accounts for both partitions and tall cover.
function areaAtSites(map){
  const world={map},areas=new Map()
  reindex(world)
  const n=180,r=52
  for(const {x,y,z} of map.sites){
    let area=0
    for(let i=0;i<n;i++){
      const a=i*2*Math.PI/n
      const hit=world.spatial.cast({x,y:y+1.58,z},r*Math.cos(a),0,r*Math.sin(a),1)
      area+=Math.PI/n*((hit?.time??1)*r)**2
    }
    areas.set(y,(areas.get(y)||0)+area)
  }
  return areas
}
check('Gallery opens up sightlines on every playable floor',assert=>{
  const base=areaAtSites(createBastion()),gallery=areaAtSites(createBastion(1))
  const total=areas=>[...areas.values()].reduce((a,b)=>a+b)
  assert.equal(gallery.size,4)
  for(const [y,area] of base)assert.ok(gallery.get(y)>1.4*area,'floor '+y)
  assert.ok(total(gallery)>2*total(base))
})

check('Gallery cover leaves relay starts grounded and out of sight of every entry',assert=>{
  const map=createBastion(1),world={map}
  reindex(world)
  const attackers=map.spawnZones.flatMap(s=>s.spawn)
  for(const site of map.sites){
    assert.equal(site.defend.length,5)
    for(const [x,z,y] of site.defend){
      const support=world.spatial.ground(x,z,y+.01)
      assert.ok(Math.abs(support-y)<.01,site.name+' support')
      for(const [a,b,c] of attackers){
        const hit=world.spatial.cast({x:a,y:c+1.6,z:b},x-a,y-c,z-b,1)
        assert.ok(hit,site.name+' open spawn lane')
      }
    }
  }
  for(const panel of map.panels.filter(p=>p.axis==='y')){
    for(const b of map.blocks){
      if(b.panel||['wall','floor','step','balustrade'].includes(b.kind)||Math.abs(b.low-panel.h)>.01)continue
      assert.ok(Math.abs(b.x-panel.x)>panel.w/2||Math.abs(b.z-panel.z)>panel.d/2,
        b.kind+' would float above destroyed floor '+panel.id)
    }
  }
})

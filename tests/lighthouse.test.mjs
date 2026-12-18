import {check} from './checks.mjs'
import {Game} from '../dist/sim.js'
import {sitesFor} from '../dist/bastion.js'

const open=(opts={})=>new Game('siege',{variant:2,...opts})
const pos=(x,z,y=0)=>({x,z,y})
const intersects=(a,b)=>a.low<b.h-1e-5&&a.h>b.low+1e-5&&
  Math.abs(a.x-b.x)<(a.w+b.w)*.5-1e-5&&Math.abs(a.z-b.z)<(a.d+b.d)*.5-1e-5

check('lighthouse rooms have consistent targets, real footing and no overlapping solids',assert=>{
  const g=open(),m=g.map
  assert.equal(m.variant,2)
  assert.deepEqual(m.sites.map(p=>p.name),sitesFor(2))
  assert.equal(m.sites.length,12)
  for(const [i,b] of m.blocks.entries()){
    assert.ok(b.w>0&&b.d>0&&b.h>b.low,b.kind)
    for(let j=0;j<i;j++){
      const a=m.blocks[j]
      if(intersects(a,b))assert.fail([a.kind,a.x,a.z,a.low,b.kind,b.x,b.z,b.low].join(' / '))
    }
  }
  for(const s of m.sites){
    const room=m.rooms.find(r=>r.name===s.name)
    assert.ok(room&&room.y===s.y&&Math.abs(room.x-s.x)<room.w/2&&Math.abs(room.z-s.z)<room.d/2,s.name)
    assert.equal(s.defend.length,5,s.name)
    for(const [x,z,y] of s.defend){
      assert.ok(m.inside(x,z,.4,y)&&g.ground(x,z,y+.02)===y,s.name)
      assert.ok(!m.blocks.some(b=>intersects(b,{x,z,w:.68,d:.68,low:y,h:y+1.79})),s.name)
      assert.ok(g.siegeAI.grid.route(pos(x,z,y),s).length,s.name)
    }
  }
  // Furniture remains attached to solid slabs after a complete breach.
  for(const p of m.panels.filter(p=>p.axis==='y')){
    for(const b of m.blocks)if(!['panel','floor'].includes(b.kind)&&Math.abs(b.low-p.h)<.001){
      assert.ok(!intersects(b,{...p,h:p.h+.02}),[p.kind,p.x,p.z,b.kind,b.x,b.z].join(' / '))
    }
    if(p.kind==='hatch'){
      assert.ok(!m.blocks.some(b=>intersects(b,{...p,w:1.55,d:1.55,low:p.h-3.6,h:p.low})),p.id)
    }
  }
})

check('on Lighthouse all drops reach every target with scouts and operators, each stair works both ways',assert=>{
  const g=open(),m=g.map,grid=g.siegeAI.grid
  for(const zone of m.spawnZones){
    for(const [x,z,y] of zone.spawn){
      assert.ok(grid.nearest(pos(x,z,y),0),zone.name)
      for(const d of m.doors.filter(d=>d.exterior)){
        const hit=g.wall(pos(x,z,1.56),pos(d.x,d.z,1.56))
        assert.ok(hit&&hit.box?.panel!==d.panel,'spawn in direct view of ground entrance '+zone.name)
      }
    }
    const [x,z]=zone.spawn[0]
    for(const s of m.sites){
      g.phase='prep'
      const drone=grid.route(pos(x,z,.064),s,true)
      assert.ok(drone.length&&!drone.some(v=>v.gate),zone.name+' / '+s.name)
      g.phase='live'
      const path=grid.route(pos(x,z),s)
      assert.ok(path.some(v=>v.gate?.exterior),zone.name+' / '+s.name)
    }
  }
  for(const r of m.rooms)assert.ok(grid.route(g.player,r).length,r.name)
  for(const t of m.stairs){
    const a=pos(t.x,t.z-(t.d/2+1.17)*t.dir,t.y),b=pos(t.x,t.z+(t.d/2+1.17)*t.dir,t.high)
    for(const route of [grid.route(a,b),grid.route(b,a)]){
      assert.ok(route.length&&route.every(p=>Math.abs(p.x-t.x)<1.9),'direct flight at '+t.x)
    }
  }
})

check('all nine Lighthouse approaches have usable shutters on both levels and a roof landing',assert=>{
  const g=open(),a=g.player,m=g.map
  g.phase='live'
  assert.equal(m.ropes.length,9)
  for(const r of m.ropes){
    assert.equal(r.panels.length,2)
    for(const p of [...r.panels,null]){
      Object.assign(a,{x:r.x,z:r.z,y:0,rope:null,airborne:false})
      assert.ok(g.rappel(a),'mount '+r.x+','+r.z)
      a.y=p?p.low-m.gap:r.top
      if(p){
        assert.ok(!g.rappel(a),'intact shutter')
        assert.ok(m.breach(g,p,p))
      }
      assert.ok(g.rappel(a),'dismount '+r.x+','+r.z+' at '+a.y)
      assert.ok(Math.abs(g.ground(a.x,a.z,a.y+.02)-a.y)<.03)
    }
  }
})

check('Lighthouse security feeds are anchored and see their assigned crossings',assert=>{
  const g=open()
  assert.equal(g.recon.filter(c=>c.kind==='camera').length,g.map.cameras.length)
  for(const [name,x,y,z,tx,ty,tz,mount] of g.map.cameras){
    const from={x,y,z}
    assert.ok(!g.wall(from,{x:tx,y:ty,z:tz}),name)
    if(!mount)assert.equal(g.wall(from,{x,y:y+.45,z})?.box?.kind,'floor',name)
  }
})

check('Lighthouse AI can breach and plant on all twelve sites in live simulation',assert=>{
  // The spectator stays on the far side of the island, outside the route.
  // This isolates navigation, equipment and planting from firefights.
  for(let site=0;site<sitesFor(2).length;site++){
    const spawn=site%3,g=open({site,spawn,side:1})
    Object.assign(g.player,{x:spawn===1?38:-39,z:spawn===0?-35:35,y:0})
    for(const a of g.actors.slice(1,5))a.alive=false
    g.phase='live';g.time=215;g.recon=[]
    for(let frame=0;frame<2150&&g.phase==='live';frame++)g.tick(.1)
    assert.equal(g.phase,'planted',g.map.site.name)
    assert.ok(g.events.some(e=>e.type==='plant'))
    assert.ok(Math.abs(g.bomb.y-g.map.site.y)<.01)
  }
})

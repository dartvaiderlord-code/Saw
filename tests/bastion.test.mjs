import {check} from './checks.mjs'
import {createBastion,reindex,syncPanels,siteNames} from '../dist/bastion.js'
import {Game} from '../dist/sim.js'
import {gravity} from '../dist/assault.js'

const game=()=>{
  const g={map:createBastion()}
  reindex(g)
  return g
}
function intersects(g,x,y,z){
  return g.rects.some(b=>b.x0<x+.32&&b.x1>x-.32&&b.z0<z+.32&&b.z1>z-.32&&b.low<y+1.82&&b.h>y+.001)
}
check('all spawn zones, twenty-eight relay sites and twelve vertical approaches are usable on a fresh round',assert=>{
  const g=game(),m=g.map
  assert.equal(m.ropes.length,12)
  assert.equal(m.roof,10.8)
  assert.equal(m.rooms.filter(r=>r.y>=0).length,100)
  assert.equal(m.sites.length,28)
  assert.equal(m.spawnZones.length,3)
  const starts=m.spawnZones.flatMap(s=>s.spawn)
  for(const [x,z,y] of [...starts,...m.sites.flatMap(s=>s.defend)]){
    assert.ok(!intersects(g,x,y,z))
    assert.ok(Math.abs(g.spatial.ground(x,z,y+.01)-y)<.01)
  }
  for(const [x,z,y] of starts)for(const [a,b,c] of m.sites.flatMap(s=>s.defend))
    assert.ok(g.spatial.cast({x,z,y:y+1.6},a-x,c-y,b-z,1),'no direct fire into spawn')
  for(const r of m.ropes){
    const {x,z,nx,nz,top}=r
    for(let y=0;y<top;y+=.2)assert.ok(!intersects(g,x,y,z))
    assert.ok(!intersects(g,x-nx*1.7,top,z-nz*1.7))
    assert.equal(r.panels.length,Math.round(top/3.6)-1)
    for(const panel of r.panels){
      assert.ok(intersects(g,panel.x,panel.low,panel.z))
      for(const h of [.7,1.3,1.9]){
        const o={x,z,y:panel.low+h}
        const hit=g.spatial.cast(o,-nx,0,-nz,1.4)
        assert.equal(hit?.box.panel,panel)
        assert.ok(m.damage(g,hit.box,o,0))
        assert.equal(g.spatial.cast(o,-nx,0,-nz,1.4),null)
      }
      assert.equal(panel.removed,panel.cells.length)
      for(let t=.4;t<2.05;t+=.12)assert.ok(!intersects(g,x-nx*t,panel.low,z-nz*t))
    }
  }
})
check('twenty steps in each of six stairwells connect adjacent storeys without head collisions',assert=>{
  const g=game()
  for(const s of g.map.stairs){
    let y=s.y
    for(let i=0;i<=20;i++){
      const x=s.x,z=s.z+s.dir*(-3.6+.36*(i+.5))
      const next=g.spatial.ground(x,z,y+.22)
      assert.ok(next>=y&&next-y<.19)
      assert.equal(g.spatial.cast({x,z,y:next+.01},0,1,0,1.82),null)
      y=next
    }
    assert.equal(y,s.high)
  }
})
check('single wall impacts produce local two-way openings, reinforcement restores them, only hard breach defeats armor',assert=>{
  const g=game(),m=g.map
  for(const p of m.panels.filter(p=>p.kind==='wall')){
    const dx=p.axis==='x'?1:0,dz=1-dx
    const through=(sign,delta=0)=>{
      const o={x:p.x-sign*.53*dx,y:p.y+.016+delta,z:p.z-sign*.53*dz}
      return g.spatial.cast(o,sign*dx,0,sign*dz,1.06)
    }
    assert.equal(through(1)?.box.panel.id,p.id)
    assert.ok(m.damage(g,through(1).box,{x:p.x,y:p.y+.016,z:p.z},0))
    assert.equal(p.removed,1)
    assert.equal(through(1),null)
    assert.equal(through(-1),null)
    assert.equal(through(1,.42)?.box.panel.id,p.id)
    assert.ok(m.reinforce(g,p))
    assert.equal(through(-1)?.mat,'metal')
    assert.ok(!m.damage(g,through(-1).box,p,2))
    assert.ok(!m.breach(g,p,p))
    assert.ok(m.breach(g,p,p,true))
    assert.equal(through(-1),null)
    assert.ok(!intersects(g,p.x,p.low,p.z))
  }
})
check('floor and hatch cuts remove both support and bullet collision, without affecting the next round',assert=>{
  const g=game(),m=g.map
  for(const p of m.panels.filter(p=>p.axis==='y')){
    const ray=()=>g.spatial.cast({x:p.x,y:p.h+.14,z:p.z},0,-1,0,.69)
    assert.equal(ray().box.panel.id,p.id)
    assert.equal(g.spatial.ground(p.x,p.z,p.h+.03),p.h)
    if(p.kind==='hatch'){
      assert.ok(m.reinforce(g,p))
      assert.ok(!m.breach(g,p,p,false))
    }else assert.ok(!m.reinforce(g,p))
    assert.ok(m.breach(g,p,p,true))
    assert.equal(ray(),null)
    assert.ok(g.spatial.ground(p.x,p.z,p.h+.03)<p.h-1.5)
  }
  const fresh=game().map
  assert.ok(fresh.panels.every(p=>(p.kind==='door'&&!p.exterior?p.removed===p.cells.length:!p.removed)&&!p.reinforced&&!p.changed))
  assert.equal(fresh.revision,0)
})
check('coalesced damage rectangles cover exactly the intact material after mixed weapon fire',assert=>{
  const g=game(),m=g.map
  for(const p of m.panels.filter(p=>p.kind==='wall'||p.kind==='floor')){
    for(let i=0;i<15;i++){
      const q={x:p.x+(Math.random()-.5)*p.w,y:p.low+Math.random()*(p.h-p.low),z:p.z+(Math.random()-.5)*p.d}
      m.damage(g,{panel:p},q,i%7)
    }
    const area=b=>p.axis==='x'?b.d*(b.h-b.low):p.axis==='z'?b.w*(b.h-b.low):b.w*b.d
    const left=m.blocks.filter(b=>b.panel===p).reduce((a,b)=>a+area(b),0)
    assert.ok(Math.abs(left/area(p)-(1-p.removed/p.cells.length))<1e-6)
    assert.equal(p.cells.filter(n=>!n).length,p.removed)
  }
})
check('a player can climb, shoot out and enter each shutter, or rappel over the roof instead',assert=>{
  for(const i of createBastion().ropes.keys()){
    const g=new Game('siege'),p=g.player,r=g.map.ropes[i]
    g.phase='live'
    for(let floor=1;floor*3.6<r.top;floor++){
      Object.assign(p,{x:r.x,z:r.z,y:0,airborne:false})
      assert.ok(g.rappel(p))
      for(let t=0;t<74*floor;t++)g.climb(p,1,0,1/60)
      assert.ok(!g.rappel(p))
      for(const pitch of [-.35,0,.39]){
        p.pitch=pitch
        g.shoot(p,true)
        p.cooldown=0
      }
      assert.ok(g.rappel(p))
      assert.equal(p.y,floor*3.6)
      assert.equal(p.rope,null)
    }
    Object.assign(p,{x:r.x,z:r.z,y:0})
    assert.ok(g.rappel(p))
    for(let t=0;t<224;t++)g.climb(p,1,0,1/60)
    assert.ok(g.rappel(p))
    assert.equal(p.y,r.top)
    assert.equal(p.rope,null)
    assert.ok(!p.airborne)
    assert.ok(g.rappel(p))
    for(let t=0;t<224;t++)g.climb(p,-1,0,1/60)
    assert.ok(g.rappel(p))
    assert.equal(p.y,0)
  }
})
check('all six stairwells are traversable in either direction with normal walking controls',assert=>{
  const g=new Game('siege'),p=g.player
  g.phase='live'
  for(const s of g.map.stairs){
    Object.assign(p,{x:s.x,z:s.z+s.dir*(-4.25),y:s.y,airborne:false})
    for(const dir of [1,-1]){
      for(let i=0;i<136;i++){
        g.move(p,0,s.dir*dir*3.85,1/60,false)
        gravity(g,p,1/60)
      }
      assert.equal(p.y,dir>0?s.high:s.y)
      assert.ok(dir*s.dir*(p.z-s.z)>3.7)
    }
  }
})
check('all doorways accept boards, reject trapping occupants, and leave drone clearance',assert=>{
  const g=game(),m=g.map
  assert.equal(m.doors.filter(d=>d.y>=0).length,140)
  for(const door of m.doors){
    const p=door.panel
    const dx=p.axis==='x'?1:0,dz=1-dx
    const o={x:p.x-.75*dx,z:p.z-.75*dz,y:door.y,eyeHeight:1.6,alive:true,yaw:Math.atan2(-dx,-dz)}
    const ray=h=>g.spatial.cast({...o,y:o.y+h},dx,0,dz,1.3)
    if(p.exterior){
      assert.equal(ray(.154)?.box?.panel?.id,p.id)
      assert.ok(!ray(.131))
      assert.ok(m.breach(g,p,p,false))
    }
    g.actors=[{...o,x:p.x,z:p.z}]
    assert.ok(!m.canBarricade(g,p))
    assert.ok(!m.barricade(g,door))
    g.actors=[o]
    assert.ok(!ray(.154))
    assert.equal(m.nearBarricade(g,o)?.id,p.id)
    assert.ok(m.barricade(g,door))
    assert.ok(!m.barricade(g,p))
    assert.equal(ray(.154)?.box?.panel?.id,p.id)
    assert.ok(!ray(.131))
    assert.ok(!m.canReinforce(p))
    for(const h of [.56,1,1.6])assert.ok(m.damage(g,ray(h).box,{...o,y:door.y+h},1))
    assert.ok(!ray(.154))
    assert.equal(p.removed,p.cells.length)
    assert.ok(m.barricade(g,p))
    assert.ok(m.breach(g,p,p,false))
  }
})
check('local cuts discard floating pieces but retain all frame-connected cells',assert=>{
  const g=game(),m=g.map
  for(const p of m.panels.filter(p=>p.kind==='wall'||p.kind==='floor')){
    const i=Math.floor(p.cols/2),j=Math.floor(p.rows/2)
    for(const [a,b] of [[-1,0],[1,0],[0,1],[0,-1]]){
      const u=(i+a+.5)/p.cols-.5,v=(j+b+.5)/p.rows-.5
      const t={x:p.x+p.w*u,z:p.z+p.d*(p.axis==='x'?u:v),y:p.y+v*(p.h-p.low)}
      m.damage(g,{panel:p},t,1)
    }
    assert.equal(p.removed,5)
    assert.equal(p.cells[j*p.cols+i],0)
  }
})
check('a replicated panel snapshot rebuilds identical support, material and opening geometry',assert=>{
  const a=game(),b=game()
  for(const p of a.map.panels){
    if(p.kind==='door')a.map.barricade(a,p)
    else if(p.id%3===0&&a.map.canReinforce(p))a.map.reinforce(a,p)
    else if(p.id%2===0)a.map.breach(a,p,p)
    else a.map.damage(a,{panel:p},p,1)
    const q=b.map.panels[p.id]
    assert.equal(p.kind,q.kind)
    q.cells.set(p.cells)
    q.reinforced=p.reinforced
  }
  syncPanels(b)
  const openings=g=>g.rects.filter(r=>r.panel).map(b=>[b.panel.id,b.mat,b.x0,b.x1,b.z0,b.z1,b.low,b.h]).sort()
  assert.deepEqual(openings(a),openings(b))
  assert.deepEqual(a.map.panels.map(p=>p.removed),b.map.panels.map(p=>p.removed))
})
check('every exterior doorway and window is initially boarded, all interior passages are clear',assert=>{
  const g=game(),m=g.map
  const entrances=[[-20.87,29],[0,20],[26.66,26.8],[-36,-9.11],[-25,5],[-2,-25.78],[18,-20],[25,-7],[34,2],[34,16]]
  assert.equal(m.doors.filter(d=>d.exterior).length,14)
  for(const [x,z] of entrances){
    const d=m.doors.find(d=>d.x===x&&d.z===z&&d.exterior)
    assert.ok(d)
    assert.equal(d.panel.removed,0)
    assert.ok(d.panel.cells.every(Boolean))
  }
  for(const p of m.ropes.flatMap(r=>r.panels)){
    assert.ok(p.exterior&&p.cells.every(Boolean))
    assert.equal(p.removed,0)
  }
  assert.equal(m.doors.filter(d=>d.y>=0&&!d.exterior).length,126)
  for(const d of m.doors.filter(d=>!d.exterior))assert.equal(d.panel.removed,d.panel.cells.length)
  assert.ok(!m.inside(0,-29.2)&&m.inside(0,-20.2)&&!m.inside(0,20.2)&&m.inside(0,0))
})
check('incremental replication preserves unrelated panel revisions and render fragments',assert=>{
  const g=game(),m=g.map
  const a=m.panels.find(p=>p.kind==='wall')
  const b=m.panels.find(p=>p.kind==='door'&&!p.exterior)
  const keep=m.blocks.find(f=>f.panel&&f.panel!==a&&f.panel!==b)
  const dirty=new Set([a.id,b.id])
  a.cells.fill(0)
  b.cells.fill(1)
  syncPanels(g,dirty)
  assert.equal(m.revision,1)
  for(const p of m.panels)assert.equal(p.changed,dirty.has(p.id)?1:0)
  assert.equal(a.removed,a.cells.length)
  assert.equal(b.removed,0)
  assert.ok(!g.rects.some(f=>f.panel===a))
  assert.ok(g.rects.some(f=>f.panel===b))
  assert.ok(m.blocks.includes(keep))
  syncPanels(g,new Set())
  assert.equal(m.revision,1)
})
check('all normal entry routes cross at least three spaces before reaching the active stronghold',assert=>{
  const m=createBastion()
  const roomAt=(x,z,y)=>m.rooms.find(r=>
    Math.abs(r.y-y)<.01&&Math.abs(r.x-x)<r.w/2&&Math.abs(r.z-z)<r.d/2)
  const graph=new Map(m.rooms.map(r=>[r,[]]))
  const starts=new Set()
  const connect=(a,b)=>{graph.get(a).push(b);graph.get(b).push(a)}
  // Treat a boarded opening as open. Any ordinary circulation path
  // (including switching floors) must still cross the defensive rings.
  for(const p of m.panels){
    if(p.kind!=='door'&&p.kind!=='window')continue
    const y=p.low-m.gap,dx=p.axis==='x'?.43:0,dz=dx?0:.43
    const a=roomAt(p.x+dx,p.z+dz,y),b=roomAt(p.x-dx,p.z-dz,y)
    if(p.exterior){starts.add(a?.openAir?b:a||b);if(a&&b)connect(a,b)}
    else connect(a,b)
  }
  for(const p of m.archways){
    const dx=p.axis==='x'?.43:0,dz=dx?0:.43
    const a=roomAt(p.x+dx,p.z+dz,p.y),b=roomAt(p.x-dx,p.z-dz,p.y)
    if(a&&b)connect(a,b)
  }
  for(const s of m.stairs)connect(roomAt(s.x,s.z,s.y),roomAt(s.x,s.z,s.high))
  for(const p of m.panels)if(p.kind==='hatch'&&p.h===m.roof)
    starts.add(roomAt(p.x,p.z,m.roof-3.6))
  assert.ok(starts.size>=30)
  for(const target of m.sites){
    const chamber=roomAt(target.x,target.z,target.y)
    assert.equal(chamber.name,target.name)
    const distance=new Map([[chamber,0]]),queue=[chamber]
    for(let i=0;i<queue.length;i++){
      const current=queue[i],next=distance.get(current)+1
      for(const neighbor of graph.get(current))if(!distance.has(neighbor)){
        queue.push(neighbor)
        distance.set(neighbor,next)
      }
    }
    assert.equal(distance.size,m.rooms.length)
    for(const room of starts)assert.ok(distance.get(room)>=3,room.name+' → '+target.name)
  }
})
check('seven distinct sites on each floor can be engaged directly through the adjacent wooden floors',assert=>{
  const g=game(),m=g.map
  assert.deepEqual(m.sites.map(s=>s.name),siteNames)
  assert.equal(new Set(siteNames).size,28)
  assert.equal(new Set(m.sites.map(s=>[s.x,s.z].join(','))).size,28)
  for(const y of [-3.6,0,3.6,7.2])assert.equal(m.sites.filter(s=>s.y===y).length,7)
  for(const site of m.sites){
    assert.equal(site.defend.length,5)
    for(const [i,[x,z,y]] of site.defend.entries()){
      for(const [u,v,h] of site.defend.slice(0,i))assert.ok(Math.hypot(x-u,z-v,y-h)>.8)
    }
    for(const direction of [-1,1]){
      const neighbor=site.y+3.6*direction
      if(neighbor< -3.6||neighbor>7.2)continue
      const {x,z}=site
      const shot=(floor,dy)=>g.spatial.cast({x,z,y:floor+1.5},0,dy,0,3.6)
      const hit=shot(neighbor,-direction),panel=hit?.box.panel
      assert.equal(panel?.kind,'floor',site.name)
      assert.equal(shot(site.y,direction).box.panel.id,panel.id)
      assert.equal(m.canReinforce(panel),false)
      assert.ok(m.damage(g,hit.box,{x,z,y:panel.y},2))
      assert.equal(shot(neighbor,-direction),null)
      assert.equal(shot(site.y,direction),null)
      assert.ok(panel.removed>1&&panel.removed<panel.cells.length/8)
    }
  }
})

check('the asymmetric outline agrees with the room register, roof and ground-level perimeter',assert=>{
  const g=game(),m=g.map
  assert.ok(!m.inside(-20,-17)&&m.inside(20,-17))
  assert.ok(m.inside(32,14)&&!m.inside(-32,14))
  for(let x=-37.5;x<36;x+=1)for(let z=-30.25;z<31;z+=1){
    const covered=m.footprint.some(([u,v,w,d])=>Math.abs(u-x)<w/2&&Math.abs(v-z)<d/2)
    const porch=Math.abs(x)<4.36&&z>20&&z<24.5
    assert.equal(m.inside(x,z),covered&&!porch)
    const hit=g.spatial.cast({x,z,y:m.roof-.43},0,1,0,.44)
    const core=m.footprints[3].some(([u,v,w,d])=>Math.abs(u-x)<w/2&&Math.abs(v-z)<d/2)
    const pitched=Math.abs(x-4.5)<1.6&&Math.abs(z+24.52)<4.4
    assert.equal(!!hit,core||pitched)
  }
  for(const y of [0,3.6,7.2]){
    const area=m.footprints[y/3.6].reduce((sum,[,,w,d])=>sum+w*d,0)
    const rooms=m.rooms.filter(r=>r.y===y)
    const registered=rooms.reduce((sum,r)=>sum+r.w*r.d,0)
    // The central void between upper balconies is outside both galleries.
    if(y===7.2)assert.ok(area-registered>30&&area-registered<35)
    else assert.ok(Math.abs(registered-area)<.01)
    assert.ok(rooms.every(r=>r.openAir||m.inside(r.x,r.z,0,y)))
  }
  for(const s of m.stairs)assert.ok(Math.abs(s.z)>.3)
})

check('the central atrium has a real two-storey void and four low, shoot-over balcony edges',assert=>{
  const g=game(),m=g.map,a=m.openings[0]
  assert.ok(a.w*a.d>60)
  assert.equal(a.y,7.2)
  const rails=m.blocks.filter(b=>b.kind==='balustrade')
  assert.equal(rails.length,4)
  for(let x=a.x-a.w/2+.1;x<a.x+a.w/2;x+=.35){
    for(let z=a.z-a.d/2+.1;z<a.z+a.d/2;z+=.35){
      assert.equal(g.spatial.cast({x,z,y:a.y-.215},0,1,0,1.9),null)
    }
  }
  for(const rail of rails){
    const dx=Math.sign(rail.x-a.x),dz=Math.sign(rail.z-a.z)
    const x=rail.x+.49*dx,z=rail.z+.49*dz
    assert.equal(g.spatial.ground(x,z,a.y+.012),a.y)
    // The railing stops a standing character but leaves a line of fire
    // from the balcony edge to the centre of the floor beneath.
    assert.equal(g.spatial.cast({x,z,y:a.y+.69},-dx,0,-dz,.8).box.kind,'balustrade')
    assert.equal(g.spatial.cast({x,z,y:a.y+1.63},a.x-x,-3.6,a.z-z,1),null)
  }
  const kitchen=m.rooms.find(r=>r.name==='Кухня')
  for(const k of ['island','kitchen']){
    assert.ok(m.blocks.some(b=>b.kind===k&&b.low===kitchen.y&&
      Math.abs(b.x-kitchen.x)<kitchen.w/2&&Math.abs(b.z-kitchen.z)<kitchen.d/2))
  }
  assert.ok(m.blocks.some(b=>b.kind==='hearth'&&b.low===3.6))
})

check('cellar stairs, floor hatches and nine timber decks open below ground level',assert=>{
  const g=game(),m=g.map
  assert.equal(m.minY,-3.6)
  assert.equal(m.stairs.filter(s=>s.y<0&&s.high===0).length,2)
  assert.ok(m.rooms.filter(r=>r.y===m.minY).length>=10)
  const ground=m.panels.filter(p=>p.axis==='y'&&p.h===0)
  assert.equal(ground.filter(p=>p.kind==='floor').length,9)
  assert.equal(ground.filter(p=>p.kind==='hatch').length,2)
  for(const p of ground){
    assert.equal(g.spatial.ground(p.x,p.z,.03),0)
    assert.ok(m.breach(g,p,p))
    assert.equal(g.spatial.ground(p.x,p.z,.03),m.minY)
    assert.equal(g.spatial.cast({x:p.x,z:p.z,y:-2},0,1,0,3),null)
  }
})

check('the lookout trades two reciprocal firing lanes for a blind approach and protected attacker starts',assert=>{
  const g=game()
  const cast=(u,v)=>g.spatial.cast(u,v.x-u.x,v.y-u.y,v.z-u.z,1)?.box
  for(const [x,z,u,v] of [[-34.92,-4.7,-45,-4.7],[-33.67,-3.18,-33.67,12]]){
    const stand={x,y:5.2,z},outside={x:u,y:1.6,z:v}
    assert.equal(cast(stand,outside),undefined)
    assert.equal(cast(outside,stand),undefined)
    assert.ok(cast({...stand,y:4.66},outside))
    assert.equal(cast(stand,{x,y:1.6,z:-26}).kind,'lookout')
    for(const [a,b] of g.map.spawnZones.flatMap(t=>t.spawn)){
      assert.ok(cast(stand,{x:a,y:1.6,z:b}))
    }
  }
})

check('terrace entries are outside during prep, have real floors and are covered by shutters',assert=>{
  const g=game(),m=g.map
  const high=m.doors.filter(b=>b.exterior&&b.y>0)
  assert.equal(high.length,4)
  for(const d of high){
    const x=d.x-(d.axis==='x'?1:0),z=d.z+(d.axis==='z'?1:0)
    assert.ok(m.rooms.find(r=>r.openAir&&r.y===d.y&&Math.abs(x-r.x)<r.w/2&&Math.abs(z-r.z)<r.d/2))
    assert.ok(!m.inside(x,z,.4,d.y))
    assert.ok(m.inside(x,z,.4,0)||d.x===0)
    assert.equal(g.spatial.ground(x,z,d.y+.03),d.y)
    assert.equal(d.panel.removed,0)
  }
})

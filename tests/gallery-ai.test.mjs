import {check} from './checks.mjs'
import {Game} from '../dist/sim.js'
import {defenseRoles,defenseGoal} from '../dist/siege-orders.js'
import {lurkerChance,siegeOpening} from '../dist/balance.js'

const open=()=>new Game('siege',{variant:1,site:0})

check('every gallery objective is reachable from each drop by drone and by foot after breaking a barricade',assert=>{
  const g=open(),grid=g.siegeAI.grid
  assert.equal(g.map.variant,1)
  for(const zone of g.map.spawnZones){
    const [x,z]=zone.spawn[0]
    for(const site of g.map.sites){
      g.phase='prep'
      const scout=grid.route({x,z,y:.064},site,true)
      assert.ok(scout.length&&!scout.some(p=>p.gate),zone.name+' / '+site.name)
      g.phase='live'
      const assault=grid.route({x,z,y:0},site)
      assert.ok(assault.some(p=>p.gate?.exterior),zone.name+' / '+site.name)
    }
  }
})

check('gallery defenders and post-plant guards select clear crouching angles at protected positions on every level',assert=>{
  const g=open()
  for(const y of new Set(g.map.sites.map(p=>p.y))){
    g.nextSite=g.map.sites.findIndex(p=>p.y===y)
    g.newRound()
    const ai=g.siegeAI,teams=new Set()
    // This test covers the crossfire at the objective. A whole-squad
    // patrol deliberately leaves these firing positions unoccupied.
    ai.defense={lurkers:new Set(),anchor:g.actors.find(a=>a.team!==g.attack&&!a.human)}
    for(const a of g.actors){
      ai.orders(a)
      const {post:p,watch}=a.order
      if(!a.order.covered)continue
      assert.ok(ai.spans.has(watch))
      assert.equal(watch.y,y)
      assert.ok(Math.abs(p.y-y)<.1)
      const i=ai.grid.nearest(p,0)
      assert.ok(i&&!ai.grid.gates[i])
      const from={...p,y:p.y+1.06},to={...watch,y:watch.y+1.17}
      const range=Math.hypot(p.x-watch.x,p.z-watch.z)
      assert.ok(range>=3.8&&!g.wall(from,to))
      const dx=(watch.z-p.z)/range,dz=(p.x-watch.x)/range
      const blocked=[1,-1].some(k=>g.wall(from,{x:p.x+k*dx*1.1,z:p.z+k*dz*1.1,y:from.y}))
      assert.ok(blocked||g.wall({...p,y:p.y+.59},to,1.8/range))
      teams.add(a.team)
    }
    assert.equal(teams.size,2,'both squads have a sheltered line of fire at level '+y)
  }
})

check('one operator sweeps both flanks of a wide opening while the partner crosses',assert=>{
  const g=open(),ai=g.siegeAI,[a,b]=g.actors.slice(1,3)
  g.phase='live';g.elapsed=2
  ai.orders(a);ai.orders(b)
  for(const p of ai.spans){
    const side=p.axis==='x'?'z':'x'
    const start={x:p.x,y:p.y,z:p.z,[p.axis]:p[p.axis]-2}
    const next={...start,[p.axis]:p[p.axis]+1}
    if(!ai.grid.nearest(start,0)||!ai.grid.nearest(next,0))continue
    Object.assign(a,start);Object.assign(b,start)
    b[side]+=.65
    ai.sweep(a,p,next)
    const c=a.order.corner
    if(!c?.other){a.order.corner=null;continue}
    assert.ok((c.aim[side]-p[side])*(c.other[side]-p[side])<0)
    assert.ok(ai.clearAngle(a,next,1/60).aim)
    assert.equal(a.leanInput,c.side)
    ai.sweep(b,p,next)
    assert.ok(!b.order.corner&&b.order.checked.has(p))
    g.elapsed=c.until-.04
    assert.ok(ai.clearAngle(a,next,1/60).aim)
    assert.equal(a.leanInput,-c.side)
    g.elapsed=c.until+.01
    assert.equal(ai.clearAngle(a,next,1/60),undefined)
    return
  }
  assert.fail('no unobstructed gallery crossing')
})

check('gallery retake and automatic restart keep the selected map on every storey',assert=>{
  const g=open()
  for(const y of new Set(g.map.sites.map(p=>p.y))){
    g.nextSite=g.map.sites.findIndex(p=>p.y===y)
    g.round=0;g.newRound();g.deploy()
    for(const a of g.actors)if(a.team===g.attack&&a!==g.player)a.alive=false
    g.phase='planted';g.time=27;g.planter=g.player
    const site=g.map.site
    g.bomb={x:site.x,y:site.y,z:site.z}
    for(let i=0;i<260&&g.phase!=='end';i++)g.tick(.1)
    assert.ok(g.events.some(e=>e.type==='defuse'),site.name)
    assert.equal(g.winner,1-g.attack)
    g.tick(g.time+.05)
    assert.equal(g.phase,'prep')
    assert.equal(g.map.variant,1)
    assert.ok(g.siegeAI.spans.size>0)
  }
})

check('replanning against an intact barricade retains the breach on the first crossing',assert=>{
  for(const variant of [0,1]){
    const g=new Game('siege',{variant}),grid=g.siegeAI.grid
    g.phase='live'
    const p=g.map.panels.find(b=>b.kind==='door'&&b.exterior&&b.axis==='z'&&b.z===20&&!b.removed)
    assert.ok(p)
    const at=d=>({x:p.x,z:p.z,y:p.low-.14,[p.axis]:p[p.axis]+d})
    const a=at(-.395),b=at(.85)
    assert.equal(grid.gates[grid.nearest(a)],p.id+1)
    assert.equal(grid.route(a,b)[0]?.gate,p)
    assert.ok(!grid.route(a,b,true)[0]?.gate)
    assert.ok(!grid.route(a,at(-.85))[0]?.gate)
  }
})

check('siege patrol draws are independent per defender and include zero through five bots',assert=>{
  const g=open(),counts=new Set(),forms=['hold','split','screen']
  let total=0,push=0,later=0,both=0
  for(let i=0;i<6000;i++){
    const d=defenseRoles(g,forms[i%3])
    counts.add(d.lurkers.size)
    total+=d.lurkers.size
    push+=+d.aggressive
    later+=+(d.wait>0)
    both+=+(d.aggressive&&d.wait>0)
    for(const a of [...d.lurkers,...d.interceptors]){
      assert.ok(a.team!==g.attack&&!a.human&&a.alive&&!a.disabled)
    }
  }
  assert.deepEqual([...counts].sort(),[0,1,2,3,4,5])
  assert.ok(Math.abs(total/(6000*5)-lurkerChance)<.025)
  assert.ok(Math.abs(push/6000-siegeOpening.interceptChance)<.025)
  assert.ok(Math.abs(later/6000-siegeOpening.cautiousChance)<.025)
  assert.ok(both>0)
  g.actors[5].human=true;g.actors[6].disabled=true;g.actors[7].alive=false
  for(let i=0;i<100;i++){
    const d=defenseRoles(g,'screen')
    for(const a of [...d.interceptors,...d.lurkers])assert.ok(a.id===8||a.id===9)
  }
})

check('all five lurkers leave during prep, patrol away from a sound at A and retake a real plant',assert=>{
  const g=open(),ai=g.siegeAI,site=g.map.site
  const guards=g.actors.filter(a=>a.team!==g.attack)
  for(let i=0;i<500;i++){
    const d=defenseRoles(g,'screen')
    if(d.lurkers.size===5&&!d.aggressive){ai.defense=d;break}
  }
  assert.equal(ai.defense.lurkers.size,5)
  for(const a of g.actors)if(a.team===g.attack&&a!==g.player)a.alive=false
  g.recon=[]
  g.tick(g.time+.1)
  const off=p=>Math.abs(p.y-site.y)>2.4||Math.hypot(p.x-site.x,p.z-site.z)>site.r+2
  assert.equal(g.phase,'live')
  for(const a of guards){
    assert.ok(a.order.lurker&&off(a))
    assert.ok(a.order.stations.length>1)
    assert.ok(a.order.stations.every(t=>off(t.p)))
    a.memory={x:site.x,y:site.y+1.1,z:site.z,at:g.elapsed,source:'sound'}
    assert.ok(off(defenseGoal(ai,a)))
  }
  const start=guards.map(a=>[a.x,a.z])
  g.tick(12)
  assert.ok(guards.some((a,i)=>Math.hypot(start[i][0]-a.x,start[i][1]-a.z)>1.6))
  for(const a of guards.slice(1))a.alive=false
  assert.equal(defenseGoal(ai,guards[0]),guards[0].order.home)
  for(const a of guards.slice(1))a.alive=true
  g.phase='planted';g.time=27;g.planter=g.player
  g.bomb={x:site.x,y:site.y,z:site.z}
  for(let i=0;i<270&&g.phase==='planted';i++)g.tick(.1)
  assert.equal(g.winner,1-g.attack)
  assert.ok(g.events.some(e=>e.type==='defuse'))
})

check('a fast interior interception and a cautious staggered attack can happen in one opening',assert=>{
  const g=open(),ai=g.siegeAI
  for(let i=0;i<300;i++){
    const d=defenseRoles(g,'split')
    if(d.aggressive&&d.wait>0&&d.interceptors.size>1){ai.defense=d;break}
  }
  g.recon=[]
  const attack=g.actors.filter(a=>a.team===g.attack&&!a.human)
  const spawn=attack.map(a=>[a.x,a.z])
  g.tick(g.time+.6)
  const moved=(p,i)=>Math.hypot(p.x-spawn[i][0],p.z-spawn[i][1])
  assert.ok(attack.every((a,i)=>a.order.holdFor>0&&moved(a,i)<.5))
  const push=[...ai.defense.interceptors].filter(a=>a.order.rush)
  assert.ok(push.length)
  const start=push.map(a=>[a.x,a.z])
  let advanced=false
  for(let i=0;i<35;i++){
    g.tick(.1)
    for(const [j,a] of push.entries()){
      assert.ok(g.map.inside(a.x,a.z,0,a.y))
      if(a.speed>2.6&&Math.hypot(a.x-start[j][0],a.z-start[j][1])>1.6)advanced=true
    }
  }
  assert.ok(advanced)
  g.tick(10)
  assert.ok(attack.some((a,i)=>moved(a,i)>2))
})

import {check,until} from './checks.mjs'
import {ticks,match,step,next,reach,shoot} from './replay.mjs'
import {createNavigation,distance} from '../dist/navigation.js'
import {BALANCE as b} from '../dist/balance.js'
import {Game} from '../dist/sim.js'

const {timers, speed} = b
const rects = map=>map.blocks.map(({x,z,w,d})=>({x0:x-w/2,x1:x+w/2,z0:z-d/2,z1:z+d/2}))
function go(g,goal,assert) {
  const p=g.player
  const path=createNavigation(rects(g.map)).route(p,goal)
  assert.ok(path.length,'player can route to site')
  for(const node of path) {
    until(()=>distance(p,node)<.075,()=>{
      p.yaw=Math.atan2(p.x-node.x,p.z-node.z)
      step(g,{forward:1})
    },ticks(18),()=>JSON.stringify([p.x,p.z,'stuck moving to',node]))
  }
}
function plant(g,assert) {
  assert.equal(g.phase,'live')
  assert.equal(g.attack,0)
  assert.equal(g.canUse(g.player),false)
  go(g,g.map.site,assert)
  assert.equal(g.canUse(g.player),true)
  step(g,{use:true},timers.plant/2)
  assert.equal(g.phase,'live')
  assert.ok(g.player.progress>.47&&g.player.progress<.53)
  step(g)
  assert.equal(g.player.progress,0,'released interaction loses progress')
  step(g,{use:true},timers.plant+.05)
  assert.equal(g.phase,'planted')
  assert.ok(g.bomb)
  assert.ok(g.events.find(e=>e.type==='plant'&&e.id===0))
}

check('match spawns 3v3, starts frozen, gives correct budget, prevents out-of-phase purchases',assert=>{
  const g=match(false),p=g.player
  assert.equal(g.phase,'buy')
  assert.equal(g.round,1)
  assert.equal(g.attack,0)
  assert.equal(g.view,p)
  assert.equal(g.actors.length,6)
  assert.equal(g.actors.filter(a=>a.team===0).length,3)
  assert.equal(g.actors.filter(a=>a.team===1).length,3)
  assert.ok(g.actors.every(a=>a.hp===100&&a.alive))
  const {x,z,ammo}=p
  assert.equal(p.weapon,1)
  step(g,{forward:1,fire:true},1)
  assert.equal(p.x,x)
  assert.equal(p.z,z)
  assert.equal(p.ammo,ammo)
  for(const weapon of [0,2,1,2]) {
    g.select(weapon)
    assert.equal(p.weapon,weapon)
    assert.equal(p.cash,b.money.start-b.weapons[weapon].price)
  }
  reach(g,{phase:'live'},timers.buy+1)
  g.select(1)
  assert.equal(p.weapon,2)
  g.select(0)
  assert.equal(p.weapon,0)
  g.select(2)
  assert.equal(p.weapon,2)
})

check('human attack travels to A, cancels and plants, wins by detonation, fresh round swaps sides',assert=>{
  const g=match()
  plant(g,assert)
  step(g,{},timers.planted)
  assert.equal(g.phase,'end')
  assert.equal(g.winner,0)
  assert.deepEqual(g.score,[1,0])
  assert.ok(g.events.some(e=>e.type==='explode'))
  next(g)
  assert.equal(g.attack,1)
  assert.equal(g.bomb,null)
  assert.equal(g.view,g.player)
  assert.deepEqual(g.score,[1,0])
  assert.ok(g.actors.every(a=>a.hp===100 && a.alive && !Object.values(a.lost).some(Boolean)))
})

check('defense wins on clock, next round bot plants, player interrupts then defuses',assert=>{
  const g=match()
  const original=Game.prototype.botAI
  reach(g,{phase:'end'},timers.live+1)
  assert.equal(g.winner,1)
  assert.deepEqual(g.score,[0,1])
  next(g)
  assert.equal(g.attack,1)
  reach(g,{phase:'live'},timers.buy+1)
  for(const a of g.actors.filter(a=>a.team===0)) Object.assign(a,{x:6+a.id,z:-20})
  g.botAI=function(a,dt){return a.team===1?{...original.call(this,a,dt),fire:false}:{}}
  reach(g,{phase:'planted'},30)
  g.botAI=()=>({})
  assert.ok(g.events.some(e=>e.type==='plant'&&e.id>0))
  go(g,g.bomb,assert)
  assert.equal(g.canUse(g.player),true)
  step(g,{use:true},timers.defuse/2)
  assert.ok(g.player.progress>.47&&g.player.progress<.53)
  step(g)
  assert.equal(g.player.progress,0)
  step(g,{use:true},timers.defuse+.1)
  assert.equal(g.phase,'end')
  assert.equal(g.winner,0)
  assert.deepEqual(g.score,[1,1])
  assert.ok(g.events.some(e=>e.type==='defuse'&&e.id===0))
  next(g)
  assert.equal(g.attack,0)
})

check('defending AI leaves spawn and defuses a planted charge',assert=>{
  const g=match()
  plant(g,assert)
  const original=Game.prototype.botAI
  g.botAI=function(a,dt){return a.team===1?original.call(this,a,dt):{}}
  reach(g,{phase:'end'},timers.planted+1)
  assert.equal(g.winner,1)
  assert.ok(g.events.find(e=>e.type==='defuse'&&e.id>0))
})

check('human eliminates all defenders with 3 aimed shots, earns next round',assert=>{
  const g=match(false)
  g.select(2)
  reach(g,{phase:'live'},timers.buy+1)
  go(g,g.map.site,assert)
  for(const a of g.actors.filter(a=>a.team===1)){
    Object.assign(a,{x:g.player.x,z:g.player.z-1.6,yaw:Math.PI})
    const hit=shoot(g,a,'body',2)
    assert.equal(hit?.zone,'body')
    assert.equal(hit?.hp,0)
  }
  step(g)
  assert.equal(g.phase,'end')
  assert.equal(g.winner,0)
  assert.deepEqual(g.score,[1,0])
  assert.equal(g.player.kills,3)
  next(g)
  assert.ok(g.actors.every(a=>a.alive))
})

check('bots autonomously leave spawns, produce combat, progress through rounds, stay inside arena',assert=>{
  const g=new Game('match')
  let fired=0,damaged=0
  const starts=g.actors.map(({x,z})=>({x,z}))
  const moved=g.actors.map(()=>0)
  until(()=>g.round===4,()=>{
    g.tick(1/30,{})
    for(const a of g.actors) {
      assert.ok(Math.abs(a.x)<g.map.width/2 && Math.abs(a.z)<g.map.depth/2)
      assert.ok(Number.isFinite(a.hp) && a.hp>=0 && a.hp<=100)
      if(g.round===1) moved[a.id]=Math.max(moved[a.id],distance(a,starts[a.id]))
    }
    for(const e of g.events.splice(0)){
      if(e.type==='shot'&&e.id!==0) fired++
      if(e.type==='hit'&&e.mat==='body') damaged++
    }
  },30*3*(timers.buy+timers.live+timers.planted+timers.end+2),'3 rounds timed out')
  assert.equal(g.score[0]+g.score[1],3)
  assert.ok(fired>=3 && damaged>=3)
  assert.ok(moved.slice(1).filter(d=>d>5).length>=3)
  assert.ok(moved.slice(1).every(d=>d>.5),JSON.stringify(moved))
})

check('eliminating the planting team cannot cancel a planted charge',assert=>{
  const g=match()
  plant(g,assert)
  const defender=g.actors.find(a=>a.team===1)
  defender.weapon=2
  for(const a of g.actors.filter(a=>a.team===0)) g.wound(defender,a,'body',{x:a.x,y:1,z:a.z})
  assert.equal(g.phase,'planted')
  assert.equal(g.winner,null)
  reach(g,{phase:'end'},timers.planted+1)
  assert.equal(g.winner,0)
})

check('a late defuse cannot prevent detonation, and only one result is scored',assert=>{
  const g=match()
  plant(g,assert)
  const guard=g.actors.find(a=>a.team!==g.attack)
  step(g,{},timers.planted-timers.defuse+.5)
  Object.assign(guard,{x:g.bomb.x+1,z:g.bomb.z})
  assert.equal(g.canUse(guard),true)
  g.botAI=a=>a===guard?{use:true}:{}
  step(g,{},timers.defuse-1)
  assert.ok(guard.progress>.5)
  step(g,{},1)
  assert.equal(g.phase,'end')
  assert.deepEqual(g.score,[1,0])
  assert.equal(g.events.filter(e=>e.type==='explode').length,1)
  assert.equal(g.events.filter(e=>e.type==='end').length,1)
  assert.equal(g.events.filter(e=>e.type==='defuse').length,0)
})

check('one-way movement, diagonal input and walking are frame-rate independent',assert=>{
  for (const [controls,pace] of [[{forward:1},speed.run],[{forward:1,right:1},speed.run],
    [{forward:1,walk:true},speed.walk],[{forward:1,aim:true},speed.aim]]){
    const g=match(),p=g.player
    for(const hz of [20,30,60,90]) {
      Object.assign(p,{x:g.map.site.x,z:g.map.site.z,yaw:0})
      const start={x:p.x,z:p.z}
      for(let j=0;j<hz/2;j++)g.tick(1/hz,controls)
      assert.ok(Math.abs(distance(start,p)-pace*.5)<1e-6,JSON.stringify({controls,hz}))
    }
  }
})

check('long input frames cannot cross a narrow wall or a pillar',assert=>{
  const g=match(),p=g.player
  const pillar=g.map.blocks.find(b=>b.kind==='pillar')
  Object.assign(p,{x:pillar.x+2,z:pillar.z,yaw:Math.PI/2})
  g.tick(1,{forward:1})
  assert.ok(p.x>=pillar.x+pillar.w/2+.3199)
  assert.ok(p.x<pillar.x+pillar.w/2+.33)
})

check('purchase refusals leave both weapon and available money unchanged',assert=>{
  const g=match(false)
  g.select(2)
  reach(g,{phase:'live'},timers.buy+1)
  reach(g,{phase:'end'},timers.live+1)
  assert.equal(g.winner,1)
  next(g)
  // The next side defends, so simulate a lost round by losing all defenders.
  assert.ok(g.select(2))
  reach(g,{phase:'live'},timers.buy+1)
  const attacker=g.actors.find(a=>a.team===1)
  attacker.weapon=2
  for(const a of g.actors.filter(a=>a.team===0))g.wound(attacker,a,'body',{x:a.x,y:1,z:a.z})
  assert.equal(g.winner,1)
  next(g)
  const {cash,weapon,maxCash}=g.player
  assert.equal(maxCash,b.money.start+2*(b.money.loss-b.weapons[2].price))
  assert.ok(maxCash<b.weapons[2].price)
  for(const i of [2,-1,1.5,undefined])assert.equal(g.select(i),false)
  assert.equal(g.player.cash,cash)
  assert.equal(g.player.weapon,weapon)
})

check('arches block upward shots but leave the lane below open',assert=>{
  const g=match()
  for (const {x,z,d,h} of g.map.archways) {
    const roof=g.wall({x,y:1.6,z},{x,y:h+1,z},1)
    assert.equal(roof?.mat,'concrete')
    assert.deepEqual([roof.nx,roof.ny,roof.nz],[0,-1,0])
    assert.equal(g.wall({x,y:1.6,z:z+d/2},{x,y:1.6,z:z-d/2},1),null)
  }
})

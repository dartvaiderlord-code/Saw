import {check} from './checks.mjs'
import {defenseGoal} from '../dist/siege-orders.js'
import {crossDeck} from '../dist/siege-tactics.js'
import {Game} from '../dist/sim.js'
import {activate,tickDevices} from '../dist/devices.js'

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)

check('siege planners can reach all three storeys from the quay and adapt to a newly opened wall',assert=>{
  const g=new Game('siege',{site:0}),grid=g.siegeAI.grid
  g.phase='live'
  for(const room of g.map.rooms){
    assert.ok(grid.route(g.player,room).length,room.name)
  }
  const target=g.map.sites[2]
  const route=grid.route(g.player,target)
  assert.ok(route.some(p=>Math.abs(p.x)>9.5&&p.y>0&&p.y<3.61),'climb the inner staircase')
  assert.ok(route.some(p=>Math.abs(p.x)>13&&p.y>3.6),'climb the upper staircase')
  const outside={x:-6.25,z:11.4,y:0},inside={...outside,z:8.5}
  const wall=g.map.panels.find(p=>p.z===10&&p.x===-6.25&&p.low===0&&p.kind==='wall')
  const length=path=>path.reduce((sum,p,i)=>sum+distance(i===0?outside:path[i-1],p),0)
  assert.ok(length(grid.route(outside,inside))>8)
  g.map.reinforce(g,wall)
  assert.equal(g.map.breach(g,wall,wall),false)
  assert.equal(g.map.breach(g,wall,wall,true),true)
  grid.plan()
  assert.ok(length(grid.route(outside,inside))<4)
})

check('defenders fortify all three stations, set electronics and hold inside during preparation',assert=>{
  for(const round of [0,2,4]){
    const g=new Game('siege',{site:0})
    g.nextSite=round>>1;g.round=round
    g.newRound()
    g.siegeAI.strategy=1
    const prep=g.time
    g.tick(2.4)
    const installing=g.actors.find(a=>a.install?.kind==='reinforce')
    assert.ok(installing,'reinforcement has a visible installation stage')
    assert.equal(g.map.panels[installing.install.panel].reinforced,false)
    g.tick(prep-2.5)
    assert.equal(g.phase,'prep')
    assert.ok(g.map.panels.filter(p=>p.reinforced).length>=2)
    for(const kind of ['sensor','jammer','trap'])assert.ok(g.devices.some(d=>d.kind===kind))
    for(const a of g.actors.filter(a=>a.team!==g.attack)){
      assert.ok(g.map.inside(a.x,a.z))
    }
    // Defending operators can take shots at drones during preparation.
    assert.ok(g.actors.every(a=>a.hp===100))
    assert.ok(g.events.some(e=>e.type==='board'))
    assert.ok(!g.events.some(e=>e.type==='shot'&&g.actors[e.id].team===g.attack))
  }
})

check('a split assault opens a shutter, roof hatch and floor through normal weapons and devices, then plants',assert=>{
  const g=new Game('siege',{site:0})
  g.nextSite=0;g.round=1
  g.newRound()
  const ai=g.siegeAI
  ai.strategy=-1;ai.flank=1;ai.assaultPlan=[0,1,2,3,4]
  // Isolate navigation from opponent marksmanship. A single motionless
  // player guards an empty corner outside the bots' routes.
  Object.assign(g.player,{x:-23,z:-5.6,y:3.6})
  for(const defender of g.actors.slice(1,5))defender.alive=false
  g.phase='live';g.time=215
  let roof=false,window=false
  // Hold the ground element for thirty seconds so a faster plant by
  // the lead player cannot cancel the upstairs operator's demolition.
  for(let frame=0;frame<9600&&g.phase!=='end';frame++){
    for(const other of g.actors.slice(5,8))other.dummy=frame<1800
    g.tick(1/60)
    roof||=g.actors[8].y>=10.7
    window||=g.actors[9].rope!==null
  }
  assert.ok(roof&&window)
  assert.ok(g.map.panels.some(p=>p.kind==='window'&&p.removed===p.cells.length))
  assert.ok(g.map.panels.some(p=>p.kind==='hatch'&&p.h>10.7&&p.removed===p.cells.length))
  assert.ok(g.map.panels.some(p=>p.kind==='floor'&&p.removed))
  assert.ok(g.events.some(e=>e.type==='plant'))
  assert.ok(g.actors.slice(5).every(a=>a.alive),'breachers survive their own demolition')
  assert.ok(g.events.some(e=>e.type==='explode'))
  assert.equal(g.winner,g.attack)
  const before=g.siegeAI
  g.tick(g.time+.04)
  assert.equal(g.phase,'prep')
  assert.notEqual(before,g.siegeAI)
  assert.ok(g.map.panels.filter(p=>p.exterior&&p.kind==='door').every(p=>p.removed===0))
})

check('pings behind a wall give the squad a search point, not a direct firing target',assert=>{
  const g=new Game('siege',{site:0}),ai=g.siegeAI,a=g.actors[2],b=g.actors[5]
  const panel=g.map.panels.find(p=>p.z===10&&p.x===-6.25&&p.low===0&&p.kind==='wall')
  for(const actor of g.actors)if(actor!==a&&actor!==b)actor.alive=false
  Object.assign(a,{x:panel.x,z:11.3,y:0,yaw:0})
  Object.assign(b,{x:panel.x,z:8.5,y:0,markedUntil:3,lastSpot:{x:panel.x,z:8.5,y:1}})
  ai.orders(a)
  ai.observe(a)
  assert.equal(a.target,null)
  assert.equal(a.memory.z,8.5)
  b.z=8.26
  assert.equal(a.memory.z,8.5)
  g.map.breach(g,panel,panel)
  ai.observe(a)
  assert.equal(a.target,b)
  assert.ok(a.reaction>0)
})

check('the defense can retake and defuse after the attackers leave the station',assert=>{
  const g=new Game('siege',{site:0})
  g.deploy()
  for(const a of g.actors)if(a.team===g.attack&&a!==g.player)a.alive=false
  g.phase='planted';g.time=27;g.planter=g.player
  g.bomb={x:6.3,y:0,z:-6}
  for(let i=0;i<215&&g.phase!=='end';i++)g.tick(.1)
  assert.ok(g.events.some(e=>e.type==='defuse'))
  assert.equal(g.winner,1-g.attack)
})

check('operators clear a visible enemy jammer with a real gunshot',assert=>{
  const g=new Game('siege',{site:0}),a=g.actors[3],guard=g.actors[5]
  for(const other of g.actors)if(other!==a&&other!==guard)other.alive=false
  Object.assign(guard,{x:0,y:0,z:11.7,yaw:-Math.PI/2,dummy:true})
  assert.ok(activate(g,guard))
  assert.ok(guard.install)
  const dt=guard.install.duration+.01
  g.elapsed+=dt
  tickDevices(g,dt)
  assert.equal(g.devices[0].kind,'jammer')
  Object.assign(guard,{x:6,y:0,z:-6})
  Object.assign(a,{x:4,y:0,z:11.7,yaw:Math.PI/2})
  g.recon=[]
  g.phase='live';g.time=215
  g.siegeAI.orders(a)
  a.order.tasks=[{action:'hold',p:{x:a.x,y:a.y,z:a.z},panel:g.devices[0],timeout:5,radius:1}]
  const ammo=a.ammo
  g.tick(2.45)
  assert.ok(a.ammo<ammo)
  assert.ok(g.events.some(e=>e.type==='device'&&e.id===a.id&&e.kind==='break'))
  assert.ok(!g.devices.length)
})

check('closed exterior doors remain a physical obstacle for the squad but leave a drone path',assert=>{
  const g=new Game('siege',{site:0}),grid=g.siegeAI.grid
  for(const dock of g.map.spawnZones){
    const [x,z]=dock.spawn[0],p={x,z,y:0}
    for(const t of g.map.sites){
      g.phase='prep'
      const air=grid.route({...p,y:.064},t,true)
      assert.ok(air.length)
      assert.ok(!air.some(v=>v.gate))
      g.phase='live'
      const approach=grid.route(p,t)
      assert.ok(approach.some(v=>v.gate?.exterior))
    }
  }
})

check('difficulty adjusts perception, marksmanship and shelter use without changing damage',assert=>{
  let previous
  for(let n=1;n<=5;n++){
    const g=new Game('siege',{difficulty:n}),ai=g.siegeAI
    const ally=g.actors[1],enemy=g.actors[5]
    ai.orders(ally)
    ai.orders(enemy)
    const k=enemy.order.skill
    assert.equal(ally.order.skill.level,3)
    assert.equal(k.level,n)
    assert.equal(enemy.hp,100)
    if(previous){
      assert.ok(k.sense<previous.sense&&k.hi<previous.hi&&k.lo<previous.lo)
      assert.ok(k.slew>previous.slew&&k.error<previous.error&&k.radius>previous.radius)
    }
    g.multiplayer=true
    ai.orders(ally)
    assert.equal(ally.order.skill.level,n)
    previous=k
  }
})

check('a lone bot can enter a boarded building and plant without waiting for missing allies',assert=>{
  const g=new Game('siege',{site:0})
  g.nextSite=0;g.round=1
  g.roster=Array.from({length:10},(_,i)=>({disabled:i!==0&&i!==5}))
  g.newRound()
  const a=g.actors[5]
  g.siegeAI.assaultPlan=[0,1,2,3,4]
  Object.assign(g.player,{x:-23,z:-5.6,y:3.6})
  g.phase='live'
  g.time=215
  const active=g.actors.filter(b=>b.alive)
  assert.equal(active.length,2)
  assert.equal(a.human,false)
  for(let i=0;i<1100&&g.phase==='live';i++)g.tick(.1)
  assert.equal(g.phase,'planted')
  assert.ok(g.map.panels.some(p=>p.exterior&&p.kind==='door'&&p.removed>0))
  assert.equal(g.planter,a)
})
check('live difficulty changes refresh enemy skills, preserving ally training and tactical orders',assert=>{
  const g=new Game('siege',{difficulty:1})
  const ai=g.siegeAI,enemy=g.actors[7],ally=g.actors[2]
  ai.orders(enemy);ai.orders(ally)
  const plan=enemy.order
  assert.equal(plan.skill.level,1)
  g.difficulty=5
  ai.retune()
  assert.equal(enemy.order,plan)
  assert.equal(enemy.order.skill.level,5)
  assert.equal(ally.order.skill.level,3)
})

check('the team can clear a third-floor window and plant on the surviving part of a breached deck',assert=>{
  const g=new Game('siege',{site:0})
  g.nextSite=2;g.round=5
  g.roster=Array.from({length:10},(_,i)=>({disabled:i!==0&&i!==9}))
  g.newRound()
  const a=g.actors[9],site=g.map.site,grid=g.siegeAI.grid
  const floor=g.map.panels.find(p=>p.kind==='floor'&&Math.abs(p.h-site.y)<.01&&
    Math.abs(site.x-p.x)<p.w/2&&Math.abs(site.z-p.z)<p.d/2)
  assert.ok(floor)
  Object.assign(g.player,{x:-23,z:-5.6,y:3.6})
  g.phase='live';g.time=215
  g.siegeAI.assaultPlan=[0,1,2,3,4]
  g.siegeAI.orders(a)
  const window=a.order.tasks[0].panel
  assert.equal(window.kind,'window')
  assert.ok(window.low>7.2)
  assert.ok(g.map.breach(g,floor,site))
  grid.plan()
  const home=grid.approachSite(a,site)
  assert.ok(distance(home,site)<site.r)
  assert.ok(Math.abs(g.ground(home.x,home.z,site.y+.1)-site.y)<.01)
  let entered=false
  for(let f=0;f<900&&g.phase==='live';f++){
    g.tick(.1)
    if(!a.rope&&a.y>=7.18&&a.y<7.3&&g.map.inside(a.x,a.z,.2))entered=true
  }
  assert.ok(entered)
  assert.equal(window.removed,window.cells.length)
  assert.equal(g.phase,'planted')
  assert.equal(g.planter,a)
})

check('a scouting rover physically traverses two flights of stairs through the boarded perimeter',assert=>{
  const g=new Game('siege',{site:0})
  g.spawnZone=1;g.nextSite=2;g.round=4
  g.newRound()
  for(const a of g.actors)if(a.team!==g.attack)a.dummy=true
  const scout=g.recon.find(d=>d.kind==='drone'&&d.owner===3)
  let climbed=false,arrived=false
  for(let i=0;i<390;i++){
    g.tick(.1)
    if(scout.y>3.6&&scout.y<3.8)climbed=true
    if(distance(scout,g.map.site)<.7){arrived=true;break}
  }
  assert.equal(g.phase,'prep')
  assert.ok(climbed&&arrived)
  assert.ok(g.map.panels.filter(p=>p.exterior).every(p=>p.removed===0))
})

check('a solo breacher can plant after blasting the second-floor station from below',assert=>{
  const g=new Game('siege',{site:0})
  g.nextSite=1;g.round=3
  g.roster=Array.from({length:10},(_,i)=>({disabled:i!==0&&i!==6}))
  g.newRound()
  Object.assign(g.player,{x:-23,z:-5.6,y:7.2})
  g.phase='live';g.time=215
  const floor=g.map.panels.find(p=>p.kind==='floor'&&p.h===3.6&&p.x<0&&p.z>0)
  assert.ok(floor)
  const a=g.actors[6]
  g.siegeAI.assaultPlan=[0,1,2,3,4]
  let cutBelow=false
  for(let i=0;i<1400&&g.phase==='live';i++){
    g.tick(.1)
    if(floor.removed&&a.y<.3)cutBelow=true
  }
  assert.ok(cutBelow)
  assert.equal(g.phase,'planted')
  assert.equal(g.planter,a)
  assert.ok(distance(a,g.map.site)<=g.map.site.r)
})

check('repeating the same station changes the defensive setup and idle defenders rotate during play',assert=>{
  const layouts=new Set(),anchors=new Set()
  for(let round=0;round<4;round++){
    const g=new Game('siege',{site:0})
    // A silent attack outside the walls lets us separate patrols from
    // combat movement, recalls and pursuit of a moving sound source.
    g.recon=[]
    for(const a of g.actors)if(a.team===g.attack)a.dummy=true
    const guards=g.actors.filter(a=>a.team!==g.attack)
    g.tick(g.time+.14)
    const position=a=>({x:a.x,y:a.y,z:a.z})
    const starts=guards.map(position)
    const key=p=>[Math.round(p.x),Math.round(p.z),Math.round(p.y)].join('/')
    anchors.add(key(guards[0].order.post))
    layouts.add(starts.map(key).join('|'))
    const mobile=new Set()
    for(let i=0;i<30;i++){
      g.tick(1)
      guards.forEach((a,j)=>{
        if(distance(starts[j],a)>2.1)mobile.add(a.id)
      })
    }
    assert.ok(mobile.size>=2,'at least two guards changed their physical position')
    assert.equal(g.phase,'live')
  }
  assert.ok(anchors.size>=2)
  assert.equal(layouts.size,4)
})

check('suppressive fire through a wooden ceiling uses a fresh observation and does not track a hidden target',assert=>{
  const g=new Game('siege',{site:0,difficulty:5}),a=g.actors[7],ai=g.siegeAI
  for(const t of g.actors)if(t!==a)t.alive=false
  g.phase='live';g.time=215;g.elapsed=40
  Object.assign(a,{x:6.3,y:0,z:-4.95,yaw:0,pitch:.8})
  ai.orders(a)
  const floor=g.map.panels.find(p=>p.kind==='floor'&&p.h===3.6&&p.x>0&&p.z<0)
  const dt=1/60
  a.memory={x:6.3,y:4.84,z:-6,source:'sound',at:24}
  assert.equal(crossDeck(ai,a,dt),undefined)
  a.memory.at=g.elapsed
  for(let i=0;i<54&&!a.order.suppress;i++){
    crossDeck(ai,a,dt)
    g.elapsed+=dt
  }
  assert.ok(a.order.suppress)
  const initial={...a.order.suppress.p}
  a.memory.x=14
  for(let i=0;i<48;i++){
    const cmd=crossDeck(ai,a,dt)
    if(!cmd)break
    assert.deepEqual(a.order.suppress.p,initial)
    g.elapsed+=dt
    if(cmd.fire){
      g.shoot(a,cmd.aim,cmd.errorX,cmd.errorY)
      break
    }
  }
  assert.ok(floor.removed,'shot physically chipped the wooden deck')
  assert.ok(!a.target)
})

check('a scout can flank through the cellar from one stair to the opposite stair and plant',assert=>{
  const g=new Game('siege',{site:0})
  g.round=1;g.nextSite=0
  g.roster=Array.from({length:10},(_,i)=>({disabled:i!==0&&i!==7}))
  g.newRound()
  Object.assign(g.player,{x:-15,z:10,y:10.8})
  g.phase='live';g.time=215
  g.siegeAI.underpass=true
  g.recon=[]
  const scout=g.actors[7],visits=new Set()
  for(let i=0;i<1550&&g.phase==='live';i++){
    g.tick(.1)
    if(scout.y<-3.34&&Math.abs(scout.x)>17)visits.add(Math.sign(scout.x))
  }
  assert.equal(scout.order.tunnel,true)
  assert.equal(visits.size,2,'both underground landings were actually traversed')
  assert.equal(g.planter,scout)
  assert.equal(g.phase,'planted')
})

check('an isolated deck search yields to combat and releases the queue as soon as its owner dies',assert=>{
  const g=new Game('siege',{site:0}),ai=g.siegeAI,grid=ai.grid
  g.phase='live'
  const [dead,ally]=g.actors.slice(1,3)
  // A walk-only path to the high roof cannot succeed. An unbounded
  // search would expand every reachable surface before the next frame.
  const hatch=g.map.panels.find(p=>p.kind==='hatch'&&p.h>=10.7)
  const roof={x:hatch.x,z:hatch.z,y:hatch.h}
  let expanded=0
  const take=grid.shift.bind(grid)
  grid.shift=()=>{expanded++;return take()}
  assert.equal(grid.request(dead,roof),null)
  const first=expanded
  assert.ok(first>0&&first<=5000)
  assert.equal(grid.request(ally,ally),null)
  assert.equal(expanded,first,'budget is shared by the entire team')
  dead.alive=false
  g.elapsed+=1/60
  assert.equal(grid.request(ally,ally).length,1)
  assert.equal(grid.job,null)
  g.elapsed+=1/60
  let blocked=null
  for(let i=0;i<80&&blocked===null;i++){
    const before=expanded
    blocked=grid.request(ally,roof)
    assert.ok(expanded-before<=first)
    g.elapsed+=1/60
  }
  assert.deepEqual(blocked,[])
  assert.ok(grid.failed)
  assert.ok(expanded>first*2)
  assert.equal(grid.job,null)
})

check('losing the third defender recalls a flanker without oscillating across the objective radius',assert=>{
  const g=new Game('siege',{site:0}),ai=g.siegeAI,site=g.map.site
  const team=g.actors.filter(a=>a.team!==g.attack)
  const a=team[4]
  g.phase='live';g.time=90
  ai.orders(a)
  for(const b of team.slice(0,3))b.alive=false
  a.order.post={x:site.x+9,z:site.z,y:site.y}
  for(const offset of [3.66,3.55,3.49,.21]){
    Object.assign(a,{x:site.x+offset,z:site.z,y:site.y})
    g.elapsed+=1/60
    assert.equal(defenseGoal(ai,a),a.order.home)
  }
})

check('an intercept at the next doorway does not repeatedly replan to the same sound',assert=>{
  const g=new Game('siege',{site:0}),ai=g.siegeAI
  const a=g.actors.find(a=>a.team!==g.attack)
  g.phase='live';g.time=80
  ai.orders(a)
  a.order.mobile=a.order.investigate=true
  a.memory={x:a.x,y:a.y+1,z:a.z,at:g.elapsed}
  const gate=defenseGoal(ai,a)
  assert.ok(Math.hypot(gate.x-a.x,gate.z-a.z)>1.55)
  for(let i=0;i<60;i++){
    g.elapsed+=1/60
    assert.equal(defenseGoal(ai,a),gate)
  }
})

check('the squad can rappel onto each open terrace and physically break its barricade',assert=>{
  const g=new Game('siege',{site:7,side:1})
  const ropes=g.map.ropes.filter(t=>t.terrace)
  assert.equal(ropes.length,4)
  for(const i of ropes.keys()){
    g.round=0;g.nextSite=7
    g.newRound()
    const a=g.actors[8],t=g.map.ropes.filter(p=>p.terrace)[i]
    g.phase='live';g.time=215;g.checkVictory=()=>{}
    g.recon=[]
    for(const b of g.actors)if(b!==a)b.alive=false
    Object.assign(a,{x:t.x+t.nx,z:t.z+t.nz,y:0,role:3})
    g.siegeAI.orders(a)
    a.order.tasks=[{action:'terrace',p:t,timeout:35,radius:1.07}]
    let climbed=false,landed=false,opened=false
    const doors=g.map.doors.filter(d=>d.exterior&&d.y===t.top)
    for(let f=0;f<1800&&!opened;f++){
      g.tick(1/60)
      climbed||=a.rope===t
      landed||=!a.rope&&Math.abs(a.y-t.top)<.001
      opened=doors.some(d=>d.panel.removed===d.panel.cells.length)
    }
    assert.ok(climbed&&landed&&opened,'rope at '+t.x+', '+t.z)
  }
})

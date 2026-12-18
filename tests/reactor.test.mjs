import {check} from './checks.mjs'
import {Game} from '../dist/sim.js'
import {BALANCE} from '../dist/balance.js'
import {reactor} from '../dist/reactor.js'
import {planCrossing} from '../dist/reactor-ai.js'
import {downtown} from '../dist/layout.js'
import {distance} from '../dist/navigation.js'

check('Reactor is a separate 16-player arena with connected supplies and protected spawns',assert=>{
  const g=new Game('dm',{variant:1})
  assert.equal(g.map,reactor)
  assert.equal(new Game('dm').map,downtown)
  assert.equal(g.actors.length,16)
  assert.ok(g.spawns.length>=40)
  const points=[...g.spawns,...g.pickups,...g.portals]
  for(const p of points){
    assert.ok(g.nav.canStand(p,.49))
    assert.ok(g.nav.route(g.player,p).length)
    assert.equal(g.ground(p.x,p.z,.22),0)
  }
  // Supply triggers are planar, so none may be reached from a bridge,
  // platform or the far side of a wall.
  for(const p of g.pickups)for(const b of g.surfaces){
    const dx=Math.max(0,b.x0-p.x,p.x-b.x1),dz=Math.max(0,b.z0-p.z,p.z-b.z1)
    assert.ok(Math.hypot(dx,dz)>BALANCE.dm.pickupRadius)
  }
  for(const a of g.actors)for(const b of g.actors)if(a!==b)assert.ok(distance(a,b)>5.99)
  for(const type of ['ammo','health'])assert.equal(g.pickups.filter(p=>p.type===type).length,6)
})

check('Each bridge can be reached from both ends and only occludes shots through the deck',assert=>{
  const g=new Game('dm',{variant:1}),p=g.player
  g.actors=[p]
  for(const b of reactor.archways){
    const alongZ=b.d>b.w
    const unit=alongZ?{x:0,z:1}:{x:1,z:0}
    assert.equal(g.ground(b.x,b.z,.22),0)
    assert.equal(g.ground(b.x,b.z,b.h),3.2)
    assert.equal(g.spatial.cast({...b,y:1.55},0,1,0,4).mat,'metal')
    assert.equal(g.spatial.cast({...b,y:1.55},unit.z,0,unit.x,2),null)
    for(const side of [-1,1]){
      const facing=alongZ?(side===1?0:Math.PI):side*Math.PI/2
      for(const [offset,height] of [[10.5,0],[7.95,1.6]]){
        Object.assign(p,{x:b.x+side*unit.x*offset,z:b.z+side*unit.z*offset,
          y:height,yaw:facing,airborne:false,vault:null,vy:0})
        assert.ok(g.jump(p))
        assert.ok(p.vault)
        assert.equal(p.vault.endY,height+1.6)
        g.tick(1)
        assert.equal(p.y,height+1.6)
      }
    }
  }
})

check('A trip in either direction clears the gate and preserves the cooldown',assert=>{
  const g=new Game('dm',{variant:1}),p=g.player
  g.actors=[p]
  for(let i=0;i<2;i++){
    const a=reactor.portals[i],b=reactor.portals[1-i]
    Object.assign(p,{x:a.x,z:a.z,portalCooldown:0})
    g.tick(.01)
    assert.ok(g.nav.canStand(p))
    assert.ok(Math.abs(distance(p,b)-1.68)<1e-5)
    assert.equal(p.yaw,b.yaw)
    assert.ok(p.portalCooldown>0)
  }
})

check('Reactor bots rotate and respawn without leaving the shell or changing map',assert=>{
  const g=new Game('dm',{variant:1})
  g.tick(40)
  assert.ok(g.actors.reduce((n,a)=>n+a.kills,0)>10)
  assert.ok(g.actors.filter(a=>a.life>1).length>4)
  for(const a of g.actors){
    assert.ok(Math.abs(a.x)<30&&Math.abs(a.z)<28)
    assert.ok(Number.isFinite(a.yaw+a.pitch))
  }
  g.newRound()
  assert.equal(g.map,reactor)
})

check('Bots mount and cross either deck in both directions using two standard vaults',assert=>{
  for(const path of reactor.crossings){
    const g=new Game('dm',{variant:1}),[p,a]=g.actors
    g.actors=[p,a]
    p.protection=45
    Object.assign(a,path.entry,{yaw:Math.PI*.265})
    a.destination=planCrossing(g,a)
    assert.equal(a.destination,path.entry)
    let deck=false
    for(let i=0;i<600&&a.crossing;i++){
      g.tick(1/60)
      if(distance(a,reactor.archways[path.bridge])<.6&&Math.abs(a.y-3.2)<.01)deck=true
    }
    assert.ok(deck)
    assert.equal(g.events.filter(e=>e.type==='vault'&&e.id===a.id).length,2)
    assert.ok(distance(a,path.exit)<.4)
    assert.equal(a.y,0)
    assert.equal(a.crossing,null)
    assert.equal(planCrossing(g,a),null)
  }
})

check('An exposed opponent below each deck can draw fire without sending the bot over the side',assert=>{
  for(const [index,opponent] of [[0,{x:2,z:-4}],[2,{x:5,z:14}]]){
    const g=new Game('dm',{variant:1}),[p,a]=g.actors
    g.actors=[p,a]
    p.protection=3
    Object.assign(p,opponent)
    Object.assign(a,reactor.crossings[index].entry,{yaw:Math.PI*.265})
    a.destination=planCrossing(g,a)
    g.tick(5.5)
    assert.ok(g.events.some(e=>e.type==='shot'&&e.id===a.id&&e.y>4.7))
    assert.equal(a.y,3.2)
    assert.equal(a.crossing?.stage,2)
  }
})

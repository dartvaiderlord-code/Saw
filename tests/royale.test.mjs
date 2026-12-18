import {check} from './checks.mjs'
import {aim} from './aim.mjs'
import {Game} from '../dist/sim.js'
import {BALANCE as B,weapons} from '../dist/balance.js'
import {Spatial} from '../dist/spatial.js'
import {distance} from '../dist/navigation.js'

function land(g,a=g.player,x=0,z=0){
  Object.assign(a,{x,z,y:g.map.ground(x,z),flight:null,airborne:false,vy:0,speed:0,yaw:0,pitch:0})
  return a
}
function quiet(){
  const g=new Game('br')
  g.botAI=()=>({})
  land(g)
  g.events=[]
  return g
}

check('island starts with 64 independent lives, 11 weapon types and nested circles',assert=>{
  const g=new Game('br')
  assert.equal(g.phase,'br')
  assert.equal(g.aliveCount,64)
  assert.equal(g.actors.length,64)
  assert.equal(new Set(g.actors.map(a=>a.name)).size,64)
  assert.ok(g.actors.every(a=>a.alive&&a.flight==='plane'&&a.weapon===0&&a.bag.slots.length===1))
  assert.equal(g.select(8),false)
  assert.ok(g.loot.items.length>300&&g.vehicles.length>12)
  assert.equal(weapons.length,11)
  const z=g.zone
  for(let i=0;i<B.br.circles.length;i++){
    const [r,wait,shrink]=B.br.circles[i]
    assert.equal(z.phase,i+1)
    assert.equal(z.nextR,r)
    assert.ok(distance(z,{x:z.nextX,z:z.nextZ})+r<=z.r+.001)
    const start=z.r
    g.royale.tick(wait)
    assert.ok(z.shrinking)
    g.royale.tick(shrink*.5)
    assert.ok(Math.abs(z.r-(start+r)*.5)<.01)
    g.royale.tick(shrink*.5)
  }
  assert.equal(z.r,0)
})

check('plane exit, freefall, canopy and landing use the terrain and block aerial shooting',assert=>{
  const g=new Game('br'),p=g.player
  g.tick(4,{fire:true})
  const z=p.z
  assert.ok(z<940&&z===g.plane.z)
  assert.ok(g.jump())
  assert.equal(p.flight,'freefall')
  g.tick(1.6,{right:1,fire:true})
  assert.ok(p.x>8&&p.vy<-28)
  assert.ok(g.jump())
  assert.equal(p.flight,'chute')
  g.tick(1)
  assert.ok(p.vy<0&&p.vy>-8)
  for(let i=0;i<180&&p.flight;i++)g.tick(.5)
  assert.equal(p.flight,null)
  assert.equal(p.airborne,false)
  assert.ok(Math.abs(p.y-g.ground(p.x,p.z))<.04)
  assert.ok(!g.events.some(e=>e.id===0&&e.type==='shot'))
  for(const type of ['jump','land','chute'])assert.ok(g.events.some(e=>e.id===0&&e.type===type))
})

check('BR selection shares caliber between guns and keeps chambered ammo separate',assert=>{
  const g=quiet(),a=g.player
  assert.ok(!g.select(5))
  const pile=g.loot.spawn(a,[{kind:'weapon',gun:3,loaded:55},{kind:'weapon',gun:5,loaded:0},{kind:'ammo',cal:'762',qty:40}])
  for(const i of [...pile.items])assert.ok(g.loot.take(a,pile,i))
  assert.ok(g.select(5))
  assert.equal(a.ammo,0)
  assert.equal(a.reserve,40)
  assert.ok(g.reload())
  g.tick(weapons[5].reload+.01)
  assert.equal(a.ammo,30)
  assert.equal(a.reserve,10)
  assert.ok(g.select(3))
  assert.equal(a.ammo,55)
  assert.equal(a.reserve,10)
  assert.equal(a.bag.ammo['762'],10)
})

check('armor absorbs bullets, healing cancels on fire, zone bypasses armor and leaves a cache',assert=>{
  const g=quiet(),p=g.player
  const attacker=land(g,g.actors[1],0,-4)
  Object.assign(p.bag,{vest:2,vestHP:117,med:1})
  g.wound(attacker,p,'body',p)
  assert.ok(p.hp>72&&p.hp<100&&p.bag.vestHP<117)
  assert.ok(g.loot.heal())
  g.tick(.03,{fire:true})
  assert.equal(p.healing,null)
  assert.equal(p.bag.med,1)
  const armor=p.bag.vestHP
  p.hp=1;g.zone.r=.001;g.zone.x=300
  g.tick(1.1)
  assert.equal(p.bag.vestHP,armor)
  assert.equal(g.phase,'end')
  assert.equal(p.kills,0)
  assert.equal(g.place,64)
  assert.equal(g.aliveCount,63)
  assert.ok(g.events.some(e=>e.type==='kill'&&e.cause==='zone'&&e.target===0))
  assert.ok(g.loot.items.some(i=>i.biome==='cache'))
  g.tick(9)
  assert.ok(!p.alive&&g.phase==='end')
})

check('BR victory is awarded to the last surviving actor and terminates subsequent action',assert=>{
  const g=quiet(),p=g.player
  for(const a of g.actors.slice(1))g.wound(p,a,'body',a,{damage:120})
  assert.equal(g.aliveCount,1)
  assert.equal(g.winner,0)
  assert.equal(g.place,1)
  assert.equal(g.phase,'end')
  assert.equal(g.events.filter(e=>e.type==='end').length,1)
  assert.equal(p.kills,63)
})

check('a moving car turns, brakes, disallows gunfire and releases its driver onto clear terrain',assert=>{
  const g=quiet(),p=g.player,v=g.vehicles[0]
  land(g,p,v.x+1.6,v.z)
  assert.equal(g.nearVehicle(),v)
  assert.ok(g.enterVehicle())
  g.tick(1,{forward:1,fire:true})
  assert.equal(v.driver,p)
  assert.ok(v.speed>5)
  assert.ok(!g.events.some(e=>e.type==='shot'&&e.id===0))
  const yaw=v.yaw
  g.tick(.32,{forward:1,right:1})
  assert.ok(v.yaw<yaw)
  const speed=v.speed
  g.tick(.28,{walk:true})
  assert.ok(Math.abs(v.speed)<speed)
  assert.ok(g.enterVehicle())
  assert.equal(p.vehicle,null)
  assert.equal(v.driver,null)
  assert.ok(Math.abs(p.y-g.map.ground(p.x,p.z))<.001)
})

check('material and thickness determine penetration, damage falls after transit',assert=>{
  function damage(mat,depth){
    const g=new Game('range')
    const p=g.player,victim=g.actors[1]
    Object.assign(p,aim(p,victim,'body'))
    const wall={x0:-1,x1:1,z0:3,z1:3+depth,low:0,h:3,mat}
    g.spatial=new Spatial(g.map,[...g.surfaces,wall])
    g.tick(.01,{fire:true})
    const through=g.events.filter(e=>e.type==='penetration')
    if(through.length){
      assert.ok(Math.abs(through[0].tz-3)<.001)
      assert.ok(Math.abs(through[0].z-(3+depth))<.001)
      assert.ok(through[0].remaining<1)
    }
    return victim.damage.body
  }
  const thin=damage('wood',.05)
  assert.ok(thin>0&&thin<weapons[0].body)
  assert.ok(damage('wood',.12)<thin)
  assert.equal(damage('metal',.12),0)
  assert.equal(damage('concrete',.12),0)
  assert.equal(damage('wood',1.22),0)
})

check('RPG has a moving projectile, delayed blast and a single direct elimination',assert=>{
  const g=new Game('range'),p=g.player,v=g.actors[1]
  assert.ok(g.select(9))
  Object.assign(p,aim(p,v,'body'))
  g.tick(.01,{fire:true})
  assert.equal(p.ammo,0)
  assert.equal(g.rockets.length,1)
  assert.ok(g.rockets[0].z<p.z)
  assert.ok(v.alive)
  g.tick(.12)
  assert.equal(g.rockets.length,0)
  assert.equal(g.events.filter(e=>e.type==='explode'&&e.weapon===9).length,1)
  assert.equal(g.events.filter(e=>e.type==='kill'&&e.target===v.id).length,1)
  assert.equal(p.hp,100)
  assert.ok(g.actors[2].hp<100)
})

check('a grounded player can sprint, jump and vault a crate in training',assert=>{
  const g=new Game('range'),p=g.player
  g.tick(.12,{sprint:true,forward:1})
  assert.ok(p.sprint&&p.speed>6)
  assert.ok(g.jump())
  g.tick(.21)
  assert.ok(p.y>.5&&p.airborne)
  g.tick(.7)
  assert.ok(!p.airborne&&p.y===0)
  Object.assign(p,{x:10,z:7.25,yaw:0})
  assert.ok(g.jump())
  assert.ok(p.vault)
  g.tick(.39)
  assert.ok(p.y>1.24&&p.vault)
  g.tick(.61)
  assert.ok(!p.vault)
  assert.ok(p.z<5.3&&p.y===0)
})

check('bots steer around parked vehicles outside the static navigation raster',assert=>{
  const g=quiet(),a=land(g,g.actors[3],-2,0),v=g.vehicles[0]
  Object.assign(v,{x:0,z:0,y:a.y,yaw:0})
  const heading=-Math.PI*.5
  const turn=g.royale.steer(a,heading,true)
  assert.ok(Math.abs(turn-heading)>1)
  v.x=10
  assert.equal(g.royale.steer(a,heading,true),heading)
})

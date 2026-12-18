import {Game} from '../dist/sim.js'
import {activate} from '../dist/devices.js'
import {reconHit,tickRecon} from '../dist/recon.js'
import {check} from './checks.mjs'

function setup(side=0){
  const g=new Game('siege',{side})
  g.siegeAI.bot=()=>({})
  for(const a of g.actors)if(a!==g.player)a.human=true
  return g
}
const forward={forward:1}
function aim(g,a,d){
  const o=g.eye(a)
  a.yaw=Math.atan2(o.x-d.x,o.z-d.z)
  a.pitch=Math.atan2(d.y-o.y,Math.hypot(d.x-o.x,d.z-o.z))
}

check('Jump on the approach and drive under a 14 cm exterior barricade without moving the operator',assert=>{
  const g=setup(),a=g.player
  const {x,y,z,yaw,pitch}=a
  g.beginRecon()
  const d=g.recon[a.reconId]
  const door=g.map.doors.find(b=>b.x===0&&b.z===20&&b.y===0)
  assert(door.panel.exterior&&door.panel.cells.every(n=>n))
  assert.equal(door.panel.low,.14)
  const board=g.map.revision
  assert.equal(d.owner,a.id)
  assert.equal(g.reconView().kind,'drone')
  g.tick(1.95,forward)
  assert(d.z>26&&d.z<27)
  assert(g.action('Space'))
  assert(!g.action('Space'))
  g.tick(.4,forward)
  assert(d.y>1.3)
  g.tick(1.16,forward)
  assert(d.z<19&&d.z>16)
  assert.equal(d.y,.064)
  assert.equal(g.map.revision,board)
  g.look(.34,.18)
  assert.deepEqual([a.x,a.y,a.z,a.yaw,a.pitch],[x,y,z,yaw,pitch])
  assert(d.yaw>.25)
  g.tick(g.time)
  assert.equal(g.phase,'live')
  assert.equal(a.reconId,null)
  assert(g.action('Digit5'))
  assert.equal(g.reconView().id,d.id)
  assert.equal(d.alive,true)
})

check('Camera selection, bounded steering, magnification and replica state contain no circular refs',assert=>{
  const g=setup(1),a=g.player
  assert(g.action('Digit5'))
  const first=a.reconId
  assert.equal(g.reconView().kind,'camera')
  const n=g.recon.filter(d=>d.kind==='camera').length
  assert(n>=18)
  for(let j=0;j<n;j++){
    const d=g.reconView()
    const sphere=g.nearby(d.x,d.z).filter(b=>b.x0<d.x+.15&&b.x1>d.x-.15&&b.z0<d.z+.15&&b.z1>d.z-.15&&b.low<d.y+.16&&b.h>d.y-.16)
    assert.equal(sphere.length,0,d.name)
    g.look(.7,-.16)
    assert.notEqual(g.reconView().yaw,d.yaw)
    g.look(70,-10)
    assert(Math.abs(g.reconView().yaw-d.initialYaw)<=1.821)
    assert(g.reconView().pitch>=-1.35)
    assert(!g.action('Space'))
    assert(g.action('ArrowRight'))
  }
  assert.equal(a.reconId,first)
  g.tick(.02,{aim:true})
  assert.equal(g.reconView().fov,43)
  assert.deepEqual(JSON.parse(JSON.stringify(g.recon)),g.recon)
  assert(g.action('Digit5'))
  assert.equal(g.reconView(),null)
})

check('Active scans require line of sight and report a short-lived snapshot rather than tracking live positions',assert=>{
  const g=setup(),p=g.player,target=g.actors[5]
  g.action('Digit5')
  const d=g.recon[p.reconId]
  Object.assign(d,{x:-6.25,z:11.3,yaw:0,pitch:.2})
  Object.assign(target,{x:-6.25,z:8.7,y:0})
  g.tick(.02,{fire:true})
  assert.equal(target.markedUntil,0)
  g.tick(.5)
  target.z=10.59
  g.tick(.02,{fire:true})
  assert(target.markedUntil>g.clock)
  const lastX=target.lastSpot.x
  target.x+=2
  g.tick(.1)
  assert.equal(target.lastSpot.x,lastX)
  g.tick(2.3)
  assert(target.markedUntil<g.clock)
})

check('Defenders can shoot the controlled drone in preparation, removing the feed and keeping operators safe',assert=>{
  const g=setup(),a=g.player,b=g.actors[5]
  g.action('Digit5')
  const d=g.recon[a.reconId]
  Object.assign(d,{x:0,z:6})
  Object.assign(b,{x:0,y:0,z:8})
  aim(g,b,d)
  const origin=g.eye(b),line={x:d.x-origin.x,y:d.y-origin.y,z:d.z-origin.z}
  assert.equal(reconHit(g,origin,line,.3),null)
  assert.equal(reconHit(g,origin,line,1).recon,d)
  g.shoot(b,true)
  assert(!d.alive)
  assert.equal(a.reconId,null)
  assert(g.actors.every(a=>a.hp===100))
  assert(g.action('Digit5'))
  assert(g.reconView().readonly)
  assert.notEqual(g.reconView().id,d.id)
  const ally=g.reconView()
  g.look(1,1)
  assert.equal(g.reconView().yaw,ally.yaw)
  assert(!g.action('Space'))
})

check('Signal jammer blocks drone scans and jump. EMP suppresses jammer and nearby cameras for exactly ten seconds',assert=>{
  const g=setup(),p=g.player,attacker=g.actors[1],defender=g.actors[5]
  g.action('Digit5')
  const d=g.recon[p.reconId],cam=g.recon.find(d=>d.kind==='camera')
  Object.assign(d,{x:0,z:7,yaw:0,pitch:.2})
  Object.assign(defender,{x:0,y:0,z:4.8,yaw:Math.PI})
  assert(activate(g,defender))
  g.tick(defender.install.duration)
  g.tick(.1,{fire:true})
  assert(g.reconView().jammed)
  assert(!g.action('Space'))
  assert.equal(defender.markedUntil,0)
  g.phase='live'
  Object.assign(attacker,{x:0,y:0,z:8})
  assert(activate(g,attacker))
  g.tick(attacker.install.duration)
  assert.equal(cam.until,g.clock+10)
  g.events.length=0
  g.tick(.1)
  assert(!d.jammed)
  assert(cam.jammed)
  const until=cam.until
  g.tick(1.2)
  assert.equal(cam.until,until)
  g.tick(9)
  assert(!cam.jammed)
  assert(d.jammed)
})

check('Live cameras are destructible and unavailable feeds are skipped',assert=>{
  const g=setup(1)
  g.phase='live'
  g.action('Digit5')
  const cam=g.recon[g.player.reconId],shooter=g.actors[5]
  Object.assign(shooter,{x:cam.x+.26,z:cam.z-1.18,y:0})
  aim(g,shooter,cam)
  g.shoot(shooter,true)
  assert(!cam.alive)
  assert.equal(g.player.reconId,null)
  assert(g.action('Digit5'))
  assert.notEqual(g.reconView().id,cam.id)
})

check('Autonomous prep drones advance from each spawn using the navigation mesh and report clear sightings',assert=>{
  let marks=0
  for(let i=0;i<3;i++){
    const g=new Game('siege',{spawn:i,site:i})
    const drones=g.recon.filter(d=>d.kind==='drone'&&d.owner!==0)
    const old=drones.map(d=>({x:d.x,z:d.z}))
    for(let step=0;step<180;step++){
      g.elapsed+=1/15
      tickRecon(g,1/15)
    }
    const reach=drones.map((d,j)=>Math.hypot(d.x-old[j].x,d.z-old[j].z))
    assert(reach.filter(x=>x>6).length>=2)
    marks+=g.events.filter(t=>t.action==='scan'&&t.target!=null).length
  }
  assert(marks>0)
})

check('Simultaneous operators cannot steer a teammate’s rover or an occupied camera',assert=>{
  const roster=Array.from({length:10},()=>({human:true}))
  const g=new Game('siege',{roster}),[a,b,,,,x,y]=g.actors
  assert.notEqual(a.reconId,b.reconId)
  const d=g.reconView(b)
  g.action('ArrowRight',a)
  assert.equal(g.reconView(a).id,d.id)
  assert(g.reconView(a).readonly)
  g.tick(.2,{forward:1,fire:true})
  assert.equal(g.reconView(b).z,d.z)
  assert.equal(g.reconView(b).ready,0)
  assert(g.action('Digit5',x))
  assert(g.action('Digit5',y))
  assert.notEqual(x.reconId,y.reconId)
  g.action('ArrowLeft',y)
  assert.equal(x.reconId,y.reconId)
  assert(g.reconView(y).readonly)
  g.action('Digit5',x)
  assert(!g.reconView(y).readonly)
})

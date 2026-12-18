import {Game} from '../dist/sim.js'
import {activate,deviceHint,tickDevices,deviceHit,preview} from '../dist/devices.js'
import {check} from './checks.mjs'

function deploy(g,a,secondary=false){
  if(!activate(g,a,secondary))return false
  const n=secondary?'secondary':'charges',before=a[n],dt=a.install.duration
  g.elapsed+=dt
  tickDevices(g,dt)
  return a[n]===before-1
}

function setup(){
  const g=new Game('siege')
  g.phase='live'
  const team=g.actors.filter(t=>t.team===g.attack),defense=g.actors.filter(t=>t.team!==g.attack)
  const [thermal,emp,scan]=team,[jammer,trap,sensor]=defense
  const face=g.map.panels.find(p=>p.axis==='z'&&p.z===10&&p.low===0&&p.kind==='wall')
  const back=(a,x=face.x,z=8.95,y=0)=>Object.assign(a,{x,y,z,yaw:Math.PI,pitch:0})
  const front=(a,x=face.x,z=11.15,y=0)=>Object.assign(a,{x,y,z,yaw:0,pitch:0})
  for(const a of team)front(a,12,17)
  for(const a of defense)back(a,11,-16)
  const advance=seconds=>{g.elapsed+=seconds;tickDevices(g,seconds)}
  return {g,face,thermal,emp,scan,jammer,trap,sensor,front,back,advance}
}

check('Siege team kit order and charges, setup phase restrictions and loadout lock',assert=>{
  const g=new Game('siege')
  assert.deepEqual(g.actors.slice(0,3).map(a=>a.gadget),['thermal','emp','scan'])
  assert.deepEqual(g.actors.slice(5,8).map(a=>a.gadget),['jammer','trap','sensor'])
  assert(g.kit(1))
  assert(!g.gadget())
  assert.equal(g.player.charges,2)
  g.newRound()
  assert(g.kit(1))
  assert.equal(g.player.charges,3)
  Object.assign(g.player,{x:2,z:12,y:0,yaw:0})
  assert(g.gadget())
  assert.equal(g.player.charges,3)
  assert(!g.kit(0))
  g.elapsed+=g.player.install.duration
  tickDevices(g,.94)
  assert.equal(g.player.charges,2)
  assert(!g.kit(0))
  g.newRound()
  assert.equal(g.devices.length,0)
  assert.equal(g.player.secondary,2)
  assert.equal(g.player.usedDevice,false)
})

check('A defender can seal a wall. Thermal requires disabling the jammer. Light breach never cuts armour.',assert=>{
  const {g,face,thermal,emp,jammer,front,back,advance}=setup()
  back(jammer,face.x,8.35)
  assert.equal(deviceHint(g,jammer,true),'Укрепить стену')
  assert(deploy(g,jammer,true))
  assert(face.reinforced)
  assert.equal(jammer.secondary,1)
  assert(!activate(g,jammer))
  advance(1.45)
  assert(deploy(g,jammer))
  front(thermal)
  assert(!activate(g,thermal,true))
  assert(!activate(g,thermal))
  assert.equal(thermal.charges,2)
  assert.equal(thermal.secondary,2)
  front(emp,face.x,14)
  assert(deploy(g,emp))
  assert.equal(g.devices[0].until,g.clock+10)
  assert(deploy(g,thermal))
  assert(!activate(g,thermal))
  assert.equal(thermal.charges,1)
  assert.equal(thermal.secondary,2)
  front(thermal,face.x,15)
  const rev=g.map.revision
  advance(1.6)
  assert.equal(face.removed,0)
  advance(.2)
  assert(g.map.revision>rev)
  assert(face.removed>0)
  assert(!g.wall({x:face.x,y:1,z:11.5},{x:face.x,y:1,z:9}))
  assert.equal(thermal.hp,100)
  assert(jammer.hp<100)
  assert.equal(g.devices.length,0)
})

check('A raised hatch can be reinforced from below and shot charges cannot detonate',assert=>{
  const {g,thermal,jammer,front,advance}=setup()
  const p=g.map.panels.find(p=>p.kind==='hatch'&&p.x===0&&p.low<4)
  front(jammer,p.x,p.z)
  jammer.pitch=1.46
  assert(deploy(g,jammer,true))
  assert(p.reinforced)
  front(thermal,p.x,p.z,p.h)
  thermal.pitch=-1.46
  assert(!activate(g,thermal,true))
  assert(deploy(g,thermal))
  const d=g.devices[0],o={x:d.x,y:d.y+1.1,z:d.z},dir={x:0,y:-1,z:0}
  assert.equal(deviceHit(g,o,dir,.5),null)
  const hit=deviceHit(g,o,dir,1.2)
  assert.equal(hit.device,d)
  assert.equal(hit.ny,1)
  g.impact(jammer,{hit,at:d,dir,factor:1},0)
  assert.equal(g.devices.length,0)
  advance(2)
  assert.equal(p.removed,0)
  assert(p.reinforced)
})

check('A floor charge can open a vertical line of sight and its owner takes damage at close range',assert=>{
  const {g,thermal,front,advance}=setup()
  const p=g.map.panels.find(p=>p.kind==='floor')
  front(thermal,p.x,p.z,p.h)
  thermal.pitch=-1.46
  assert(deploy(g,thermal,true))
  advance(2)
  assert(p.removed>0)
  assert(thermal.hp<100)
  assert.equal(thermal.secondary,1)
  assert.equal(g.ground(p.x,p.z,p.h),0)
})

check('A moving defender outside a jammer is only marked at scan time, and EMP expires',assert=>{
  const {g,scan,emp,jammer,front,back,advance}=setup()
  front(scan,-5,15)
  front(emp,-5,16)
  back(jammer,-5,8.1)
  jammer.speed=2
  assert(deploy(g,jammer))
  assert(deploy(g,scan))
  assert.equal(jammer.lastSpot,null)
  advance(5.1)
  assert(deploy(g,emp))
  jammer.speed=2
  assert(deploy(g,scan))
  assert.equal(jammer.markedUntil,g.clock+3)
  assert.equal(jammer.lastSpot.x,-5)
  jammer.x=-1
  advance(.2)
  assert.equal(jammer.lastSpot.x,-5)
  advance(10)
  assert(g.devices[0].until<g.clock)
  assert(jammer.markedUntil<g.clock)
})

check('Motion detection requires movement, ignores prone and other floors, trap requires a clear path',assert=>{
  const {g,thermal,trap,sensor,face,front,back,advance}=setup()
  front(sensor,face.x+2,11.5)
  front(trap,face.x,11.5)
  assert(deploy(g,sensor))
  assert(deploy(g,trap))
  back(thermal,face.x,9.4,3.6)
  thermal.speed=2
  advance(.1);advance(.8)
  assert.equal(thermal.markedUntil,0)
  back(thermal,face.x,9.4)
  thermal.stance='prone'
  advance(.1)
  assert.equal(thermal.markedUntil,0)
  assert.equal(thermal.hp,100)
  thermal.stance='stand'
  advance(.1)
  assert(thermal.markedUntil>g.clock)
  assert.equal(thermal.hp,100)
  front(thermal,face.x,10.96)
  advance(.1)
  assert.equal(thermal.hp,55)
  assert.equal(g.devices.length,1)
  advance(.3)
  assert.equal(thermal.hp,55)
})

check('An occupied breach cannot be reinforced and a bot cannot use a panel across the map',assert=>{
  const {g,face,thermal,jammer,front,back}=setup()
  back(jammer)
  front(thermal,face.x,face.z)
  assert(!preview(g,jammer,true,face).ok)
  assert(!activate(g,jammer,true,face))
  assert.equal(jammer.secondary,2)
  front(thermal,face.x,18)
  assert(!activate(g,thermal,true,face))
  assert.equal(thermal.secondary,2)
})

check('Deploying a jammer during the thermal countdown pauses progress until an EMP',assert=>{
  const {g,face,thermal,emp,jammer,front,back,advance}=setup()
  back(jammer,face.x,8.35)
  assert(deploy(g,jammer,true))
  advance(1.5)
  front(thermal)
  assert(deploy(g,thermal))
  advance(.22)
  front(thermal,face.x,16)
  assert(deploy(g,jammer))
  advance(2)
  assert.equal(face.removed,0)
  assert(g.devices[0].paused)
  front(emp,face.x,14)
  assert(deploy(g,emp))
  advance(.7)
  assert.equal(face.removed,0)
  advance(.5)
  assert(face.removed>0)
})

check('Disabled devices do not float over broken hatches and detached charges fizzle',assert=>{
  const {g,face,thermal,emp,trap,front,advance}=setup()
  const hatch=g.map.panels.find(p=>p.kind==='hatch'&&p.x===0&&p.low<4)
  front(trap,hatch.x,hatch.z+1.14,hatch.h)
  assert(deploy(g,trap))
  front(emp,0,0)
  assert(deploy(g,emp))
  assert(g.devices[0].until>g.clock)
  assert(g.map.breach(g,hatch,null))
  advance(.02)
  assert.equal(g.devices.length,0)
  front(thermal)
  assert(deploy(g,thermal,true))
  assert(g.map.breach(g,face,null))
  advance(.02)
  assert.equal(g.devices.length,0)
  advance(2)
  assert.equal(thermal.hp,100)
})

function jobSetup(){
  const g=new Game('siege',{side:1}),a=g.player
  g.phase='live'
  g.siegeAI.bot=()=>({})
  const panel=g.map.panels.find(p=>p.kind==='wall'&&p.low===0&&p.axis==='z'&&p.z===10)
  Object.assign(a,{x:panel.x,y:0,z:11.51,yaw:0,pitch:0})
  return {g,a,panel}
}
check('Steel installation has three strokes and commits topology and inventory only at completion',assert=>{
  const {g,a,panel}=jobSetup(),rev=g.map.revision
  assert(g.action('KeyB'))
  const job=a.install
  assert.equal(job.panel,panel.id)
  assert.equal(job.duration,3.35)
  assert.deepEqual(JSON.parse(JSON.stringify(job)),job)
  g.tick(job.duration-.01)
  assert(a.install)
  assert(!panel.reinforced)
  assert.equal(g.map.revision,rev)
  assert.equal(a.secondary,2)
  assert.equal(g.events.filter(e=>e.type==='install'&&e.action==='driver').length,3)
  g.tick(.011)
  assert.equal(g.map.revision,rev+1)
  assert.equal(a.install,null)
  assert(panel.reinforced)
  assert.equal(a.secondary,1)
  assert(!g.action('KeyB'))
})

for(const reason of ['move','look away','hit','fire','switch gun','repeat key','change stance']){
  check('Steel installation aborts without consuming a panel on '+reason,assert=>{
    const {g,a,panel}=jobSetup()
    assert(g.action('KeyB'))
    g.tick(1.55)
    assert(a.install)
    const input={}
    switch(reason){
      case 'move':input.right=1;break
      case 'look away':g.look(.67,0);break
      case 'hit':g.wound(g.actors[6],a,'body',g.eye(a),{damage:7});break
      case 'fire':input.fire=true;break
      case 'switch gun':g.action('Digit2');break
      case 'repeat key':g.action('KeyB');break
      case 'change stance':g.action('KeyC');break
    }
    g.tick(.035,input)
    assert.equal(a.install,null)
    g.tick(2)
    assert.equal(a.secondary,2)
    assert.equal(a.usedDevice,false)
    assert(!panel.reinforced)
    assert.equal(g.events.filter(e=>e.type==='install'&&e.action==='cancel').length,1)
  })
}

check('Aiming down picks a floor position, placement can be cancelled and resuming requires a fresh action',assert=>{
  const {g,a}=jobSetup()
  a.pitch=-1.2
  assert(g.action('KeyG'))
  assert.equal(a.install.kind,'jammer')
  const expected=a.z-a.eyeHeight/Math.tan(-a.pitch)
  assert(Math.abs(a.install.point.z-expected)<.05)
  g.tick(.77)
  assert.equal(g.devices.length,0)
  g.tick(.01,{forward:1})
  assert(!a.install)
  assert.equal(a.charges,2)
  assert(g.action('KeyG'))
  g.tick(.4)
  assert.equal(g.devices.length,0)
  g.tick(.75)
  assert.equal(g.devices.length,1)
  assert.equal(g.devices[0].kind,'jammer')
  assert.equal(a.charges,1)
})

check('An ally cannot double-book a wall. A newly occupied gap invalidates the pending job.',assert=>{
  const {g,a,panel}=jobSetup(),b=g.actors[1]
  Object.assign(b,{x:panel.x+.84,y:0,z:11.51,yaw:0,pitch:0})
  assert(activate(g,a,true))
  assert(!activate(g,b,true,panel))
  b.z=panel.z
  g.elapsed+=4
  tickDevices(g,4)
  assert.equal(a.install,null)
  assert.equal(a.secondary,2)
  assert(!panel.reinforced)
})

check('A scanner detects movement behind cover, but not a static, prone or shielded contact',assert=>{
  for(const mode of ['standing','running','prone','reinforced']){
    const {g,face,scan,jammer,back,front}=setup()
    front(scan)
    back(jammer)
    if(mode==='reinforced')assert(g.map.reinforce(g,face))
    jammer.speed=mode==='standing'?0:2.65
    jammer.stance=mode==='prone'?'prone':'stand'
    assert(deploy(g,scan))
    assert.equal(jammer.markedUntil>g.clock,mode==='running',mode)
  }
})

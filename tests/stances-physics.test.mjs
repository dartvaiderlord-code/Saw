import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import * as T from '../dist/lib/three.module.min.js'
import {Game} from '../dist/sim.js'
import {createActors} from '../dist/actors.js'
import {proneFit} from '../dist/prone.js'
import {rayBody} from '../dist/hitboxes.js'
import {installTime} from '../dist/devices.js'

const wall=(z=.342)=>({x0:-10,x1:10,z0:z,z1:z+.15,low:0,h:3.4})
const slab=h=>({x0:-10,x1:10,z0:-10,z1:10,low:h-.18,h})
const place=(a,y=0,stance='stand')=>Object.assign(a,{x:0,y,z:0,yaw:0,pitch:0,speed:0,vy:0,weapon:5,
  alive:true,disabled:false,reconId:null,rope:null,lean:0,install:null,flight:null,vehicle:null,lost:{la:false,ra:false,ll:false,rl:false},
  stance,eyeHeight:stance==='stand'?1.6:stance==='crouch'?1.06:.43})

test('prone remains available against a wall, moving the limbs and their hit zones together',()=>{
  const g=new Game('siege'),a=place(g.player)
  g.phase='live'
  g.nearby=()=>[wall()]
  assert(g.stance(a,'prone'))
  const fit=proneFit(a)
  assert(fit&&Math.abs(fit.angle)>1)
  assert.equal(a.eyeHeight,.43)
  const shot=(x,z)=>rayBody({x,y:2,z},{x:0,y:-1,z:0},a,4)
  assert.equal(shot(0,0).zone,'head')
  assert.equal(shot(.18,1.311),null)
  for(const [zone,leg] of [['ll',fit.left],['rl',fit.right]]){
    const [x,,z]=leg.knee
    const position=new T.Vector3(x,0,z).applyAxisAngle(new T.Vector3(0,1,0),fit.angle)
    assert(position.z<.342)
    assert.equal(shot(position.x,position.z)?.zone,zone)
    a.lost[zone]=true
    assert.notEqual(shot(position.x,position.z)?.zone,zone)
    a.lost[zone]=false
  }
  for(let i=0;i<28;i++){
    a.yaw=i*.21
    g.move(a,.116,0,1/60)
    assert.equal(a.stance,'prone')
  }
  a.yaw=0
  g.nearby=()=>[]
  g.map.revision++
  assert.equal(proneFit(a),null)
})

async function setup(t,mode){
  const old=globalThis.ProgressEvent
  globalThis.ProgressEvent ||= class {}
  t.after(()=>{if(!old)delete globalThis.ProgressEvent})
  t.mock.method(globalThis,'fetch',async request=>new Response(await readFile(new URL(request.url))))
  t.mock.method(T.TextureLoader.prototype,'loadAsync',async()=>new T.Texture())
  const camera=new T.PerspectiveCamera(68,1.78,.04,150)
  camera.position.set(0,3,4)
  camera.lookAt(0,1.4,0)
  camera.updateMatrixWorld()
  const actors=await createActors(new T.Scene(),camera)
  t.after(()=>actors.dispose())
  const g=new Game(mode)
  g.map.revision=0
  g.cleanFx=g.gore=false
  g.phase='live'
  let boxes=[]
  g.nearby=()=>boxes
  g.ground=(x,z,y)=>Math.max(0,...boxes.filter(b=>x>=b.x0&&x<=b.x1&&z>=b.z0&&z<=b.z1&&b.h<=y).map(b=>b.h))
  g.wall=()=>null
  for(const a of g.actors)a.disabled=a.id>1
  place(g.player).z=4
  const a=g.actors[1]
  function frame(n=1,dt=1/60){
    while(n-->0){
      g.elapsed+=dt
      actors.update(g,dt,0,true)
      g.events.length=0
    }
    return actors.rigs[1]
  }
  function fall(dz,y=0,stance='stand'){
    g.map.revision++
    place(a,y,stance)
    frame()
    g.events.push({type:'hit',target:a.id,id:0,x:-.13,y:a.y+a.eyeHeight-.27,z:0,zone:'body',dx:0,dy:-.055,dz,weapon:5,damage:46})
    a.alive=false
    return frame().physics
  }
  return {actors,g,a,frame,fall,setBoxes(list){boxes=list;g.map.revision++}}
}

test('the articulated skeleton still follows impact, walls and a removable deck in match mode',async t=>{
  const {g,a,fall,frame,setBoxes}=await setup(t,'match')
  const first=fall(1)
  assert(first?.gun&&first.limbs.length===4)
  frame(18)
  assert(first.chest.at.z>first.pelvis.at.z)
  assert(first.legs.some(l=>Math.abs(l.middle.at.z-l.root.at.z)>.1))
  frame(192)
  assert(first.rest)
  for(const p of first.points)assert(p.at.y>=p.radius-1e-6&&Number.isFinite(p.at.length()))
  assert(first.gun.grip.at.distanceTo(first.pelvis.at)>.2)
  assert.equal(a.y,0)
  assert.equal(a.z,0)
  g.events.push({type:'explode',x:0,y:0,z:-.25,radius:5})
  frame(2)
  assert(!first.rest)
  assert(first.chest.v.y>0)
  const backward=fall(-1)
  frame(18)
  assert(backward.chest.at.z<backward.pelvis.at.z)

  setBoxes([wall(.52)])
  const corner=fall(1)
  frame(165)
  for(const p of corner.points)assert(p.at.z+p.radius<=.521)
  setBoxes([slab(3.6)])
  const drop=fall(1,3.6,'prone')
  frame(221)
  assert(drop.rest)
  assert(drop.pelvis.at.y>3.6)
  setBoxes([])
  frame(18)
  assert(drop.pelvis.at.y<3.6&&!drop.rest)
  frame(181)
  assert(drop.pelvis.at.y<.44)
  assert.equal(a.y,3.6)
  setBoxes(Array.from({length:6},(_,n)=>({...slab(1.08-.18*n),z0:n*.36-.26,z1:n*.36+.10,low:0})))
  const stairs=fall(1,1.08)
  frame(260)
  assert(stairs.head.at.y<stairs.pelvis.at.y)
  for(const pt of stairs.points)assert(pt.at.y>=pt.radius-1e-6)
})

for(const mode of ['range','dm','br'])test('articulated falls remain enabled in '+mode,async t=>{
  const {fall,frame}=await setup(t,mode)
  const rig=fall(1)
  assert(rig&&rig.limbs.length===4)
  frame(3)
  assert(rig.age>0)
})

test('With physics off Siege uses the authored fall and lands the weapon',async t=>{
  const {g,a,frame,fall,setBoxes}=await setup(t,'siege')
  g.graphics={siegeRagdoll:false}
  for(const stance of ['stand','crouch','prone']){
    setBoxes([slab(3.6)])
    assert.equal(fall(1,3.6,stance),null)
    const r=frame(16)
    assert(r.fall>0&&r.fall<1)
    assert.equal(r.physics,null)
    frame(60)
    assert.equal(r.fall,1)
    assert(r.still)
    const position=node=>node.getWorldPosition(new T.Vector3())
    const body=position(r.body),weapon=position(r.weapon)
    assert(body.y<3.94&&body.y>3.6)
    assert(r.weapon.visible)
    assert(weapon.y<3.72&&weapon.y>3.6)
    assert(weapon.distanceTo(body)>.3)
    g.events.push({type:'explode',x:0,y:3.7,z:0,radius:4})
    frame(90)
    assert.equal(r.physics,null)
    assert(position(r.body).equals(body))
    assert(position(r.weapon).equals(weapon))
    // A small opening or panel edit does not make the body move.
    setBoxes([{...slab(3.6),x0:.07},{...slab(3.6),x1:-.07}])
    frame(18)
    assert(position(r.body).distanceTo(body)<.001)
    assert(position(r.weapon).distanceTo(weapon)<.001)
    // Only losing actual support may lower the static pose.
    setBoxes([])
    frame(12)
    assert(r.base.position.y>0&&r.base.position.y<3.6)
    frame(90)
    assert(r.still)
    assert(r.base.position.equals(new T.Vector3(0,0,0)))
    assert.equal(a.y,3.6)
    assert.equal(r.physics,null)
  }
})

test('Siege keeps the landing fixed with physics disabled while running',async t=>{
  const {g,a,frame}=await setup(t,'siege')
  g.graphics={siegeRagdoll:false}
  place(a)
  frame()
  for(let i=0;i<9;i++){a.x+=.037;frame()}
  const x=a.x
  a.alive=false
  g.events.push({type:'hit',target:a.id,id:0,x,y:1,z:0,zone:'body',dx:1,dy:0,dz:0,cause:'explosion',weapon:5,damage:63},
    {type:'kill',target:a.id,id:0,zone:'body',weapon:5,cause:'explosion'})
  const r=frame(12)
  assert.equal(r.base.position.x,x)
  frame(80)
  assert.equal(r.physics,null)
  assert.equal(r.base.position.x,x)
  assert.equal(r.base.position.z,0)
})

test('Siege retains folded prone targets and timed tools after a pose reset',async t=>{
  const {g,a,frame,setBoxes}=await setup(t,'siege')
  setBoxes([wall()])
  place(a,0,'prone')
  const r=frame(17)
  assert.equal(r.physics,null)
  for(const id of ['ll','rl','lk','rk','lt','rt']){
    const pos=r.limbs[id].getWorldPosition(new T.Vector3())
    assert(pos.z<.342)
  }
  for(const [kind,duration] of Object.entries(installTime)){
    place(a)
    a.install={kind,duration,start:g.clock-duration*.51,normal:{x:0,y:0,z:1},point:{x:0,y:1.4,z:-.93}}
    frame()
    assert(r.item.visible&&!r.weapon.visible)
    assert(r.item.getWorldPosition(new T.Vector3()).toArray().every(Number.isFinite))
    a.install=null
    frame()
    assert(!r.item.visible&&r.weapon.visible)
  }
})

test('Siege enables physics by default, wakes a fallen operator over a broken floor and settles in the cellar',async t=>{
  const {g,a,frame,fall,setBoxes}=await setup(t,'siege')
  setBoxes([slab(0),slab(-3.6)])
  const p=fall(1)
  assert.ok(p)
  frame(280)
  assert.ok(p.rest)
  assert.ok(p.pelvis.at.y>0&&p.pelvis.at.y<.53)
  setBoxes([slab(-3.6)])
  frame(24)
  assert.ok(!p.rest&&p.pelvis.at.y<0)
  frame(290)
  assert.ok(p.rest)
  assert.ok(p.pelvis.at.y>-3.6&&p.pelvis.at.y<-3)
  assert.ok(p.points.every(pt=>pt.at.y>=-3.601+pt.radius))
  assert.equal(a.y,0)
  g.graphics={siegeRagdoll:false}
  assert.equal(frame().physics,p)
  assert.equal(fall(-1),null)
})

test('Stair treads support the body, including while walking down to the cellar',async t=>{
  const {g,a,frame,fall,setBoxes}=await setup(t,'siege')
  const steps=Array.from({length:18},(_,i)=>({...slab(-i*.2),z0:(i-8)*.4,z1:(i-7)*.4,low:-3.83}))
  setBoxes(steps)
  const p=fall(1,-1.4)
  frame(365)
  assert.ok(p.pelvis.at.y<-.4&&p.pelvis.at.y>-3.6)
  assert.equal(a.y,-1.4)
  for(const pt of p.points){
    const q=pt.at
    assert.ok(Number.isFinite(q.length()))
    for(const b of steps)assert.ok(q.z<=b.z0||q.z>=b.z1||q.y>=b.h-.002)
  }
})
test('A deliberate turn steps the two feet in succession while shifts and reversals stay finite',async t=>{
  const {a,frame}=await setup(t,'siege')
  place(a)
  const r=frame(10),stats=[]
  for(let i=0;i<100;i++){
    a.yaw=Math.min(Math.PI*.54,i*.065)
    frame()
    stats.push([r.footL.swingHeight,r.footR.swingHeight])
  }
  assert.ok(stats.some(([l,h])=>l>.68&&h<.18))
  assert.ok(stats.some(([l,h])=>h>.68&&l<.18))
  for(let i=0;i<95;i++){
    a.x+=i<40?.055:-.055
    frame()
    for(const id of ['ll','rl','lk','rk','lt','rt']){
      assert.ok(r.limbs[id].matrix.elements.every(Number.isFinite))
    }
  }
})

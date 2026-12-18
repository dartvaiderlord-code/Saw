import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../dist/lib/three.module.min.js'
import {Game} from '../dist/sim.js'
import {Wounds} from '../dist/wounds.js'
import {aim} from './aim.mjs'

function trial(zone,high=true) {
  const g=new Game('range')
  g.gore=true
  const scene=new T.Scene(),target=g.actors[1]
  function joint(parent,x,y,z){
    const o=new T.Group()
    o.position.set(x,y,z)
    parent.add(o)
    return o
  }
  const body=joint(scene,target.x,.82,target.z)
  const la=joint(body,.24,.55,0)
  const rig={body,limbs:{la,ll:joint(body,.13,0,0),rl:joint(body,-.13,0,0)},stumps:{la,head:joint(body,0,.71,0)}}
  const part=joint(scene,.32,1.3,0)
  joint(part,0,0,0)
  const actors={rigs:[null,rig],fragments:[{owner:target,zone:'la',pivot:part}]}
  g.select(2)
  Object.assign(g.player,aim(g.player,target,zone))
  g.shoot(g.player,false)
  const event=g.events.find(e=>e.type==='hit')
  assert.equal(event.zone,zone)
  const points=[]
  const fx={marks:{add(g,p){points.push([p.x,p.y,p.z])}},emit(){}}
  const wounds=new Wounds(scene,fx)
  wounds.hit(g,event,actors,high)
  const step=(dt=.016)=>wounds.update(g,dt,high)
  return {g,target,wounds,step,points,body,part,actors,event}
}

test('two sides of a severed joint bleed independently without extra damage',()=>{
  const {target,wounds,step,points,body,part}=trial('la')
  body.position.x+=.7
  part.position.x-=.4
  step()
  assert.ok(wounds.jets[0].trail[0].p.x>.5)
  assert.ok(wounds.jets.at(-1).trail[0].p.x<.2)
  for(let i=0;i<150;i++)step(.04)
  assert.ok(points.length>0)
  assert.ok(points.flat().every(Number.isFinite))
  assert.equal(wounds.jets.length,0)
  assert.equal(target.hp,30)
  assert.equal(target.damage.la,70)
})

for(const high of [true,false]){
  test('tissue buffers stay bounded during bursts and clear with gore off, high='+high,()=>{
    const {g,wounds,step,actors,event}=trial('body',high)
    for(let i=0;i<20;i++)wounds.hit(g,event,actors,high)
    assert.equal(wounds.coils.length,18)
    assert.equal(wounds.jets.length,36)
    assert.equal(wounds.parts.length,156)
    assert.equal(wounds.organs.list.length,72)
    assert(wounds.coils.some(q=>q.loose))
    assert(wounds.coils.some(q=>!q.loose))
    for(const dt of [.005,.038,.15,.042,.08,.149])step(dt)
    assert.equal(wounds.meat.count,156)
    assert.ok(wounds.meat.instanceMatrix.array.every(Number.isFinite))
    const {index,attributes,drawRange}=wounds.strands.geometry
    assert.ok(drawRange.count>0&&drawRange.count<=index.count)
    assert.ok(index.array.subarray(0,drawRange.count).every(i=>i<attributes.position.count))
    for(const attr of Object.values(attributes))assert.ok(attr.array.every(Number.isFinite))
    g.gore=false
    step()
    assert.equal(wounds.meat.count,0)
    assert.equal(drawRange.count,0)
    assert.equal(wounds.organs.list.length,0)
    assert.equal(wounds.coils.length+wounds.jets.length+wounds.parts.length,0)
  })
}
test('in-place target reset separates two lives of the same actor',()=>{
  const {g,step,wounds,target}=trial('body')
  step(.056)
  assert.ok(wounds.coils.length>0)
  g.resetTargets()
  assert.equal(g.actors[1],target)
  assert.equal(target.hp,100)
  step()
  assert.equal(wounds.meat.count,0)
  assert.equal(wounds.strands.mesh.visible,false)
  assert.equal(g.cleanFx,true)
})

test('no long abdominal strand remains attached to a body after the initial impact',()=>{
  for(const quality of [true,false]){
    const {wounds,step}=trial('body',quality)
    for(let i=0;i<16;i++)step(1/60)
    assert(wounds.coils.length>0)
    assert(wounds.coils.every(s=>s.loose))
  }
})

test('rotating neck emits independent drops without a connected trail at either detail level',()=>{
  for(const quality of [true,false]){
    const {wounds,step,body}=trial('head',quality)
    const [jet]=wounds.jets
    assert.equal(jet.zone,'head')
    wounds.organs.clear()
    const samples=[]
    wounds.fx.emit=(p,k,x,y,z)=>{if(k===2)samples.push([p.x,p.y,p.z,x,y,z])}
    for(let i=0;i<65;i++){body.rotation.x=i*.01;step(1/60)}
    assert.equal(jet.trail.length,0)
    assert.ok(samples.length>5&&samples.flat().every(Number.isFinite))
    assert.ok(samples.at(-1)[2]>samples[0][2]+.2)
    for(let i=0;i<120;i++)step(1/60)
    assert.equal(wounds.jets.length,0)
  }
})

test('disabling smoke and fragments keeps the source on the character and releases the detached emitter',()=>{
  const {g,wounds,step}=trial('la')
  assert.ok(wounds.jets.some(j=>j.detached))
  g.graphics={particleLife:0,fragmentLife:0}
  step()
  assert.ok(wounds.jets.length>0)
  assert.ok(!wounds.jets.some(j=>j.detached))
  g.gore=false
  step()
  assert.equal(wounds.jets.length,0)
})

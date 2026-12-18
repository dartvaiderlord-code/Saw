import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import * as T from '../dist/lib/three.module.min.js'
import {createActors} from '../dist/actors.js'
import {duplet,hingeBarrels,cartridgePose} from '../dist/duplet.js'
import {Game} from '../dist/sim.js'

test('Break action turns around its fixed pin, inserts only the cartridges available',()=>{
  const hinge=new T.Vector3(0,.028,-.168)
  const action=new T.Object3D(),shell=new T.Object3D()
  for(const step of [0,.12,.16,.22,.63,.855,.92,1]){
    hingeBarrels(action,step)
    action.updateMatrix()
    assert(hinge.clone().applyMatrix4(action.matrix).distanceTo(hinge)<1e-6)
    if(step===.63)assert(action.rotation.x<-.7)
    if(step===1)assert.equal(Math.abs(action.rotation.x),0)
  }
  const stage=(ammo,reserve,t)=>[-1,1].map(side=>{
    cartridgePose(shell,side,{ammo,reserve},t,0)
    return shell.visible
  })
  assert.deepEqual(stage(0,2,.22),[true,true])
  assert.deepEqual(stage(0,2,.26),[false,false])
  assert.deepEqual(stage(1,2,.26),[true,false])
  assert.deepEqual(stage(0,1,.62),[true,false])
  assert.deepEqual(stage(0,2,.62),[true,true])
})

test('First and third person rigs share timing, chamber count and switching',async t=>{
  const old=globalThis.ProgressEvent
  globalThis.ProgressEvent ||= class {}
  t.after(()=>{if(!old)delete globalThis.ProgressEvent})
  t.mock.method(globalThis,'fetch',async request=>new Response(await readFile(new URL(request.url))))
  t.mock.method(T.TextureLoader.prototype,'loadAsync',async()=>new T.Texture())
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(67,1.77,.06,185)
  camera.position.set(0,1.6,0)
  camera.updateMatrixWorld()
  const actors=await createActors(scene,camera)
  t.after(()=>actors.dispose())
  const g=new Game('siege')
  g.cleanFx=false
  g.phase='live'
  g.wall=()=>null
  g.recon.length=0
  const a=g.player,b=g.actors[1]
  for(const actor of g.actors)actor.disabled=actor!==a&&actor!==b
  for(const unit of [a,b])Object.assign(unit,{x:0,y:0,z:unit===a?0:-3,yaw:0,pitch:0,speed:0,
    weapon:10,primary:10,ammo:0,reserve:9,disabled:false,alive:true,install:null,reconId:null})
  const pair=await duplet()
  const breech=actors.weaponScene.getObjectByName('Breech10')
  const hulls=actors.weaponScene.children.find(o=>o.isInstancedMesh)
  const frame=(n=1)=>{
    for(let j=0;j<n;j++){
      g.elapsed+=1/60
      actors.update(g,1/60,0,true)
      g.events.length=0
    }
    actors.weaponScene.updateMatrixWorld()
    scene.updateMatrixWorld()
    for(const root of [actors.weaponScene,scene])root.traverseVisible(node=>{
      assert(node.matrixWorld.elements.every(Number.isFinite))
      if(node.isMesh)assert(node.geometry.attributes.position)
    })
  }
  frame(30)
  const remote=actors.rigs[b.id]
  assert(breech.visible)
  assert.equal(remote.weapon.geometry,pair.Field10)
  assert.equal(remote.mechanism.geometry,pair.Feed10)
  for(const phase of [.03,.2,.245,.31,.53,.69,.83,.96]){
    a.reloadTime=b.reloadTime=2.65
    a.reload=b.reload=2.65*(1-phase)
    frame()
    assert.equal(remote.mechanism.rotation.x,breech.rotation.x)
    assert.deepEqual(remote.pair.map(s=>s.visible),breech.children.map(s=>s.visible))
    if(phase===.245)assert.equal(hulls.count,2)
    if(phase===.53)assert.equal(breech.children.filter(s=>s.visible).length,2)
  }
  a.reload=b.reload=0
  a.weapon=b.weapon=4
  frame(20)
  assert(!breech.visible)
  a.reloadTime=.58
  a.reload=.25
  frame(5)
  const vm=breech.parent
  const loading=vm.children.find(o=>o.name==='Shell')
  assert(loading.visible)
  a.reload=0
  g.events.push({type:'shot',weapon:4,id:a.id})
  frame()
  assert(!loading.visible)
  assert(vm.getObjectByName('Pump').visible)
  a.weapon=b.weapon=10
  frame(19)
  assert(breech.visible)
  a.ammo=1
  g.events.push({type:'shot',weapon:10,id:a.id})
  frame()
  assert.equal(hulls.count,0)
})

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import * as T from '../dist/lib/three.module.min.js'
import {createActors} from '../dist/actors.js'
import {Burst} from '../dist/burst.js'
import {trace} from '../dist/fx-contact.js'
import {Game} from '../dist/sim.js'
import {aim} from './aim.mjs'

test('one shot fractures each GLB joint once, with a clean target on reset',async t=>{
  // Exercise the real packaged meshes and animation code without a renderer.
  // Only HTTP, image decoding and browser progress notifications need stubs.
  const old=globalThis.ProgressEvent
  globalThis.ProgressEvent ||= class {}
  t.after(()=>{if(!old)delete globalThis.ProgressEvent})
  t.mock.method(globalThis,'fetch',async request=>new Response(await readFile(new URL(request.url))))
  t.mock.method(T.TextureLoader.prototype,'loadAsync',async()=>new T.Texture())
  const camera=new T.PerspectiveCamera(67,1.77,.06,185)
  const scene=new T.Scene()
  const actors=await createActors(scene,camera)
  const g=new Game('range')
  g.select(2)
  function step(){
    g.tick(1/30)
    actors.update(g,1/30,0,true)
    const tears=g.events.filter(e=>e.type==='tear')
    g.events.length=0
    return tears
  }
  for(const gore of [true,false]){
    g.gore=gore
    for(const zone of ['body','head','la','rl']){
      g.resetTargets();step()
      assert.equal(actors.fragments.length,0)
      Object.assign(g.player,aim(g.player,g.actors[1],zone))
      g.shoot(g.player,false)
      const tears=step()
      const count=actors.fragments.length
      if(gore){
        assert(count>=2)
        assert(tears.length>=1)
        for(const e of tears){
          assert(e.node.isObject3D)
          assert([e.x,e.y,e.z,e.dx,e.dy,e.dz].every(Number.isFinite))
        }
      }else{
        assert.equal(count,0)
        assert.equal(tears.length,0)
      }
      for(let i=0;i<60;i++){
        assert.equal(step().length,0,'a single hit must not repeat on another animation frame')
        assert.equal(actors.fragments.length,count)
        for(const f of actors.fragments)assert(f.pivot.position.toArray().every(Number.isFinite))
      }
      assert.equal(g.actors[1].hp,zone.length===2?30:0)
    }
  }
  actors.dispose()
})

test('spray sheet budgets and reset remain independent of hit material',()=>{
  const burst=new Burst(new T.Scene())
  const g={gore:true}
  const hit={x:2,y:1,z:0,nx:1,ny:0,nz:0,hp:0}
  for(let i=0;i<30;i++)for(const mat of ['metal','body','wood','concrete'])burst.hit({...hit,mat},true)
  burst.update(g)
  assert.equal(burst.geometry.instanceCount,192)
  for(const a of burst.data)assert(a.array.every(Number.isFinite))
  g.gore=false
  burst.update(g)
  assert(burst.items.length>0&&burst.items.every(it=>it.kind!==0))
  burst.advance(.35)
  burst.update(g)
  assert(!burst.mesh.visible)
  assert.equal(burst.geometry.instanceCount,0)
})

test('particle grid keeps the same surface hits as the map ray test',()=>{
  let seed=5
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  for(const mode of ['match','range']){
    const g=new Game(mode)
    for(let i=0;i<3200;i++){
      const a={x:42*rand()-21,z:48*rand()-24,y:6*rand()}
      const b={x:a.x+rand()*2.6-1.3,z:a.z+rand()*2.6-1.3,y:a.y+rand()-.5}
      assert.deepEqual(trace(g,a,b),g.wall(a,b,1))
    }
  }
})

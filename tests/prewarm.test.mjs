import {test} from 'node:test'
import assert from 'node:assert/strict'
import {prewarm} from '../dist/prewarm.js'
import * as T from '../dist/lib/three.module.min.js'

function fixture(){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera()
  const light=new T.DirectionalLight()
  const part=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial(),3)
  part.count=0
  part.visible=false
  const rig={breach:new T.Mesh(),stumps:{head:new T.Mesh()}}
  const geometry={mesh:new T.Mesh()}
  const wounds={meat:new T.Mesh(),organs:{meshes:{heart:part}},strands:geometry}
  const fx={wounds,marks:geometry,burst:geometry,debris:{groups:[geometry]}}
  scene.add(light,part,rig.breach,rig.stumps.head,geometry.mesh,wounds.meat)
  const grade={base:{}},initial={}
  const passes=[]
  const renderer={
    target:initial,
    setRenderTarget(t){this.target=t},
    getRenderTarget(){return this.target},
    compile(node,c,lit){
      assert.equal(camera,c)
      passes.push({target:this.target,lit,node,meshes:[...node.children]})
    }
  }
  return {world:{scene,camera,actors:{rigs:[rig]},renderer,grade,fx},initial,passes,part,light}
}

test('Siege warmup matches graphics targets without changing gameplay objects',async()=>{
  const {world,part,passes,initial,light}=fixture()
  const oldChildren=[...world.scene.children]
  const {renderer,grade,scene}=world
  world.grade=null
  await prewarm(world)
  assert.equal(passes.length,1)
  assert.equal(passes[0].lit,scene)
  assert.equal(passes[0].target,null)
  assert.ok(passes[0].meshes.includes(part))
  assert.equal(renderer.target,initial)
  world.grade=grade
  for(let run=0;run<2;run++){
    const ready=prewarm(world)
    assert.equal(renderer.target,initial)
    await ready
    const shadow=passes.at(-1)
    assert.equal(shadow.target,grade.base)
    assert.equal(shadow.node.isInstancedMesh,true)
    assert.equal(shadow.node.material,part.customDepthMaterial)
    assert.deepEqual(shadow.lit.children,[light])
  }
  assert.equal(passes.length,5)
  assert.equal(passes[2].node.material,passes[4].node.material)
  assert.equal(part.visible,false)
  assert.equal(part.count,0)
  assert.deepEqual(scene.children,oldChildren)
  for(const child of oldChildren)assert.equal(child.parent,scene)
  let disposed=0
  part.customDepthMaterial.addEventListener('dispose',()=>disposed++)
  part.material.dispose()
  assert.equal(disposed,1)
})

test('Siege warmup releases bindings before parallel compilation finishes',async()=>{
  const {world,initial}=fixture()
  const {renderer}=world
  renderer.extensions={has:()=>true}
  let release
  const hold=new Promise(resolve=>{release=resolve})
  renderer.compileAsync=()=>hold
  const pending=prewarm(world)
  assert.equal(renderer.target,initial)
  release()
  await pending
  renderer.compileAsync=()=>{throw new Error('fixture failure')}
  await assert.rejects(prewarm(world),/fixture failure/)
  assert.equal(renderer.target,initial)
  await prewarm({})
})

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import * as T from '../dist/lib/three.module.min.js'
import {kitLight,updateKitLight} from '../dist/kit-light.js'
import {arsenal,gunMaterial,setGripShadows} from '../dist/arsenal.js'
import {createActors} from '../dist/actors.js'

test('Kit selects the correct room or street probe, climate and sun after a map change',()=>{
  const sun=new T.DirectionalLight(0xffcb82,2.1)
  sun.position.set(6,5,-2)
  const port={sun,actorField:new T.Data3DTexture(),lamps:new T.Data3DTexture()}
  const g={mode:'siege',variant:0}
  updateKitLight(g,port,true)
  assert.equal(kitLight.kitGrid.value,port.actorField)
  assert.equal(kitLight.kitGridType.value,2)
  assert.equal(kitLight.kitClimate.value,-1)
  assert.ok(kitLight.kitSun.value.distanceTo(sun.position.clone().normalize())<1.e-6)
  g.variant=2
  updateKitLight(g,port,true)
  assert.equal(kitLight.kitClimate.value,1)
  updateKitLight({mode:'dm',map:{reactor:true}},port,true)
  assert.equal(kitLight.kitClimate.value,0)
  updateKitLight({mode:'dm'},{lamps:port.lamps},true)
  assert.equal(kitLight.kitGrid.value,port.lamps)
  assert.equal(kitLight.kitGridType.value,1)
  updateKitLight({mode:'br'},port,false)
  assert.equal(kitLight.kitGrid.value,null)
  assert.equal(kitLight.kitGridType.value,0)
  assert.equal(kitLight.kitClimate.value,0)
})

test('Grip occluders follow mirrored poses and inactive hands leave the view',()=>{
  const vm=new T.Group(),left=new T.Group(),right=new T.Group()
  const mat=gunMaterial()
  const shader={...T.ShaderLib.standard,uniforms:{}}
  mat.onBeforeCompile(shader)
  const {palms,receiver}=shader.uniforms
  vm.scale.x=-1
  vm.updateMatrix()
  setGripShadows(vm,left,right,.63)
  assert.ok(palms.value[0].x>0)
  assert.ok(palms.value[1].x<0)
  assert.ok(receiver.value[1].z<receiver.value[0].z)
  left.visible=false
  setGripShadows(vm,left,right,.31)
  assert.ok(palms.value[0].z>3)
  mat.dispose()
})

test('All three watch pointers are tagged independently on both sleeve meshes',async t=>{
  const old=globalThis.ProgressEvent
  globalThis.ProgressEvent ||= class {}
  t.after(()=>{if(!old)delete globalThis.ProgressEvent})
  t.mock.method(globalThis,'fetch',async request=>new Response(await readFile(new URL(request.url))))
  t.mock.method(T.TextureLoader.prototype,'loadAsync',async()=>new T.Texture())
  const actors=await createActors(new T.Scene(),new T.PerspectiveCamera())
  t.after(()=>actors.dispose())
  const kit=await arsenal()
  for(const name of ['Left','Brace']){
    const {_paint:p}=kit[name].attributes
    const counts=[0,0,0]
    for(let i=0;i<p.count;i++){
      const tag=p.getY(i)
      if(tag>=2&&p.getX(i)!==7)counts[tag-2]++
    }
    assert.deepEqual(counts,[24,24,24],name)
  }
})

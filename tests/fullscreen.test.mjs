import {test} from 'node:test'
import assert from 'node:assert/strict'
import {World} from '../dist/world.js'
import {Grade} from '../dist/grading.js'
import * as T from '../dist/lib/three.module.min.js'

function fixture(){
  const target=()=>new T.WebGLRenderTarget(1,1)
  const grade=Object.assign(Object.create(Grade.prototype),{
    base:target(),light:target(),combined:target(),mist:target(),lensView:target(),
    uniforms:{px:{value:new T.Vector2()}}
  })
  const lens={hasSource:{},picture:{},screen:{value:new T.Vector2()}}
  return Object.assign(Object.create(World.prototype),{
    quality:false,software:true,scale:.64,options:{resolution:.7},
    renderer:{setSize(...args){this.args=args}},
    camera:new T.PerspectiveCamera(),actors:{lens},grade
  })
}

test('native fullscreen keeps every pixel, including the last unpaired AO sample',()=>{
  const scene=fixture()
  scene.native=true
  for(const [w,h] of [[1920,1080],[1919,783],[0,0],[3840,2160],[1291,807]]){
    Object.assign(globalThis,{innerWidth:w,innerHeight:h,devicePixelRatio:1.5})
    scene.resize()
    const width=w||1,height=h||1
    assert.deepEqual(scene.renderer.args,[width,height,false])
    assert.equal(scene.camera.aspect,width/height)
    for(const target of [scene.grade.base,scene.grade.combined])
      assert.deepEqual([target.width,target.height],[width,height])
    const {light,mist,uniforms}=scene.grade
    assert.deepEqual([light.width,light.height],[Math.ceil(width/2),Math.ceil(height/2)])
    assert.deepEqual([mist.width,mist.height],[Math.ceil(width/4),Math.ceil(height/4)])
    assert.deepEqual(uniforms.px.value.toArray(),[1/width,1/height])
    assert.deepEqual(scene.actors.lens.screen.value.toArray(),[1/width,1/height])
  }
})

test('browser scales world and postprocessing together, keeping the display aspect',()=>{
  const scene=fixture()
  Object.assign(globalThis,{innerWidth:1921,innerHeight:1081,devicePixelRatio:2})
  scene.resize()
  const [w,h]=scene.renderer.args
  assert(w>0&&h>0&&w*h<430000)
  assert.equal(scene.camera.aspect,1921/1081)
  assert.deepEqual([scene.grade.combined.width,scene.grade.combined.height],[w,h])
  assert.deepEqual(scene.grade.uniforms.px.value.toArray(),[1/w,1/h])
})

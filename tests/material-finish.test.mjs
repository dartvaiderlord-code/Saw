import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Layer } from '../dist/bastion-view.js'
import { MeshLambertMaterial, Group } from '../dist/lib/three.module.min.js'
import { radiance } from '../dist/bastion-light.js'

test('Split gable triangles have finite, opposed normals and untouched printed UVs',()=>{
  const shell=new Layer(),a=[-3,11,0],b=[3,11,0],c=[0,14,0]
  shell.quad(a,b,c,c,0xdd8855,19)
  shell.quad(c,c,b,a,0xdd8855,19)
  assert.equal(shell.n[2],1)
  assert.equal(shell.n[14],-1)
  shell.box(0,0,0,.7,1.3,1.7,0xaa3366,4,.731)
  const mat=new MeshLambertMaterial()
  mat.userData.edgeFinish=true
  const mesh=shell.draw(new Group(),mat)
  const {edgeMM,uv}=mesh.geometry.attributes
  assert.equal(edgeMM.count,32)
  assert.equal(edgeMM.getX(0),1) // non-box sentinel
  assert.deepEqual(Array.from(edgeMM.array.slice(32,40)),[0,1700,1300,0,1700,0,1300,0])
  assert.deepEqual(Array.from(uv.array.slice(0,8)),[0,0,1,0,1,1,0,1])
  mesh.geometry.dispose();mat.dispose()
})

test('Permanent walls attenuate probes while removable panels leave no baked occlusion',()=>{
  const light=[[-1.2,1.6,0,4.2,4.1,[1,.91,.77]]]
  function sample(kind){
    const t=radiance({blocks:kind?[{kind,x:0,z:0,w:.66,d:3,low:0,h:3}]:[]},light)
    const {width:w,height:h,data}=t.image
    const index=Math.floor(41.2*w/80)+w*(Math.floor(5.6*4)+h*96)
    const result=data[4*index]
    t.dispose()
    return result
  }
  const empty=sample()
  assert.ok(empty>0)
  assert.ok(sample('wall')<.82*empty)
  assert.equal(sample('panel'),empty)
})

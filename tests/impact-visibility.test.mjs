import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../dist/lib/three.module.min.js'
import {Effects} from '../dist/effects.js'
import {Game} from '../dist/sim.js'
import {graphics} from '../dist/preferences.js'
import {snapshot,restoreFrame} from '../dist/replica.js'

// CPU tests exercise the same shot, event and effect buffers as the renderer.
// No image assertions here. The texture atlas requires a drawing context.
function createFX(){
  const old=globalThis.document
  const pen=new Proxy(()=>{},{get(){return pen},apply(){return pen}})
  globalThis.document={createElement:()=>({getContext:()=>pen})}
  try{return new Effects(new T.Scene())}
  finally{if(old===undefined)delete globalThis.document;else globalThis.document=old}
}
const up={nx:0,ny:1,nz:0}

test('client blood setting is independent of host, smoke duration, graphics preset and mark timer',()=>{
  const seat=7,roster=Array.from({length:10},(_,id)=>({name:'Player '+id,human:!id||id===seat,kit:id%3}))
  const g=new Game('siege',{roster,site:0}),guest=new Game('siege',{roster,site:0})
  const fx=createFX(),cam=new T.PerspectiveCamera()
  const {x,y,z}=g.map.site
  g.phase='live';g.gore=false;guest.gore=true
  Object.assign(g.player,{x,y,z,protection:0})
  cam.position.set(x,y+1.6,z-3)
  g.wound(g.actors[seat],g.player,'body',{x,y:y+1,z},{dx:0,dy:0,dz:1,weapon:8,damage:100})
  restoreFrame(guest,JSON.parse(JSON.stringify(snapshot(g,{seat},g.events))),seat)
  assert.equal(guest.gore,true)
  const drops=()=>fx.pool.filter(p=>p.kind===2&&p.t>0).length
  for(const quality of [false,true]){
    let expected
    for(const particleLife of ['auto',0,-1]){
      fx.clear()
      guest.graphics=graphics({quality,graphics:{particleLife}})
      fx.frame(guest,cam,1/60,quality,720,null)
      expected??=drops()
      assert.ok(expected>0)
      assert.equal(drops(),expected)
      assert.ok(fx.burst.items.some(i=>!i.kind&&Number.isFinite(i.v.x+i.v.y+i.v.z)))
      assert.ok(fx.marks.next>=2)
      fx.motion(guest,1/60)
      assert.ok(drops()>0)
    }
  }
  fx.clear()
  guest.graphics=graphics({quality:true,graphics:{markLife:0,particleLife:0}})
  fx.frame(guest,cam,1/60,true,720,null)
  assert.equal(fx.marks.next,0)
  assert.ok(drops()>0)
  guest.gore=false
  fx.frame(guest,cam,1/60,true,720,null)
  assert.equal(drops(),0)
  assert.equal(fx.burst.items.filter(i=>!i.kind).length,0)
  assert.equal(fx.marks.uniforms.enabled.value,0)
})

test('floor marks cover every objective and track the exact breached cells',()=>{
  const g=new Game('siege'),m=createFX().marks
  g.gore=true;g.cleanFx=false
  m.update(g,0)
  const sites=g.map.sites
  for(const {x,y,z} of sites)m.add(g,{x,y:y+.001,z},up,14,1.12,.91)
  assert.equal(m.mesh.count,28)
  const p=g.map.panels.find(p=>p.kind==='floor'&&p.h===0)
  const tex=m.uniforms.support.value,start=m.panels.get(p).start
  const pixels=tex.image.data.subarray(start,start+p.cells.length)
  assert.ok(pixels.every(value=>value>0))
  const version=tex.version
  m.update(g,.01)
  assert.equal(tex.version,version)
  assert.ok(g.map.breach(g,p,p))
  m.update(g,.01)
  assert.ok(pixels.some(value=>!value)&&pixels.some(value=>value))
  assert.deepEqual(pixels,p.cells)
  m.update(new Game('range'),.01)
  assert.equal(m.uniforms.support.value,null)
})

test('barricading an opening again does not resurrect stains from the old boards',()=>{
  const g=new Game('siege'),m=createFX().marks
  g.cleanFx=false
  m.update(g,0)
  const p=g.map.panels.find(p=>p.kind==='door'&&p.exterior)
  const n={nx:0,ny:0,nz:0,['n'+p.axis]:1}
  m.add(g,{x:p.x,y:p.y,z:p.z},n,6,.36)
  assert.equal(m.mesh.count,1)
  assert.ok(g.map.breach(g,p,p))
  m.update(g,.01)
  assert.ok(g.map.barricade(g,p))
  m.update(g,.01)
  assert.ok(m.fields.getY(0)<m.uniforms.cutoff.value)
})

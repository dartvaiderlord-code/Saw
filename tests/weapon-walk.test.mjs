import test from 'node:test'
import assert from 'node:assert/strict'
import {Carry} from '../dist/carry-motion.js'
test('First person weapon settles on stop, with slower travel in quiet walk',()=>{
  const c=new Carry()
  const cycle=(speed,sprint=false)=>{
    for(let i=0;i<120;i++)c.walk(1/60,speed,sprint,.7)
    return c.hz
  }
  assert.ok(cycle(3.85)<1&&c.hz>.9)
  assert.ok(cycle(2.25)<.55&&c.hz>.5)
  assert.ok(cycle(4.7)<1.04&&c.hz>1)
  assert.ok(cycle(7.8,true)>1.9)
  assert.ok(cycle(0)<1e-6)
  c.reset()
  assert.equal(c.phase,0)
})
test('Weapon walking phase matches at 30, 60 and 144 Hz including acceleration',()=>{
  const run=fps=>{
    const c=new Carry()
    for(const v of [0,3.85,2.25,3.85,0])for(let i=0;i<fps;i++)c.walk(1/fps,v,false,.5)
    return c.phase
  }
  for(const fps of [30,60])assert.ok(Math.abs(run(fps)-run(144))<1e-9)
})

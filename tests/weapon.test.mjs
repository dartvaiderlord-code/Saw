import {check} from './checks.mjs'
import {match,reach,range,step,shoot} from './replay.mjs'
import {BALANCE as b} from '../dist/balance.js'

for(const [i,w] of b.weapons.entries()){
  check('weapon '+i+' fire rate and reserve',assert=>{
    const {g}=range()
    const p=g.player
    assert.ok(g.select(i))
    assert.equal(p.weapon,i)
    assert.equal(p.ammo,w.mag)
    assert.equal(g.reload(),false)
    const burst=Math.min(1,(w.mag-.5)*60/w.rpm)
    step(g,{fire:true},burst)
    const shots=g.events.filter(e=>e.type==='shot'&&e.id===0)
    assert.ok(Math.abs(shots.length-burst*w.rpm/60)<=1,'shots during burst '+shots.length)
    assert.equal(p.ammo,w.mag-shots.length)
    assert.ok(g.reload())
    step(g,{fire:!w.tube},w.reload*(w.tube?shots.length:1)-.1)
    assert.equal(p.ammo,w.mag-(w.tube?1:shots.length))
    step(g,{},.12)
    assert.equal(p.ammo,w.mag)
    assert.equal(p.reload,0)
    for(const shot of shots) {
      assert.equal(shot.weapon,i)
      assert.ok([shot.x,shot.y,shot.z,shot.tx,shot.ty,shot.tz].every(Number.isFinite))
    }
  })
}
check('changing weapons preserves rounds and cancels outstanding reload',assert=>{
  const {g}=range(), p=g.player
  step(g,{fire:true})
  const after=p.ammo
  assert.ok(g.reload())
  g.select(1)
  assert.equal(p.reload,0)
  g.select(0)
  assert.equal(p.ammo,after)
  g.resetTargets()
  assert.equal(p.ammo,b.weapons[0].mag)
})
check('switching between pistol and heavy rifle cannot skip rifle fire interval',assert=>{
  const g=match(false),p=g.player
  assert.ok(g.select(2))
  reach(g,{phase:'live'},20)
  step(g,{fire:true})
  const after=p.ammo
  assert.ok(g.select(0))
  assert.ok(g.select(2))
  step(g,{fire:true},.5)
  assert.equal(p.ammo,after)
  step(g,{fire:true},.85)
  assert.equal(p.ammo,after-1)
})
// Fire along three lanes in the training yard. The legs sit behind the
// impact face, while a head can still be hit over a low wall or low crate.
for(const [mat,x,z,from,low] of [
  ['concrete',6,2,7,true],
  ['metal',10,4,9,true],
  ['wood',-10,4,9,false]
]) check(mat+' cover stops shots and reports the impact material',assert=>{
  const {g,target}=range()
  Object.assign(target,{x,z})
  Object.assign(g.player,{x,z:from})
  const hit=shoot(g,target,'ll',2)
  assert.equal(hit?.target,null,JSON.stringify(hit))
  assert.equal(hit.mat,mat)
  assert.equal(target.hp,100)
  assert.ok([hit.x,hit.y,hit.z].every(Number.isFinite))
  assert.ok(hit.z>z && hit.z<from)
  const upper=shoot(g,target,'head',0)
  if (low) {
    assert.equal(upper.target,target.id)
    assert.equal(upper.zone,'head')
    assert.equal(target.hp,100-b.weapons[0].head)
  } else {
    assert.equal(upper.target,null)
    assert.equal(upper.mat,mat)
    assert.equal(target.hp,100)
  }
})

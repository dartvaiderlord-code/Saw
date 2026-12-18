import {check} from './checks.mjs'
import {range,shoot,step} from './replay.mjs'
const zones=['la','ra','ll','rl','head','body']
const cases=[
  {name:'two weak arm hits',zone:'la',shots:[0,0],total:36,hp:64,lost:false},
  {name:'two weak arm hits then medium',zone:'la',shots:[0,0,1],total:61,hp:39,lost:true},
  {name:'heavy arm hit',zone:'ra',shots:[2],total:70,hp:30,lost:true},
  {name:'heavy torso hit',zone:'body',shots:[2],total:100,hp:0,lost:false}
]
for (const {name,zone,shots,total,hp,lost} of cases) check(name,assert=>{
  const {g,target}=range()
  assert.equal(g.phase,'range')
  assert.equal(g.player.weapon,0)
  assert.equal(g.player.hp,100)
  assert.equal(target.hp,100)
  let hit
  for(const index of shots) {
    hit=shoot(g,target,zone,index)
    assert.equal(hit?.target,target.id,JSON.stringify(hit))
    assert.equal(hit.zone,zone)
    assert.equal(hit.hp,target.hp)
    assert.equal(hit.total,target.damage[zone])
  }
  assert.equal(target.hp,hp)
  assert.equal(target.alive,hp>0)
  assert.equal(target.damage[zone],total)
  for(const z of zones) if(z!==zone) assert.equal(target.damage[z],0)
  assert.equal(!!hit.lost,lost)
  assert.equal(!!target.lost[zone],lost)
  if (lost) {
    const miss=shoot(g,target,zone,0)
    assert.notEqual(miss?.target,target.id)
    assert.equal(target.hp,hp)
    assert.equal(target.damage[zone],total)
    g.resetTargets()
  }
  if(hp===0) {
    step(g,{},2)
    assert.equal(target.hp,0)
    step(g,{},4)
  }
  if(lost||hp===0) {
    const fresh=g.actors[target.id]
    assert.equal(fresh.hp,100)
    assert.equal(fresh.alive,true)
    assert.ok(zones.every(z=>!fresh.lost[z]&&!fresh.damage[z]))
  }
})

for (const zone of zones) check('single bullet picks only '+zone,assert=>{
  const {g,target}=range()
  const hit=shoot(g,target,zone,0)
  assert.equal(hit?.zone,zone,JSON.stringify(hit))
  assert.equal(hit?.mat,'body')
  assert.equal(hit?.damage,100-target.hp)
  assert.deepEqual(zones.filter(z=>target.damage[z]>0),[zone])
})

check('damage counters independent, arm hits can finish a target',assert=>{
  const {g,target}=range()
  shoot(g,target,'la',0)
  shoot(g,target,'ra',0)
  shoot(g,target,'ra',0)
  shoot(g,target,'ra',1)
  assert.equal(target.hp,21)
  assert.equal(target.damage.ra,61)
  assert.equal(target.damage.la,18)
  assert.ok(target.lost.ra&&!target.lost.la)
  shoot(g,target,'la',1)
  assert.equal(target.hp,0)
  assert.equal(target.alive,false)
  assert.ok(g.events.find(e=>e.type==='kill'&&e.target===target.id))
})

check('overlap between two zones still produces one hit',assert=>{
  const {g,target}=range()
  const hit=shoot(g,target,[0,1.495,-.1],0)
  assert.ok(['head','body'].includes(hit?.zone),JSON.stringify(hit))
  assert.equal(zones.filter(z=>target.damage[z]>0).length,1)
  assert.equal(100-target.hp,hit.damage)
})

check('all three weapons hit all six zones on each of three training dummies',assert=>{
  const {g}=range()
  for (const dummy of g.actors.filter(a=>a.dummy)) {
    for(const [weapon,base] of [
      [0,{head:64,body:28,la:18,ra:18,ll:20,rl:20}],
      [1,{head:100,body:36,la:25,ra:25,ll:27,rl:27}],
      [2,{head:135,body:100,la:70,ra:70,ll:70,rl:70}],
    ]) for(const zone of zones) {
      g.resetTargets()
      const target=g.actors[dummy.id]
      const hit=shoot(g,target,zone,weapon)
      const context=JSON.stringify({dummy:dummy.id,weapon,zone,hit})
      assert.equal(hit?.target,target.id,context)
      assert.equal(hit.zone,zone,context)
      assert.equal(hit.damage,base[zone],context)
      assert.equal(hit.total,base[zone],context)
      assert.equal(target.hp,Math.max(0,100-base[zone]),context)
      assert.equal(target.alive,target.hp>0,context)
      assert.equal(g.events.filter(e=>e.type==='kill').length,+!target.alive,context)
      assert.deepEqual(zones.filter(z=>target.damage[z]>0),[zone])
      assert.ok(g.actors.every(a=>a===target||a.hp===100))
    }
  }
})

for (const zone of ['ll','rl']) check('accumulated leg damage removes only '+zone+' and disables its hitbox',assert=>{
  const {g,target}=range()
  for(let i=1;i<=3;i++) {
    const hit=shoot(g,target,zone,0)
    assert.equal(hit.total,20*i)
    assert.equal(hit.hp,100-20*i)
    assert.equal(hit.lost,false)
  }
  const last=shoot(g,target,zone,0)
  assert.equal(last.total,80)
  assert.equal(last.hp,20)
  assert.equal(last.lost,true)
  const miss=shoot(g,target,zone,2)
  assert.notEqual(miss?.target,target.id)
  assert.equal(target.hp,20)
  const finish=shoot(g,target,zone==='ll'?'rl':'ll',0)
  assert.equal(finish.hp,0)
  assert.equal(finish.total,20)
  assert.equal(g.events.filter(e=>e.type==='kill').length,1)
})

check('collinear targets absorb a shot only once, an arm gap exposes the target behind it',assert=>{
  const {g,target}=range()
  const back=g.actors.find(a=>a.dummy&&a!==target)
  Object.assign(back,{x:target.x,z:target.z-1})
  const first=shoot(g,target,'ra',2)
  assert.equal(first.target,target.id)
  assert.equal(first.hp,30)
  assert.equal(back.hp,100)
  const next=shoot(g,target,'ra',0)
  assert.equal(next.target,back.id)
  assert.equal(next.zone,'ra')
  assert.equal(back.hp,82)
  assert.equal(target.hp,30)
})

import {check} from './checks.mjs'
import {Game} from '../dist/sim.js'
import {BALANCE,matchGuns,weapons} from '../dist/balance.js'
import {contents,stock} from '../dist/loot.js'
import {match,reach,range} from './replay.mjs'
import {aim} from './aim.mjs'

const pump=4,twin=10,insert=weapons[pump].reload
const shots=g=>g.events.filter(e=>e.type==='shot'&&e.id===0)
function armed(index,ammo,reserve){
  const g=match(false)
  g.select(index)
  reach(g,{phase:'live'},10)
  Object.assign(g.player,{ammo,reserve})
  g.events=[]
  return g
}

check('M870 credits exactly one shell per cycle and stops when the reserve runs out',assert=>{
  const g=armed(pump,0,3),p=g.player
  assert.ok(g.reload())
  for(let shell=1;shell<=3;shell++){
    g.tick(insert-.01)
    assert.equal(p.ammo,shell-1)
    assert.equal(p.reserve,4-shell)
    g.tick(.01)
    assert.equal(p.ammo,shell)
    assert.equal(p.reserve,3-shell)
  }
  assert.equal(p.reload,0)
  assert.equal(g.events.filter(e=>e.type==='reload'&&e.id===0).length,3)
  assert.equal(g.reload(),false)
})

check('M870 fires from a partial magazine without consuming the unfinished insertion',assert=>{
  const g=armed(pump,1,8),p=g.player
  assert.ok(g.reload())
  g.tick(2.42*insert)
  assert.deepEqual([p.ammo,p.reserve],[3,6])
  g.tick(.01,{fire:true})
  assert.deepEqual([p.ammo,p.reserve,p.reload],[2,6,0])
  assert.equal(shots(g).length,1)
  g.tick(1)
  assert.equal(shots(g).length,1)
  assert.deepEqual([p.ammo,p.reserve],[2,6])
})

check('a single trigger tap on an empty reload waits for exactly one complete shell',assert=>{
  const g=armed(pump,0,6),p=g.player
  assert.ok(g.reload())
  g.tick(.04,{fire:true})
  g.tick(insert-.05)
  assert.equal(shots(g).length,0)
  assert.equal(p.reserve,6)
  g.tick(.02)
  assert.equal(shots(g).length,1)
  assert.deepEqual([p.ammo,p.reserve,p.reload],[0,5,0])
  g.tick(1)
  assert.equal(shots(g).length,1)
  assert.ok(g.reload())
  g.tick(insert*.4,{fire:true})
  g.select(0)
  g.select(pump)
  g.tick(.4)
  g.reload()
  g.tick(insert+.02)
  assert.deepEqual([p.ammo,p.reserve],[1,4])
  assert.equal(shots(g).length,1)
})

check('interrupting a pump reload cannot skip the time needed to cycle the action',assert=>{
  const g=armed(pump,1,4),p=g.player
  g.tick(.01,{fire:true})
  assert.ok(g.reload())
  g.tick(.1,{fire:true})
  g.tick(insert)
  assert.deepEqual([p.ammo,p.reserve,p.reload],[1,3,0])
  assert.equal(shots(g).length,1)
  g.tick(60/weapons[pump].rpm-.1-insert+.01)
  assert.equal(shots(g).length,2)
  assert.equal(p.ammo,0)
})

check('Duplet fires its two barrels separately, breaks open and never interrupts to fire',assert=>{
  const w=weapons[twin],g=armed(twin,w.mag,3),p=g.player
  assert.ok(matchGuns.includes(twin))
  assert.equal(p.cash,BALANCE.money.start-w.price)
  g.tick(.01,{fire:true})
  assert.deepEqual([shots(g).length,p.ammo],[1,1])
  g.tick(.1,{fire:true})
  assert.equal(shots(g).length,1)
  g.tick(.15,{fire:true})
  assert.deepEqual([shots(g).length,p.ammo],[2,0])
  assert.ok(g.reload())
  g.tick(w.reload-.03,{fire:true})
  assert.deepEqual([p.ammo,p.reserve,shots(g).length],[0,3,2])
  g.tick(.04)
  assert.deepEqual([p.ammo,p.reserve,p.reload],[2,1,0])
  g.tick(.01,{fire:true})
  assert.ok(g.reload())
  g.tick(w.reload-.05,{fire:true})
  assert.equal(p.ammo,1)
  assert.equal(shots(g).length,3)
  g.tick(.06)
  assert.deepEqual([p.ammo,p.reserve,p.reload],[2,0,0])
})

check('Duplet shell traces ten pellets, applies one recoil impulse and does not duplicate kills',assert=>{
  const {g,target}=range(),p=g.player,w=weapons[twin]
  assert.ok(g.select(twin))
  assert.equal(w.pellets,10)
  assert.ok(w.cone>1.65*weapons[pump].cone)
  p.x=target.x;p.z=target.z+2.9
  Object.assign(p,aim(p,target,'body'))
  // Measure an unclipped volley, then restore normal health for the second shot.
  target.hp=1000
  g.tick(.01,{fire:true,aim:true})
  const hits=g.events.filter(e=>e.type==='hit'&&e.target===target.id)
  assert.equal(hits.length,10)
  assert.equal(new Set(hits.map(e=>e.pellet)).size,10)
  assert.ok(1000-target.hp>weapons[pump].body*weapons[pump].pellets)
  assert.deepEqual([p.recoil.n,p.ammo,shots(g).length],[1,1,1])
  g.tick(.95)
  target.hp=100
  Object.assign(p,aim(p,target,'head'))
  g.tick(.01,{fire:true,aim:true})
  assert.equal(g.events.filter(e=>e.type==='kill').length,1)
  assert.equal(g.events.filter(e=>e.rupture&&e.type==='hit').length,1)
  assert.equal(p.kills,1)
  assert.equal(target.deaths,1)
})

check('Duplet occurs mainly on farms, comes loaded and shares a finite 12 gauge reserve with the pump',assert=>{
  const {farm,village,city,military}=stock
  assert.ok(farm.w[twin]>village.w[twin]&&village.w[twin]>city.w[twin]&&city.w[twin]>military.w[twin])
  for(const s of Object.values(stock)){
    assert.equal(s.w.length,weapons.length)
    assert.equal(s.w.reduce((a,b)=>a+b),100)
  }
  const rolls=[0,0,.99],items=contents('farm',()=>rolls.shift()??.5)
  assert.deepEqual(items[0],{kind:'weapon',gun:twin,loaded:2})
  assert.equal(items[1].cal,'12g')
  const g=new Game('br'),p=g.player
  g.botAI=()=>({})
  Object.assign(p,{x:0,z:0,flight:null,airborne:false,y:g.map.ground(0,0)})
  const stash=[...items,{kind:'weapon',gun:pump,loaded:0}]
  const crate=g.loot.spawn(p,stash.slice())
  for(const item of stash)assert.ok(g.loot.take(p,crate,item))
  assert.ok(g.reload())
  g.tick(insert*1.4)
  assert.equal(p.ammo,1)
  assert.equal(p.bag.ammo['12g'],9)
  assert.ok(g.select(twin))
  assert.equal(p.reserve,9)
  g.tick(.01,{fire:true})
  assert.ok(g.reload())
  g.tick(weapons[twin].reload+.01)
  assert.deepEqual([p.ammo,p.reserve,p.bag.ammo['12g']],[2,8,8])
  g.select(pump)
  assert.deepEqual([p.ammo,p.reserve],[1,8])
})

check('bots select the double barrel for a nearby opponent and a rifle for a distant one',assert=>{
  const g=new Game('br'),a=g.actors[1]
  Object.assign(a,{flight:null,airborne:false,x:0,z:0,y:g.map.ground(0,0)})
  a.bag.slots=[0,1,twin]
  a.mags[twin].ammo=2
  a.mags[1].ammo=30
  g.select(1,a)
  g.chooseGun(a,{x:1,z:0})
  assert.equal(a.weapon,twin)
  g.elapsed+=1
  g.chooseGun(a,{x:30,z:0})
  assert.equal(a.weapon,1)
})

check('Duplet works on both Siege layouts and can splinter wood but cannot damage steel',assert=>{
  for(const variant of [0,1]){
    const g=new Game('siege',{variant})
    g.interactive=g.choosing=true
    assert.ok(g.arsenal(twin))
    assert.equal(g.player.weapon,twin)
    assert.equal(g.player.ammo,2)
    assert.equal(g.player.reserve,30)
    const p=g.map.panels.find(p=>p.kind==='wall')
    assert.ok(g.map.damage(g,{panel:p},p,twin))
    assert.ok(p.removed>1)
    assert.ok(g.map.reinforce(g,p))
    assert.equal(g.map.damage(g,{panel:p},p,twin),false)
    assert.equal(p.removed,0)
  }
})

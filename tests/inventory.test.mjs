import {check} from './checks.mjs'
import {Game} from '../dist/sim.js'
import {capacity,load} from '../dist/loot.js'

function setup(){
  const g=new Game('br'),a=g.player,l=g.loot
  const p=l.items[0]
  Object.assign(a,{x:p.x,y:p.y,z:p.z,flight:null,airborne:false})
  // Isolate transfers from the randomly generated contents and neighbouring caches.
  l.cells.clear()
  return {g,a,l}
}
const weapon=(gun,loaded)=>({kind:'weapon',gun,loaded})
const ammo=(cal,qty)=>({kind:'ammo',cal,qty})

check('collect sorts upgrades first, packs fitting supplies, never takes an incompatible stack or replaces a gun',assert=>{
  const {a,l}=setup()
  const pile=l.spawn(a,[weapon(5,19),weapon(8,3),ammo('762',110),ammo('556',20),{kind:'pack',tier:2}])
  assert.equal(l.collect(),4)
  assert.deepEqual(a.bag.slots,[0,5,8])
  assert.equal(a.bag.ammo['762'],110)
  assert.equal(a.bag.pack,2)
  assert.ok(load(a.bag)<=capacity(a.bag))
  assert.deepEqual(pile.items,[ammo('556',20)])
  const other=l.spawn(a,[weapon(1,30)])
  assert.equal(l.collect(),0)
  assert.deepEqual(other.items,[weapon(1,30)])
})

check('split stacks conserve rounds and medical supplies, rejecting invalid quantities',assert=>{
  const {a,l}=setup(),first=ammo('9mm',33),aid={kind:'med',qty:4}
  const pile=l.spawn(a,[first,aid])
  assert.ok(l.take(a,pile,first,17))
  assert.ok(l.take(a,pile,aid,3))
  assert.equal(a.reserve,17)
  assert.equal(first.qty,16)
  assert.equal(a.bag.med,3)
  assert.equal(aid.qty,1)
  for(const n of [0,-3,2.5,NaN]){
    assert.ok(!l.take(a,pile,first,n))
    assert.ok(!l.discard(a,'9mm',n))
  }
  assert.ok(l.discard(a,'9mm',9))
  assert.equal(a.reserve,8)
  assert.deepEqual(l.items.at(-1).items,[ammo('9mm',9)])
  assert.ok(l.discard(a,'med',2))
  assert.equal(a.bag.med,1)
  assert.deepEqual(l.items.at(-1).items,[{kind:'med',qty:2}])
})

check('unloading a nearby weapon leaves excess rounds inside it and respects line of sight',assert=>{
  const {a,l,g}=setup()
  const rifle=weapon(0,14),pile=l.spawn(a,[ammo('9mm',200),rifle])
  assert.ok(l.take(a,pile,pile.items[0]))
  const wall=g.wall
  g.wall=()=>({time:.25})
  assert.equal(l.strip(a,pile,rifle),0)
  g.wall=wall
  const before=a.ammo
  assert.equal(l.strip(a,pile,rifle),4)
  assert.equal(rifle.loaded,10)
  assert.equal(a.reserve,204)
  assert.equal(a.ammo,before)
  assert.equal(l.strip(a,pile,rifle),0)
})

check('dropping armour preserves wear, a full pack cannot be removed before emptying some supplies',assert=>{
  const {a,l}=setup()
  l.spawn(a,[{kind:'helmet',tier:2,hp:55},{kind:'pack',tier:3},ammo('9mm',260)])
  assert.equal(l.collect(),3)
  assert.ok(l.discard(a,'helmet'))
  assert.equal(a.bag.helmetHP,0)
  assert.equal(a.bag.helmet,0)
  assert.deepEqual(l.items.at(-1).items,[{kind:'helmet',tier:2,hp:55}])
  assert.ok(!l.discard(a,'pack'))
  assert.ok(l.discard(a,'9mm',100))
  assert.ok(l.discard(a,'pack'))
  assert.equal(capacity(a.bag),45)
  assert.ok(load(a.bag)<=capacity(a.bag))
})

check('swapping primary slots never changes the gun currently in hand or moves the pistol',assert=>{
  const {a,l}=setup()
  assert.ok(!l.swap())
  l.spawn(a,[weapon(3,72),weapon(8,2),ammo('792',8)])
  assert.equal(l.collect(),3)
  assert.ok(l.swap())
  assert.deepEqual(a.bag.slots,[0,8,3])
  assert.equal(a.weapon,8)
  assert.equal(a.ammo,2)
  assert.equal(a.reserve,8)
})

import {check} from './checks.mjs'
import {Game} from '../dist/sim.js'
import {weapons} from '../dist/balance.js'
import {contents,stock,load,capacity} from '../dist/loot.js'
import {distanceFactor} from '../dist/ballistics.js'
import {aim} from './aim.mjs'

check('military supplies are denser, better protected and heavier than rural drops',assert=>{
  const totals={}
  for(const biome of Object.keys(stock)){
    const a=totals[biome]={count:0,gun:0,rare:0,gear:0,cqb:0,launcher:0}
    for(let k=0;k<10000;k++){
      const items=contents(biome)
      a.count+=items.length
      for(const i of items){
        if(i.tier){a.gear++;if(i.tier>=2)a.rare++}
        if(i.kind!=='weapon')continue
        a.gun++
        if([4,7,10].includes(i.gun))a.cqb++
        if(i.gun===9)a.launcher++
        assert.equal(i.loaded,weapons[i.gun].mag)
        assert.ok(items.some(j=>j.kind==='ammo'&&j.cal===weapons[i.gun].caliber&&j.qty>0))
      }
    }
  }
  const {military:m,city:c,village:v,farm:f,industrial:d}=totals
  assert.ok(m.count>c.count&&c.count>d.count&&d.count>v.count&&v.count>f.count)
  assert.ok(m.gun>c.gun&&c.gun>v.gun&&v.gun>f.gun)
  assert.ok(m.rare/m.gear>.80&&v.rare/v.gear<.32)
  assert.ok(v.cqb/v.gun>.67&&v.cqb/v.gun<.75)
  assert.ok(m.launcher>d.launcher&&d.launcher>0)
  assert.equal(v.launcher+c.launcher+f.launcher,0)
})

function player(){
  const g=new Game('br'),a=g.player
  Object.assign(a,{x:0,z:0,flight:null,airborne:false,y:g.map.ground(0,0)})
  return [g,a]
}

check('partial ammo pickup respects capacity, larger pack unlocks remaining rounds, drop can be retaken',assert=>{
  const [g,p]=player(),bag=p.bag
  const stack={kind:'ammo',cal:'9mm',qty:320}
  const q=g.loot.spawn(p,[stack,{kind:'pack',tier:2}])
  assert.ok(g.loot.take(p,q,stack))
  assert.equal(stack.qty+p.reserve,320)
  assert.ok(load(bag)<=capacity(bag)&&stack.qty>0)
  assert.ok(g.loot.take(p,q,q.items[1]))
  assert.ok(g.loot.take(p,q,stack))
  assert.equal(p.reserve,320)
  assert.equal(q.items.length,0)
  assert.ok(g.loot.discard(p,'9mm'))
  assert.equal(p.reserve,296)
  assert.equal(g.loot.pickup(),1)
  assert.equal(p.reserve,320)
})

check('swapping a full slot and dropping a weapon preserve the actual loaded rounds',assert=>{
  const [g,p]=player()
  const guns=[5,7,8].map(gun=>({kind:'weapon',gun,loaded:4}))
  const q=g.loot.spawn(p,[...guns])
  for(const i of guns)assert.ok(g.loot.take(p,q,i))
  assert.deepEqual(p.bag.slots,[0,5,8])
  assert.equal(p.weapon,8)
  assert.deepEqual(q.items,[{kind:'weapon',gun:7,loaded:4}])
  p.ammo=2
  assert.ok(g.loot.discard(p,'gun8'))
  assert.equal(p.weapon,0)
  assert.deepEqual(g.loot.items.at(-1).items,[{kind:'weapon',gun:8,loaded:2}])
  assert.ok(!g.loot.discard(p,'gun0'))
})

check('damage drop over distance favours shotguns up close and rifles at range',assert=>{
  for(let i=0;i<9;i++){
    assert.equal(distanceFactor(i,7),1)
    let previous=1
    for(let j=10;j<=720;j+=5){
      const current=distanceFactor(i,j)
      assert.ok(current<=previous&&current>0)
      previous=current
    }
  }
  assert.ok(distanceFactor(7,90)<distanceFactor(5,90))
  assert.ok(distanceFactor(4,90)<distanceFactor(7,90))
  assert.equal(distanceFactor(8,175),1)
})

check('live shooting range screen transmits a reduced hit from the right, spawn lane stays clear',assert=>{
  for(const x of [0,4.85]){
    const g=new Game('range'),a=g.player,b=g.actors[3]
    a.x=x
    Object.assign(a,aim(a,b,'body'))
    g.tick(.02,{fire:true})
    const pierce=g.events.find(i=>i.type==='penetration')
    if(x){
      assert.equal(pierce.mat,'wood')
      assert.ok(b.hp>72&&b.hp<100)
    }else{
      assert.equal(pierce,undefined)
      assert.equal(b.hp,72)
    }
  }
})

check('a rail can be vaulted once, tall cover blocks a mantle and a second jump',assert=>{
  const g=new Game('range'),a=g.player
  Object.assign(a,{x:-6,z:5.04,yaw:0})
  assert.ok(g.jump()&&a.vault)
  assert.ok(!g.jump())
  g.tick(1)
  assert.ok(a.z<3.6&&!a.vault&&a.y===0)
  Object.assign(a,{x:-10,z:7.11,yaw:0})
  assert.ok(g.jump()&&!a.vault)
  g.tick(.23,{forward:1,sprint:true})
  assert.ok(a.y>.5&&a.z>6.7)
  assert.ok(!g.jump())
  g.tick(.7,{forward:1})
  assert.ok(a.z>6.7&&a.y===0)
})

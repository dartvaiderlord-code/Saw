import {check} from './checks.mjs'
import {Game} from '../dist/sim.js'
import {BALANCE as B, weapons} from '../dist/balance.js'
import {aim} from './aim.mjs'

function lane(){
  const g=new Game('dm'),p=g.player,bot=g.actors[9]
  for(const a of g.actors)a.alive=a===bot||a===p
  Object.assign(bot,{x:0,z:37,yaw:0,pitch:0})
  Object.assign(p,{x:0,z:21})
  return {g,bot,p}
}

check('the two specialist weapons can be queued even if death interrupted a vault',assert=>{
  const g=new Game('dm'),p=g.player
  g.botAI=()=>({})
  for(const index of [8,9]){
    p.vault={progress:.18}
    g.wound(g.actors[1],p,'body',p,{damage:135})
    assert.ok(!p.alive)
    assert.ok(g.select(index))
    g.tick(B.timers.respawn+.01)
    assert.equal(p.weapon,index)
    assert.equal(p.ammo,weapons[index].mag)
    assert.equal(p.reserve,weapons[index].reserve)
    assert.ok(!p.vault&&p.protection>0)
    g.tick(B.timers.protection)
  }
})

check('launcher bot waits behind hard cover, switches at short range and can launch in an open lane',assert=>{
  const {g,bot,p}=lane()
  assert.equal(bot.weapon,9)
  Object.assign(bot,{x:0,z:35,yaw:Math.PI})
  g.shoot(bot,true)
  assert.equal(bot.ammo,1)
  assert.equal(g.rockets.length,0)
  Object.assign(p,{x:0,z:31})
  g.chooseGun(bot,p)
  assert.equal(bot.weapon,0)
  g.elapsed+=1
  p.z=21
  g.chooseGun(bot,p)
  assert.equal(bot.weapon,9)
  Object.assign(bot,aim(bot,p,'body'))
  g.shoot(bot,true)
  assert.equal(g.rockets.length,1)
  g.tick(.13)
  assert.ok(!p.alive&&bot.alive)
  assert.equal(bot.kills,1)
})

check('rocket impact honours respawn protection, and self-damage awards no frag',assert=>{
  const {g,bot,p}=lane()
  g.botAI=()=>({})
  p.protection=.8
  Object.assign(bot,aim(bot,p,'body'))
  g.shoot(bot,true)
  g.tick(.17)
  assert.ok(p.alive&&p.hp===100)
  assert.equal(bot.kills,0)
  assert.ok(g.select(9))
  Object.assign(p,{x:0,z:24,yaw:0,pitch:-1.42})
  g.tick(.08,{fire:true})
  assert.equal(p.deaths,1)
  assert.equal(p.kills,0)
  assert.equal(p.killer,null)
})

check('a hidden shot yields a stale sound location and no live firing lock',assert=>{
  const {g,bot,p}=lane()
  Object.assign(bot,{x:0,z:27,yaw:-Math.PI/2})
  Object.assign(p,{x:13.5,z:27})
  g.emit('shot',p)
  g.emit('step',p)
  g.scanDM(bot)
  assert.ok(!bot.target&&bot.memory)
  const heard={...bot.memory}
  p.z=28
  g.elapsed+=.2
  g.scanDM(bot)
  assert.deepEqual(bot.memory,heard)
  assert.ok(!g.duel(bot,.03).fire)
  g.elapsed+=3
  assert.ok(bot.forget<g.elapsed)
})

check('a bot facing away must turn to see a silent target and ignores a protected one',assert=>{
  const {g,bot,p}=lane()
  bot.yaw=Math.PI
  g.scanDM(bot)
  assert.equal(bot.target,null)
  bot.yaw=0
  p.protection=.4
  g.scanDM(bot)
  assert.equal(bot.target,null)
  p.protection=0
  g.scanDM(bot)
  assert.equal(bot.target,p)
  assert.ok(bot.reaction>0)
})

check('a reload selects reachable cover that interrupts a previously open sightline',assert=>{
  const {g,bot,p}=lane()
  Object.assign(bot,{x:2.62,z:8.01,side:1,reload:2})
  Object.assign(p,{x:26,z:9.3})
  const origin={...p,y:1.6}
  assert.ok(!g.wall(origin,{...bot,y:1.69}))
  const hide=g.shelter(bot,p)
  assert.ok(hide&&g.nav.canStand(hide))
  assert.ok(g.wall(origin,{...hide,y:1.69}))
  assert.ok(g.nav.route(bot,hide).length)
  assert.equal(g.shelter(bot,null),hide)
  g.elapsed+=2.5
  assert.ok(!g.shelter(bot,null))
})

check('island bot selects between carried shotgun and Kar98k, never inventing a weapon or reserve',assert=>{
  const g=new Game('br'),p=g.player,bot=g.actors[1]
  Object.assign(bot,{flight:null,airborne:false,x:0,z:0,y:g.map.ground(0,0)})
  const pile=g.loot.spawn(bot,[{kind:'weapon',gun:4,loaded:7},{kind:'weapon',gun:8,loaded:3}])
  for(const i of [...pile.items])assert.ok(g.loot.take(bot,pile,i))
  Object.assign(p,{x:0,z:4})
  g.chooseGun(bot,p)
  assert.equal(bot.weapon,4)
  assert.equal(bot.ammo,7)
  g.elapsed+=1
  p.z=70
  g.chooseGun(bot,p)
  assert.equal(bot.weapon,8)
  assert.equal(bot.ammo,3)
  assert.equal(bot.reserve,0)
  assert.deepEqual(bot.bag.slots,[0,4,8])
})

check('the reservoir favours the raised crossing but permits a slower route out of water on either bank',assert=>{
  const g=new Game('br'),m=g.map,a=g.player
  const bridge=m.landmarks.find(b=>b.kind==='bridge')
  for(const dir of [-1,1]){
    const from={x:bridge.x+32,z:bridge.z-dir*76}
    const to={x:from.x,z:bridge.z+dir*76}
    const approach=g.nav.route(from,to).at(-1)
    assert.ok(Math.abs(approach.x-bridge.x)<2)
    const crossing=g.nav.route(approach,to)
    assert.ok((crossing.at(-1).z-bridge.z)*dir>0)
    assert.ok(crossing.every(p=>m.ground(p.x,p.z)>0))
    Object.assign(a,{x:from.x,z:bridge.z,y:0,airborne:false,flight:null,vy:0})
    assert.ok(m.ground(a.x,a.z)<0)
    g.move(a,0,dir*7.8,1/60)
    assert.ok(a.speed>2&&a.speed<=2.61)
    for(let j=0;j<60*30&&(a.z-bridge.z)*dir<67;j++)g.move(a,0,dir*7.8,1/60)
    assert.ok(a.y>0&&a.speed>7)
    assert.ok((a.z-bridge.z)*dir>=67)
  }
})

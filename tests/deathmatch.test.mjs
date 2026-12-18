import {check} from './checks.mjs'
import {aim} from './aim.mjs'
import {Game} from '../dist/sim.js'
import {BALANCE as b, weapons} from '../dist/balance.js'
import {distance} from '../dist/navigation.js'
import {downtown} from '../dist/layout.js'

function quietArena(){
  const game=new Game('dm')
  game.botAI=()=>({})
  return game
}

check('deathmatch starts with sixteen independent participants and no buy or objective',assert=>{
  const g=new Game('dm')
  assert.equal(g.phase,'dm')
  assert.equal(g.time,900)
  assert.equal(g.map,downtown)
  assert.equal(g.actors.length,16)
  assert.equal(g.view,g.player)
  assert.equal(new Set(g.actors.map(a=>a.name)).size,16)
  for(const a of g.actors){
    assert.ok(a.alive&&a.hp===100)
    assert.equal(g.canUse(a),false)
    assert.ok(g.nav.canStand(a))
    for(const x of g.actors)if(a!==x)assert.ok(distance(a,x)>5)
  }
  for(const [x,z] of downtown.spawn)assert.ok(g.nav.route(g.player,{x,z}).length)
  assert.ok(downtown.spawn.length>=24)
})

check('a bullet fired by a bot can eliminate a different bot in the same visual faction',assert=>{
  const g=quietArena()
  const [,a,victim]=g.actors
  Object.assign(a,{x:0,z:36.4,weapon:2})
  Object.assign(victim,{x:0,z:34})
  Object.assign(a,aim(a,victim,'body'))
  g.shoot(a,true)
  assert.equal(a.team,victim.team)
  assert.equal(a.kills,1)
  assert.equal(victim.deaths,1)
  assert.equal(victim.killer,a.id)
  assert.equal(g.phase,'dm')
  assert.equal(g.rank(a),1)
  assert.equal(g.events.filter(e=>e.type==='kill').length,1)
})

check('death preserves the scoreboard, queues a weapon and safely restores the player',assert=>{
  const g=quietArena(), p=g.player, bot=g.actors[2]
  const oldLost=p.lost
  assert.ok(g.select(5))
  bot.weapon=2
  g.wound(bot,p,'la',p)
  assert.equal(p.weapon,0)
  assert.equal(p.nextWeapon,5)
  g.wound(bot,p,'body',p)
  assert.equal(p.alive,false)
  g.tick(b.timers.respawn-.02)
  assert.equal(g.view,p)
  assert.equal(p.alive,false)
  assert.ok(g.select(7))
  g.tick(.021)
  assert.equal(g.player,p)
  assert.equal(p.life,2)
  assert.notEqual(p.lost,oldLost)
  assert.equal(p.hp,100)
  assert.equal(p.deaths,1)
  assert.equal(p.weapon,7)
  assert.equal(p.ammo,weapons[7].mag)
  assert.ok(!p.lost.la && p.damage.la===0)
  assert.ok(p.protection>0)
  assert.ok(g.actors.slice(1).every(a=>distance(a,p)>6))
  assert.equal(g.events.filter(e=>e.type==='respawn'&&e.id===0).length,1)
  g.wound(bot,p,'body',p)
  assert.equal(p.hp,100)
  g.tick(.01,{fire:true})
  assert.equal(p.protection,0)
  g.wound(bot,p,'body',p)
  assert.equal(p.deaths,2)
  g.tick(b.timers.respawn+b.timers.protection+.01)
  assert.equal(p.protection,0)
  assert.equal(p.weapon,7)
})

check('expiry freezes gameplay and ranks by kills, then deaths, then participant id',assert=>{
  const g=quietArena()
  for(const id of [3,6,7])g.actors[id].kills=14
  g.actors[3].deaths=8
  g.actors[6].deaths=g.actors[7].deaths=3
  g.time=.025
  g.tick(.1)
  assert.equal(g.phase,'end')
  assert.equal(g.time,0)
  assert.equal(g.winner,6)
  assert.equal(g.ranking()[0].id,6)
  assert.equal(g.rank(g.actors[7]),2)
  assert.ok(g.reason.includes(g.actors[6].name))
  const p=g.player,{x,z,ammo}=p
  g.tick(3,{forward:1,fire:true})
  assert.deepEqual([p.x,p.z,p.ammo],[x,z,ammo])
  assert.equal(g.select(2),false)
  assert.equal(g.events.filter(e=>e.type==='end').length,1)
  g.newRound()
  assert.equal(g.time,900)
  assert.equal(g.winner,null)
  assert.ok(g.actors.every(a=>a.kills===0&&a.deaths===0&&a.life===1))
})

check('health and ammunition pickups respect capacity, cooldown and limb loss',assert=>{
  const g=quietArena(),p=g.player
  const health=g.pickups.find(item=>item.type==='health')
  const ammo=g.pickups.find(item=>item.type==='ammo')
  p.x=health.x;p.z=health.z
  g.tick(.01)
  assert.equal(health.cooldown,0)
  p.hp=30;p.lost.la=true
  g.tick(.2)
  assert.equal(p.hp,30+b.dm.health)
  assert.ok(p.lost.la)
  assert.ok(health.cooldown>0)
  g.tick(b.timers.pickup)
  assert.equal(p.hp,100)
  p.x=ammo.x;p.z=ammo.z
  p.reserve=0
  g.tick(.1)
  assert.equal(p.reserve,2*weapons[p.weapon].mag)
  assert.equal(g.events.filter(e=>e.type==='pickup'&&e.id===0).length,3)
})

check('portals transport actors both ways without bouncing or landing inside geometry',assert=>{
  const g=quietArena(),p=g.player
  assert.equal(g.portals.length,2)
  for(let n=0;n<2;n++){
    const from=g.portals[n],to=g.portals[1-n]
    p.x=from.x;p.z=from.z
    g.tick(.01)
    assert.ok(Math.abs(distance(p,to)-1.68)<1e-6)
    assert.equal(p.yaw,to.yaw)
    assert.ok(g.nav.canStand(p))
    assert.ok(p.portalCooldown>0)
    p.x=to.x;p.z=to.z
    g.tick(.1)
    assert.ok(distance(p,to)<.1)
    p.x=to.x-1.68*Math.sin(to.yaw);p.z=to.z-1.68*Math.cos(to.yaw)
    g.tick(2)
  }
  assert.equal(g.events.filter(e=>e.type==='portal'&&e.id===0).length,2)
})

check('all eleven weapons in deathmatch and training, nine available for tactical purchase',assert=>{
  for(const mode of ['dm','range','match']){
    const g=new Game(mode)
    for(let i=0;i<8;i++){
      assert.equal(g.select(i),true)
      assert.equal(g.player.ammo,weapons[i].mag)
      assert.equal(g.player.weapon,i)
      assert.equal(g.player.reloadTime,weapons[i].reload)
      assert.equal(weapons[i].rupture,![0,6,7].includes(i))
    }
    assert.equal(g.select(8),mode!=='match')
    assert.equal(g.select(9),mode!=='match')
    assert.ok(g.select(10))
    assert.equal(g.player.ammo,2)
    assert.equal(g.select(11),false)
  }
})

check('a shotgun shell produces nine distinct traces but spends one cartridge and one impulse',assert=>{
  const g=new Game('range')
  g.select(4)
  g.look(Math.PI,0)
  g.tick(.01,{fire:true})
  const hits=g.events.filter(e=>e.type==='hit')
  assert.equal(g.events.filter(e=>e.type==='shot').length,1)
  assert.equal(hits.length,9)
  assert.equal(new Set(hits.map(e=>e.pellet)).size,9)
  assert.ok(hits.every(e=>e.weapon===4&&e.target===null))
  assert.ok(Math.max(...hits.map(e=>e.x))-Math.min(...hits.map(e=>e.x))>.14)
  assert.equal(g.player.ammo,weapons[4].mag-1)
  assert.equal(g.player.recoil.n,1)
})

check('multiple pellets cannot award duplicate kills or duplicate limb detachments',assert=>{
  for(const zone of ['body','head','la']){
    const g=new Game('range'),p=g.player,target=g.actors[1]
    g.select(4)
    p.z=target.z+1.25
    Object.assign(p,aim(p,target,zone))
    g.tick(.01,{fire:true})
    const hits=g.events.filter(e=>e.type==='hit'&&e.target===target.id)
    if(zone==='la'){
      assert.equal(hits.filter(e=>e.lost).length,1)
      assert.ok(target.lost.la)
    }else{
      assert.equal(g.events.filter(e=>e.type==='kill').length,1)
      assert.equal(hits.filter(e=>e.rupture).length,1)
      assert.equal(target.deaths,1)
      assert.equal(p.kills,1)
    }
  }
})

check('lethal head hit reports the per-weapon rupture flag',assert=>{
  for(const [i,w] of weapons.entries()){
    const g=new Game('range'),p=g.player,victim=g.actors[1]
    g.select(i)
    p.z=victim.z+1.5
    victim.hp=20
    Object.assign(p,aim(p,victim,'head'))
    g.tick(.01,{fire:true})
    const fatal=g.events.find(e=>e.type==='kill')
    assert.equal(fatal.zone,'head')
    assert.equal(fatal.weapon,i)
    assert.equal(fatal.rupture,w.rupture)
  }
})

check('unmodified deathmatch bots roam, score and respawn with no human input',assert=>{
  const g=new Game('dm')
  g.tick(45)
  const kills=g.actors.reduce((sum,a)=>sum+a.kills,0)
  assert.ok(kills>10)
  assert.equal(kills,g.actors.reduce((sum,a)=>sum+a.deaths,0))
  assert.ok(g.actors.filter(a=>a.life>1).length>4)
  assert.ok(g.events.some(e=>e.type==='kill'&&e.id&&e.target))
  assert.ok(Math.abs(g.time-855)<1e-6)
  for(const a of g.actors){
    assert.ok(Math.abs(a.x)<g.map.width/2 && Math.abs(a.z)<g.map.depth/2)
    assert.ok(Number.isFinite(a.yaw+a.pitch))
  }
})

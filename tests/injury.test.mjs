import {check} from './checks.mjs'
import {match,step,next,reach} from './replay.mjs'
import {aim} from './aim.mjs'
import {BALANCE as b} from '../dist/balance.js'

// A scripted shooter is placed in front of the player at the objective.
// Only move and aim decisions are stubbed. All bullets go through the simulation.
function ambush(g,zone,weapon=2) {
  const p=g.player
  const bot=g.actors.find(a=>a.team===1)
  Object.assign(p,{x:g.map.site.x,z:g.map.site.z,yaw:0})
  Object.assign(bot,{x:p.x,z:p.z-1.6,weapon,primary:weapon,ammo:5})
  Object.assign(bot,aim(bot,p,zone))
  g.botAI=a=>a===bot?{fire:true}:{}
  step(g)
  g.botAI=()=>({})
  return bot
}
for(const zone of ['la','ra','ll','rl']) check('player loses '+zone+' with no movement penalty',assert=>{
  const g=match(),p=g.player
  const bot=ambush(g,zone)
  assert.equal(p.hp,30,JSON.stringify(g.events.slice(-4)))
  assert.equal(p.damage[zone],70)
  assert.ok(p.lost[zone]&&p.alive)
  assert.equal(Object.keys(p.lost).filter(z=>p.lost[z]).length,1)
  const x=p.x
  step(g,{right:1},.25)
  assert.ok(Math.abs((p.x-x)-b.speed.run*.25)<.08,'walk distance '+(p.x-x))
  if(zone[1]==='a') {
    assert.equal(p.weapon,0)
    assert.equal(g.select(1),false)
    assert.equal(p.weapon,0)
    step(g,{},.7)
    step(g,{fire:true})
    step(g,{},.25)
    assert.ok(g.reload())
    assert.ok(Math.abs(p.reload-b.weapons[0].reload*b.arms.reloadMultiplier)<.01)
    step(g,{},b.weapons[0].reload+.01)
    assert.ok(p.reload>0)
    step(g,{},1)
    assert.equal(p.reload,0)
    assert.equal(p.ammo,b.weapons[0].mag)
  } else assert.equal(p.weapon,1)
  reach(g,{phase:'end'},85)
  next(g)
  assert.equal(g.player.hp,100)
  assert.equal(g.player.damage[zone],0)
  assert.equal(g.player.lost[zone],false)
})

check('human death spectates two surviving teammates, fresh round returns to player',assert=>{
  const g=match()
  ambush(g,'body')
  step(g,{},.2)
  assert.equal(g.player.hp,0)
  assert.equal(g.player.alive,false)
  assert.ok(g.view!==g.player&&g.view.team===0&&g.view.alive)
  const one=g.view
  g.cycleView()
  assert.ok(g.view!==one&&g.view.team===0&&g.view.alive)
  const ammo=g.view.ammo
  step(g,{fire:true},1)
  assert.equal(g.view.ammo,ammo)
  reach(g,{phase:'end'},80)
  next(g)
  assert.equal(g.view,g.player)
  assert.equal(g.player.hp,100)
})

check('losing an arm while reloading cancels primary reload and keeps the pistol usable',assert=>{
  const g=match(),p=g.player
  step(g,{fire:true})
  const fired=p.ammo
  assert.ok(g.reload())
  step(g,{},.6)
  assert.ok(p.reload>0)
  ambush(g,'ra')
  assert.equal(p.weapon,0)
  assert.equal(p.reload,0)
  assert.equal(p.mags[1].ammo,fired)
  assert.equal(p.mags[1].reserve,b.weapons[1].reserve)
  step(g,{},.3)
  step(g,{fire:true})
  assert.equal(p.ammo,b.weapons[0].mag-1)
  assert.equal(g.select(1),false)
})

check('a bot loses its arm, switches to the pistol, and gets the same reload penalty',assert=>{
  const g=match(false)
  g.select(2)
  reach(g,{phase:'live'},20)
  const p=g.player,bot=g.actors.find(a=>a.team===1&&a.weapon===1)
  Object.assign(p,{x:g.map.site.x,z:g.map.site.z})
  Object.assign(bot,{x:p.x,z:p.z-1.6,yaw:Math.PI})
  Object.assign(p,aim(p,bot,'la'))
  step(g,{fire:true})
  assert.equal(bot.hp,30)
  assert.equal(bot.weapon,0)
  assert.equal(bot.lost.la,true)
  assert.equal(bot.reloadTime,b.weapons[0].reload*b.arms.reloadMultiplier)
})

check('a dead player follows the next living teammate automatically',assert=>{
  const g=match()
  const shooter=ambush(g,'body')
  const first=g.view
  const other=g.actors.find(a=>a.team===0&&a.alive&&a!==first)
  g.wound(shooter,first,'body',{x:first.x,y:1,z:first.z})
  assert.equal(g.view,other)
  g.wound(shooter,other,'body',{x:other.x,y:1,z:other.z})
  assert.equal(g.phase,'end')
  assert.equal(g.winner,1)
  next(g)
  assert.equal(g.view,g.player)
  assert.equal(g.player.deaths,1)
})

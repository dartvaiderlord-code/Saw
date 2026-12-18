import {check} from './checks.mjs'
import {Game} from '../dist/sim.js'
import {distance} from '../dist/navigation.js'
import {aim} from './aim.mjs'

// A scripted player rushes plaza A, plants before engaging the last defender,
// then protects the charge. In round two they rotate to A after hearing the plant.
// Only player inputs are written. No positions, health, timers or bot AI are set.
function play(weapon, rate, assert) {
  const g=new Game('match')
  const rounds=[]
  for(let round=1;round<=2;round++){
    const p=g.player
    let path=[], killed=0, planted=null, defused=null, shot=0
    assert.ok(g.select(weapon))
    let time=0,frames=0
    while(g.round===round){
      if(++frames>rate*130)throw Error('round stalled')
      const keys={}
      if(g.phase==='live'||g.phase==='planted'){
        const attack=g.attack===0
        const goal=g.phase==='live'||attack?g.map.site:g.bomb
        if(p.alive && (attack || g.phase==='planted')){
          const enemies=g.actors.filter(a=>a.alive&&a.team===1).sort((a,b)=>distance(a,p)-distance(b,p))
          const visible=enemies.find(a=>!g.wall({...p,y:1.6},{...a,y:1.66},1))
          const ready=!!visible&&distance(visible,p)<18&&!p.cooldown
          const prioritizePlant=attack&&g.phase==='live'&&enemies.length<2
          if(g.canUse(p) && (attack || !visible || p.progress)) keys.use=true
          else if(ready&&!prioritizePlant) {
            Object.assign(p,aim(p,visible,'head'))
            keys.aim=keys.fire=true
          } else {
            if(time%20===0 || !path.length)path=g.nav.route(p,goal)
            if(path.length&&distance(p,path[0])<.125)path.shift()
            if(path.length) {
              const node=path[0]
              p.yaw=Math.atan2(p.x-node.x,p.z-node.z)
              p.pitch=0
              keys.forward=1
            }
          }
        }
        time++
      }
      g.tick(1/rate,keys)
      for(const e of g.events.splice(0)){
        if(e.type==='kill'&&e.id===0)killed++
        if(e.type==='shot'&&e.id===0)shot++
        if(e.type==='plant')planted=e.id
        if(e.type==='defuse')defused=e.id
        if(e.type==='end')rounds.push({round,killed,shot,planted,defused,won:g.winner===0,reason:g.reason,time:time/rate,alive:p.alive})
      }
    }
  }
  assert.equal(g.round,3)
  assert.equal(g.phase,'buy')
  assert.equal(g.attack,0)
  return rounds
}

for (const [weapon,hz,seed] of [[2,30,2],[1,60,5],[0,90,1]]) {
  check('five live bots at '+hz+' Hz: plant, switch sides, defuse, restart',assert=>{
    const rounds=play(weapon,hz,assert)
    const trace=JSON.stringify(rounds)
    const [attack,defense]=rounds
    assert.equal(attack.round,1)
    assert.equal(attack.planted,0,trace)
    assert.ok(attack.won && attack.shot>0 && attack.killed>0,trace)
    assert.equal(defense.round,2)
    assert.ok(defense.planted>0,trace)
    assert.equal(defense.defused,0,trace)
    assert.ok(defense.won && defense.alive && defense.shot>0 && defense.killed>0,trace)
  },seed)
}

// The original 30 Hz opening now draws both cautious allies and a defender
// rushing the market. The solo attacker plants in the open under fire.
// Keep this loss in the suite alongside the successful assault above.
check('an unsupported planter can be intercepted, then recover on defense at 30 Hz',assert=>{
  const [attack,defense]=play(2,30,assert)
  assert.equal(attack.alive,false)
  assert.equal(attack.planted,null)
  assert.equal(attack.won,false)
  assert.equal(attack.reason,'Атака устранена')
  assert.ok(defense.planted>0)
  assert.equal(defense.defused,0)
  assert.ok(defense.won&&defense.alive&&defense.killed>0)
},1)

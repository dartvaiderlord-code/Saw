import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../dist/sim.js'
import {defendStreets,patrolGoal,watchStreet} from '../dist/kasbah-orders.js'
import {BALANCE} from '../dist/balance.js'

test('Kasbah can field zero to three roaming defenders, with no mandatory anchor',()=>{
  const g=new Game('match')
  const bots=g.actors.filter(a=>a.team!==g.attack)
  for(let n=0;n<=bots.length;n++){
    const samples=[.42,.8,.8,.1,.1,.3]
    // Vary the independent rolls while allowing patrol shuffles to proceed.
    for(let i=0;i<bots.length;i++){
      samples.push(i<n?.1:.94)
      if(i<n)samples.push(.3,.4)
    }
    defendStreets(g,()=>samples.shift()??.99)
    assert.equal(bots.filter(a=>a.patrol).length,n)
    assert.equal(g.player.patrol,undefined)
  }
})
test('An early push can coincide with a slow entry, has three routes and yields to a retake',()=>{
  const g=new Game('match')
  defendStreets(g,()=>0)
  g.phase='live';g.time=75;g.elapsed=BALANCE.timers.buy
  const bots=g.actors.filter(a=>a.team!==g.attack)
  assert.deepEqual(g.tempo,{push:true,cautious:true})
  assert.ok(bots.every(a=>a.patrol?.push))
  assert.equal(new Set(bots.map(a=>a.patrol.posts[0].x)).size,3)
  const pair=g.actors.slice(1,3)
  for(const a of pair){
    assert.ok(g.nav.canStand(a.stage,.53))
    g.botAI(a,1/60);assert.equal(a.goal,a.stage)
  }
  assert.ok(pair[1].stage.until>pair[0].stage.until)
  g.elapsed+=12
  for(const a of pair){g.botAI(a,1/60);assert.equal(a.stage,null)}
  g.phase='planted';g.time=22;g.bomb={...g.map.site}
  for(const a of bots){g.botAI(a,1/60);assert.equal(a.goal,g.bomb)}
})
test('A street patrol remembers a reported shot without tracking an invisible player',()=>{
  const g=new Game('match')
  defendStreets(g,()=>0)
  const a=g.actors[3];a.waypoints=[]
  const b=g.player
  b.x=a.x+1;b.z=a.z+2;b.loudUntil=g.elapsed+.3
  patrolGoal(g,a,null)
  const angle=watchStreet(a,g.elapsed)
  assert.ok(Number.isFinite(angle))
  b.x+=9
  assert.equal(watchStreet(a,g.elapsed+.1),angle)
  assert.equal(watchStreet(a,g.elapsed+2),null)
})

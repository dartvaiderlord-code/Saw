import {check} from './checks.mjs'
import {Game} from '../dist/sim.js'
import {snapshot,restoreFrame} from '../dist/replica.js'
import {primaries,sidearms,nextObjective} from '../dist/assault.js'

check('White Pass rotates all 28 sites before reusing one and alternates floors',assert=>{
  const g=new Game('siege')
  const {sites}=g.map
  assert.equal(sites.length,28)
  for(const h of [-3.6,0,3.6,7.2])assert.equal(sites.filter(s=>s.y===h).length,7)
  let prev=g.currentSite
  for(let batch=0;batch<100;batch++){
    const seen=new Set()
    for(let i=0;i<sites.length;i++){
      const pick=nextObjective(sites,seen,prev)
      assert.ok(!seen.has(pick))
      assert.notEqual(sites[pick].y,sites[prev].y)
      seen.add(pick)
      prev=pick
    }
  }
  const used=new Set()
  for(let i=0;i<sites.length;i++){
    used.add(g.currentSite)
    const floor=g.map.site.y
    g.newRound()
    assert.notEqual(g.map.site.y,floor)
  }
  assert.equal(used.size,sites.length)
  assert.equal(g.visitedSites.size,0)
})

check('Planning does not spend a round, erase selected weapons or break the arm penalty',assert=>{
  const g=new Game('siege',{site:0})
  g.interactive=g.choosing=true
  assert.equal(primaries.length,8)
  assert.equal(sidearms.length,2)
  for(const id of [...primaries,...sidearms])assert.ok(g.arsenal(id))
  assert.ok(!g.arsenal(9))
  g.switchSite(14)
  g.kit(1)
  g.force(1)
  g.switchSpawn()
  assert.equal(g.map.site.name,'Спальня')
  assert.equal(g.visitedSites.size,0)
  assert.equal(g.round,1)
  const a=g.player
  assert.equal(a.weapon,8)
  assert.equal(a.sidearm,6)
  g.choosing=false
  g.phase='live'
  assert.ok(!g.arsenal(3))
  g.wound(g.actors[5],a,'ra',g.eye(a),{damage:70})
  assert.equal(a.hp,30)
  assert.equal(a.weapon,6)
  assert.ok(!g.select(8))
})

check('A remote operator keeps chosen equipment and receives the real objective on round change',assert=>{
  const roster=Array.from({length:10},(_,id)=>({name:'P'+id,human:id===0||id===6,kit:1,preferredGun:3,sidearm:6}))
  const host=new Game('siege',{roster,site:13})
  const guest=new Game('siege',{roster,site:4})
  for(let i=0;i<3;i++){
    restoreFrame(guest,JSON.parse(JSON.stringify(snapshot(host,{seat:6},[]))),6)
    assert.equal(guest.map.site.name,host.map.site.name)
    assert.equal(guest.currentSite,host.currentSite)
    assert.equal(guest.player.weapon,3)
    assert.equal(guest.player.sidearm,6)
    host.newRound()
  }
})

check('A bullet penetrates each storey both ways including through the cellar ceiling',assert=>{
  for(const h of [0,3.6,7.2])for(const dir of [-1,1]){
    const g=new Game('siege',{site:0})
    g.phase='live'
    g.recon=[]
    const panel=g.map.panels.find(p=>p.kind==='floor'&&p.h===h)
    const origin={x:panel.x+.36,y:h+(dir<0?1.6:-2),z:panel.z}
    const target=g.actors[5]
    for(const a of g.actors)a.alive=a===g.player||a===target
    Object.assign(target,{x:origin.x,y:dir<0?h-3.6:h,z:origin.z})
    g.player.weapon=5
    const fire=()=>g.trace(g.player,origin,0,dir*Math.PI/2)
    const first=fire()
    assert.equal(first.hit?.victim?.id,5)
    assert.ok(first.factor>0&&first.factor<1)
    assert.ok(g.events.some(e=>e.type==='penetration'))
    assert.ok(panel.removed>0)
    const next=fire()
    assert.equal(next.hit?.victim?.id,5)
    assert.ok(next.factor>first.factor)
  }
})

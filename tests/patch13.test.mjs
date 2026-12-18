import {check} from './checks.mjs'
import {Game} from '../dist/sim.js'
import {graphics} from '../dist/preferences.js'
import {floorBelow,trace} from '../dist/fx-contact.js'
import {Spring,corner} from '../dist/carry-motion.js'
import {Vector3} from '../dist/lib/three.module.min.js'

check('Short particle paths match the full collision ray on all four levels, including after a breach',assert=>{
  const g=new Game('siege')
  for(const level of [-3.6,0,3.6,7.2]){
    for(let i=0;i<700;i++){
      const a={x:Math.random()*64-32,y:level+Math.random()*3.61,z:Math.random()*52-26}
      const b={x:a.x+Math.random()*2-1,y:a.y+Math.random()-.6,z:a.z+Math.random()*2-1}
      const hit=trace(g,a,b),full=g.wall(a,b)
      assert.equal(hit?.time,full?.time)
      assert.equal(hit?.box,full?.box)
      assert.equal(floorBelow(g,b.x,b.z,a.y),g.ground(b.x,b.z,a.y))
    }
  }
  const p=g.map.panels.find(p=>p.kind==='floor'&&p.h===0)
  const a={x:p.x,z:p.z,y:.34},b={...a,y:-.46}
  assert.equal(trace(g,a,b).box.panel,p)
  assert.equal(floorBelow(g,a.x,a.z,.34),0)
  assert.ok(g.map.breach(g,p,p))
  assert.equal(trace(g,a,b),null)
  assert.ok(floorBelow(g,a.x,a.z,.34)<0)
})

check('The lodge, island and rigid bodies have independent persisted settings',assert=>{
  const h=graphics({quality:true}),l=graphics({quality:false})
  assert.equal(l.siegeDistance,70)
  assert.equal(h.siegeDistance,150)
  assert.ok(h.siegeRagdoll&&l.siegeRagdoll)
  const next=graphics({quality:true,graphics:{distance:3200,siegeDistance:45,siegeRagdoll:false}})
  assert.equal(next.distance,3200)
  assert.equal(next.siegeDistance,45)
  assert.equal(next.siegeRagdoll,false)
})

check('Weapon inertia settles the same at different frame rates and corner motion has mirror symmetry',assert=>{
  function pose(fps){
    const s=new Spring()
    for(let i=0;i<fps/2;i++)s.follow(i<fps/3?1:0,23,1/fps)
    return s.x
  }
  for(const fps of [30,60,90,120,144]){
    assert.ok(Math.abs(pose(fps)-pose(60))<1e-8)
  }
  const probe=new Vector3(),eye=new Vector3(2,1.6,-13)
  const offset=side=>corner({wall:(a,b)=>(b.x-a.x)*side>0?{time:.59}:null},eye,probe,0,1)
  assert.equal(offset(1),-offset(-1))
  assert.equal(offset(0),0)
})

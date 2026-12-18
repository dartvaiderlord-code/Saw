import {check} from './checks.mjs'
import {loadGraphics,graphics} from '../dist/preferences.js'
import {Game} from '../dist/sim.js'

check('each lifetime accepts off, a positive duration and persisted infinity independently',assert=>{
  const timers=['corpseLife','fragmentLife','markLife','particleLife']
  for(const timer of timers)for(const value of [0,10,-1]){
    const settings=loadGraphics({[timer]:value},true)
    const saved=JSON.stringify(settings)
    const live=graphics({quality:true,graphics:JSON.parse(saved)})
    assert.equal(live[timer],value===-1?Infinity:value)
    for(const key of timers)if(key!==timer)assert.equal(live[key],graphics({quality:true})[key])
    assert.equal(settings[timer],value)
  }
})

check('bad settings fall back without discarding valid user choices',assert=>{
  const raw={distance:-1,particleLife:null,vegetation:'legacy',resolution:25,bloom:'false',density:1.5,ao:false}
  const low=graphics({quality:false,graphics:raw})
  assert.equal(low.distance,400)
  assert.equal(low.resolution,1)
  assert.equal(low.vegetation,'low')
  assert.equal(low.density,1.5)
  assert.equal(low.ao,false)
  assert.equal(low.bloom,true)
  assert.equal(low.particleLife,null)
  assert.equal(graphics({quality:true,graphics:{distance:3200}}).distance,3200)
})

check('airfield freighter provides cover and has clearance under the wing',assert=>{
  const g=new Game('br'), {x,z}=g.map.airframe, y=g.map.ground(x,z)+1
  const point=dz=>({x,y,z:z+dz})
  assert.ok(g.wall(point(-7),point(7)))
  assert.ok(!g.wall(point(-14),point(-5)))
})

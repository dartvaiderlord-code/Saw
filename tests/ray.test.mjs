import {check} from './checks.mjs'
import {aim} from './aim.mjs'
import {rayBody, rayBox} from '../dist/hitboxes.js'

check('rayBox finds and rejects hits on the correct side',assert=>{
  assert.equal(rayBox(0,0,2,0,0,-1,-1,1,-1,1,-1,1),1)
  assert.equal(rayBox(0,0,2,0,0,1,-1,1,-1,1,-1,1),Infinity)
  assert.equal(rayBox(2,0,2,0,0,-1,-1,1,-1,1,-1,1),Infinity)
})
for(const zone of ['head','body','la','ra','ll','rl']) check('rayBody '+zone+' with rotation and occlusion',assert=>{
  for(let i=0;i<16;i++) {
    const theta=i*Math.PI/8
    const actor={x:-3,z:8,yaw:theta,lost:{}}
    const from={x:actor.x-6*Math.sin(theta),y:1.6,z:actor.z-6*Math.cos(theta)}
    const {yaw,pitch}=aim(from,actor,zone)
    const dir={x:-Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:-Math.cos(yaw)*Math.cos(pitch)}
    const hit=rayBody(from,dir,actor,100)
    assert.equal(hit?.zone,zone)
    assert.ok(hit.time>5.5 && hit.time<6.5)
    assert.equal(rayBody(from,dir,actor,5),null)
    if(zone.length===2) {
      actor.lost[zone]=true
      assert.equal(rayBody(from,dir,actor,100),null)
    }
  }
})

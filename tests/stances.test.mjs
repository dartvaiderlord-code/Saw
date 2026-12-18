import {check} from './checks.mjs'
import {rayBody,bindStances} from '../dist/hitboxes.js'

import {proneFit} from '../dist/prone.js'

const prone=(x,z)=>({x,z,y:3.6,yaw:0,stance:'prone',lost:{}})
const front=(a,x,y)=>rayBody({x:a.x+x,y:a.y+y,z:a.z-5},{x:0,y:0,z:1},a,9)
const above=(a,x,z)=>rayBody({x:a.x+x,y:a.y+3.5,z:a.z+z},{x:0,y:-1,z:0},a,7)
check('low poses expose only the correct silhouette and zone to horizontal shots',assert=>{
  const a=prone(5,-1)
  assert.equal(front(a,0,.92),null)
  assert.equal(front(a,0,.43)?.zone,'head')
  assert.equal(front(a,-.31,.17)?.zone,'la')
  a.lost.la=true
  assert.equal(front(a,-.31,.17)?.zone,'ll')
  a.stance='crouch'
  assert.equal(front(a,0,1.45),null)
  assert.equal(front(a,0,1.06)?.zone,'head')
  assert.equal(front(a,0,.75)?.zone,'body')
  assert.equal(front(a,-.31,.74),null)
})
check('shots through a hatch distinguish prone torso and trailing legs after a turn',assert=>{
  const a=prone(5,-1)
  assert.equal(above(a,0,.39)?.zone,'body')
  assert.equal(above(a,.17,1.29)?.zone,'rl')
  assert.equal(above(a,-.17,1.29)?.zone,'ll')
  a.yaw=Math.PI/2
  assert.equal(above(a,-.17,1.29),null)
  assert.equal(above(a,1.29,.17)?.zone,'ll')
  a.lost.ll=true
  assert.equal(above(a,1.29,.17),null)
})
check('rappelling boots face the wall even when the torso aims down the facade',assert=>{
  const a={...prone(0,0),stance:'stand',rope:{nx:1,nz:0}}
  for(const yaw of [0,Math.PI/2,Math.PI*1.5]){
    a.yaw=yaw
    assert.equal(above(a,-.632,-.219)?.zone,'rl')
    assert.equal(above(a,-.632,.219)?.zone,'ll')
    assert.equal(above(a,0,0)?.zone,'head')
  }
})
check('turning under low cover changes the bent-leg targets but never forces standing',assert=>{
  const a=prone(0,0)
  const g={actors:[a],nearby:()=>[{x0:-3,x1:3,z0:1.24,z1:1.45,low:3.6,h:4.07}]}
  bindStances(g)
  assert(proneFit(a).left.ankle[2]<1.24)
  assert.equal(above(a,.17,1.47),null)
  a.yaw=Math.PI
  assert.equal(proneFit(a),null)
  assert.equal(above(a,-.17,-1.29)?.zone,'rl')
  assert.equal(a.stance,'prone')
})

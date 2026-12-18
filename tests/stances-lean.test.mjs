import {check} from './checks.mjs'
import {lean,peek,tickLean,eye} from '../dist/lean.js'
import {rayBody} from '../dist/hitboxes.js'
import {Game} from '../dist/sim.js'
import {Spatial} from '../dist/spatial.js'
import {trace} from '../dist/ballistics.js'

function actor(yaw,stance='stand'){
  return {x:0,y:3.6,z:0,stance,yaw,eyeHeight:stance==='crouch'?1.06:1.6,lost:{},alive:true}
}
const match={mode:'siege',phase:'live',elapsed:15}
check('lean shifts head, keeps the rear leg grounded and rotates with yaw',assert=>{
  for(let k=0;k<16;k++)for(const pose of ['stand','crouch'])for(const side of [-1,1]){
    const yaw=k*Math.PI/8
    const a=actor(yaw,pose)
    const predicted=peek(match,a,side)
    assert.equal(a.lean,undefined)
    assert.ok(lean(match,a,side))
    tickLean(match,a,.032)
    assert.ok(side*a.lean>0&&side*a.lean<1)
    tickLean(match,a,.6)
    assert.deepEqual(eye(a),predicted)
    const s=Math.sin(yaw),c=Math.cos(yaw)
    const front={x:s,y:0,z:c}
    const shoot=p=>rayBody({x:p.x-s*3,y:p.y,z:p.z-c*3},front,a,9)
    assert.equal(shoot(predicted)?.zone,'head')
    assert.notEqual(shoot({x:0,y:predicted.y,z:0})?.zone,'head')
    assert.equal(shoot({x:c*.15,z:-s*.15,y:a.y+.094})?.zone,'rl')
    assert.equal(a.x,0)
    assert.equal(a.z,0)
    lean(match,a,0)
    tickLean(match,a,.6)
    assert.equal(a.lean,0)
  }
})
check('lean clamps to a newly added surface, even when turning without a movement tick',assert=>{
  const boxes=[]
  const game={...match,nearby:()=>boxes}
  const a=actor(0)
  lean(game,a,1)
  tickLean(game,a,1)
  const x=eye(a).x
  assert.ok(x>.32)
  boxes.push({x0:.34,x1:.387,z0:-2,z1:2,low:0,h:5.5})
  tickLean(game,a,0)
  assert.ok(eye(a).x<.18&&eye(a).x>.16)
  assert.ok(peek(game,a,-1).x<-.32)
  a.yaw=Math.PI/2
  tickLean(game,a,1)
  assert.ok(Math.abs(eye(a).z+x)<1e-6)
  boxes[0].h=4
  a.yaw=0
  tickLean(game,a,1)
  assert.equal(eye(a).x,x)
})
check('recon feed zero, rope, planting and a prone stance all cancel a lean',assert=>{
  for(const props of [{reconId:0},{rope:{}},{progress:.52},{stance:'prone'},{boardUntil:16},{alive:false}]){
    const a=actor(0)
    lean(match,a,-1)
    tickLean(match,a,1)
    Object.assign(a,props)
    tickLean(match,a,.015)
    assert.equal(a.lean,0)
    assert.equal(a.leanInput,0)
    assert.equal(lean(match,a,1),false)
  }
})
check('in a live siege shot origin matches the camera lean before recoil',assert=>{
  const g=new Game('siege'),a=g.player
  g.phase='live'
  g.recon=[]
  Object.assign(a,{reconId:null,cooldown:0,yaw:0,pitch:0})
  g.lean(a,1)
  tickLean(g,a,.4)
  const o=eye(a)
  assert.ok(o.x>a.x+.02)
  g.shoot(a,true)
  const shot=g.events.find(e=>e.type==='shot'&&e.id===a.id)
  assert.deepEqual([shot.x,shot.y,shot.z],[o.x,o.y,o.z])
  assert.ok(a.recoil.n>0)
})
check('ordinary actors have the original eye and cannot lean',assert=>{
  for(const mode of ['match','range','dm','br']){
    const a={x:1,yaw:0,z:2}
    assert.equal(lean({mode},a,1),false)
    assert.deepEqual(eye(a),{x:1,y:1.6,z:2})
  }
})
check('lean opens a shooting lane through a corner, also exposing the head to return fire',assert=>{
  const cover={x0:-2,x1:.21,z0:-2,z1:-.6,low:3.6,h:7,mat:'concrete'}
  const spatial=new Spatial({},[cover])
  const a={...actor(0),team:0,weapon:0}
  const b={...actor(Math.PI),team:1,x:.347,z:-6,weapon:0}
  const g={...match,spatial,nearby:(x,z)=>spatial.near(x,z),map:{},vehicles:[],actors:[a,b]}
  const blocked=trace(g,a,eye(a),0,0)
  assert.equal(blocked.hit?.box,cover)
  assert.equal(trace(g,b,eye(b),Math.PI,0).hit?.victim,undefined)
  lean(g,a,1)
  tickLean(g,a,1)
  assert.equal(trace(g,a,eye(a),0,0).hit?.zone,'head')
  const shot=trace(g,b,eye(b),Math.PI,0)
  assert.equal(shot.hit?.victim,a)
  assert.equal(shot.hit?.zone,'head')
})

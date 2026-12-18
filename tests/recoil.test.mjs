import {check} from './checks.mjs'
import {Game} from '../dist/sim.js'
import {BALANCE as b} from '../dist/balance.js'

function setup(weapon=1) {
  const game=new Game('range')
  game.select(weapon)
  game.look(.27,-.042)
  return game
}
function direction({x,y,z,tx,ty,tz}) {
  return [Math.atan2(x-tx,z-tz),Math.atan2(ty-y,Math.hypot(tx-x,tz-z))]
}
function close(assert,a,b,eps=1e-8) {
  assert.ok(Math.abs(a-b)<eps,`${a} vs ${b}`)
}
const rays=g=>g.events.filter(e=>e.type==='shot'&&e.id===0).map(direction)

check('recoil changes actual bullet directions after a precise first round',assert=>{
  const g=setup()
  g.tick(.96,{fire:true})
  const shots=rays(g)
  assert.equal(shots.length,11)
  close(assert,shots[0][0],.27)
  close(assert,shots[0][1],-.042)
  for(let i=1;i<shots.length;i++) assert.ok(shots[i][1]>shots[i-1][1])
  const yaw=shots.map(s=>s[0])
  assert.ok(Math.max(...yaw)-Math.min(...yaw)>.012)
  assert.ok((shots[10][1]-shots[8][1])>(shots[2][1]-shots[0][1])*1.3)
})

check('ADS reduces recoil, different weapons deliver distinct first impulses',assert=>{
  const kicks=[]
  for (const [i,c] of b.recoil.profiles.entries()) {
    const impulse=aim=>{
      const g=setup(i)
      g.tick(1/60,{fire:true,aim})
      const [ray]=rays(g)
      close(assert,ray[0],.27)
      close(assert,ray[1],-.042)
      const r=g.player.recoil
      close(assert,g.player.pitch,-.042+r.pitch)
      close(assert,g.player.yaw,.27+r.yaw)
      return r.pitch
    }
    const hip=impulse(false), ads=impulse(true)
    assert.ok(ads<hip)
    assert.ok(ads/hip<c.ads*1.24&&ads/hip>c.ads*.8)
    kicks.push(hip)
  }
  assert.ok(kicks[1]<kicks[0]&&kicks[0]<kicks[2])
})

check('mouse compensation during sustained fire keeps subsequent rounds on target',assert=>{
  const g=setup(), p=g.player
  for(let i=0;i<60;i++){
    g.tick(1/60,{fire:true,aim:true})
    g.look(-p.recoil.yaw,-p.recoil.pitch)
  }
  const shots=rays(g)
  assert.ok(shots.length>=11)
  for(const [yaw,pitch] of shots){
    close(assert,yaw,.27)
    close(assert,pitch,-.042)
  }
  g.tick(1)
  close(assert,p.yaw,.27)
  close(assert,p.pitch,-.042)
})

check('running and losing an arm increase pistol kick without moving the first impact',assert=>{
  const fire=(forward,injury)=>{
    const g=setup(0), p=g.player
    if(injury) {
      const shooter=g.actors[1]
      shooter.weapon=2
      g.wound(shooter,p,'la',{x:p.x,y:1.2,z:p.z})
      assert.equal(p.lost.la,true)
    }
    Math.random=()=>.44
    g.tick(1/60,{fire:true,forward})
    const [ray]=rays(g)
    close(assert,ray[0],.27)
    close(assert,ray[1],-.042)
    return p.recoil.pitch
  }
  const still=fire(0,false)
  close(assert,fire(1,false),still*b.recoil.moving)
  close(assert,fire(0,true),still*b.arms.recoilMultiplier)
  close(assert,fire(1,true),still*b.arms.recoilMultiplier*b.recoil.moving)
})

check('partial compensation and intentional overcorrection survive recovery',assert=>{
  const g=setup(), p=g.player
  g.tick(.58,{fire:true})
  const {pitch,yaw}=p.recoil
  g.look(-yaw*.5,-pitch*.5)
  close(assert,p.recoil.pitch,pitch*.5)
  close(assert,p.recoil.yaw,yaw*.5)
  g.tick(.26)
  assert.ok(p.recoil.pitch>0&&p.recoil.pitch<pitch*.5)
  const extra=-Math.sign(p.recoil.yaw)*.013
  g.look(-p.recoil.yaw+extra,-p.recoil.pitch-.037)
  g.tick(1.2)
  close(assert,p.pitch,-.079)
  close(assert,p.yaw,.27+extra)
  assert.equal(p.recoil.n,0)
  assert.equal(p.recoil.yaw,0)
  assert.equal(p.recoil.pitch,0)
})

check('recovery is independent of render interval and tap fire returns to the first ray',assert=>{
  for(const gun of [0,1,2]){
    const g=setup(gun), p=g.player
    g.tick(.01,{fire:true})
    const {pitch,yaw}=p.recoil
    const c=b.recoil.profiles[gun]
    g.tick(c.hold+c.settle*.5)
    close(assert,p.recoil.pitch,pitch*.5)
    close(assert,p.recoil.yaw,yaw*.5)
    g.tick(1.5)
    g.tick(.01,{fire:true})
    const [first,second]=rays(g)
    close(assert,first[0],second[0])
    close(assert,first[1],second[1])
  }
})

check('same burst produces matching recoil and impacts at 30, 60 and 144 Hz',assert=>{
  const samples=[]
  for(const hz of [30,60,144]){
    let seed=501
    Math.random=()=>((seed=Math.imul(seed,48271)>>>0)/4294967296)
    const g=setup()
    for(let i=0;i<hz;i++)g.tick(1/hz,{fire:true})
    samples.push({rays:rays(g),pitch:g.player.pitch,yaw:g.player.yaw})
  }
  assert.deepEqual(samples[0],samples[1])
  assert.deepEqual(samples[0],samples[2])
})

check('camera pitch remains bounded, weapon switch and range reset clear residual offsets',assert=>{
  const g=setup(), p=g.player
  g.look(0,1.52)
  const before=p.pitch
  g.tick(.7,{fire:true})
  assert.ok(p.pitch<=1.48)
  g.tick(1)
  close(assert,p.pitch,before)
  g.look(0,-before)
  g.tick(.4,{fire:true})
  g.select(0)
  close(assert,p.pitch,0)
  close(assert,p.yaw,.27)
  g.tick(.22,{fire:true})
  assert.ok(p.recoil.pitch>0)
  g.resetTargets()
  close(assert,p.pitch,0)
  assert.equal(p.recoil.n,0)
  g.newRound()
  close(assert,g.player.pitch,0)
  close(assert,g.player.recoil.yaw,0)
})

check('magazine check is non-destructive and yields immediately to fire or ADS',assert=>{
  const g=setup(0), p=g.player
  const ammo=p.ammo
  p.checkAt=g.elapsed
  g.tick(.62)
  assert.equal(p.ammo,ammo)
  assert.equal(p.reload,0)
  g.tick(.01,{fire:true})
  assert.equal(p.checkAt,null)
  assert.equal(p.ammo,ammo-1)
  p.checkAt=g.elapsed
  g.tick(.01,{aim:true})
  assert.equal(p.checkAt,null)
})

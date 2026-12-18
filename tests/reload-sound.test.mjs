import {check} from './checks.mjs'
import {range,step} from './replay.mjs'
import {weapons} from '../dist/balance.js'
import {Sound} from '../dist/sound.js'
import {reloadClips} from '../dist/assets/reload-foley.js'

// Exercise the same timeline that drives the Web Audio and native mixers.
// Keep device I/O out of simulator tests, including on machines without audio.
function setup(index,ammo=0,reserve=200){
  const {g}=range(),a=g.player,events=[]
  const sound=new Sound()
  sound.play=(key,gain,speed,position,delay,loop,ui,pan)=>{
    events.push({key,gain,speed,position,pan,at:g.elapsed})
  }
  sound.brass=()=>{}
  g.select(index)
  a.ammo=ammo
  a.reserve=reserve
  g.reload()
  function hear(){
    sound.handling(g)
    g.events.length=0
  }
  function advance(seconds,keys={}){
    for(let i=0;i<Math.round(seconds*60);i++){
      step(g,keys)
      hear()
    }
  }
  hear()
  return {g,a,sound,hear,advance,events}
}

check('each reload has a distinct track, finite levels and a matching recording',assert=>{
  const seen=new Set(),played=new Set()
  for(const [index,w] of weapons.entries()){
    const {advance,events,a}=setup(index)
    advance(w.reload*(w.tube?w.mag:1)+.1)
    assert.equal(a.ammo,w.mag,w.name)
    for(const e of events){
      assert.ok(e.gain>0&&e.gain<=1.1,w.name)
      assert.ok(e.speed>0&&e.speed<1.5,w.name)
      if(e.key in reloadClips){
        assert.ok(Math.abs(e.pan)<=1,w.name)
        assert.equal(e.position,null,w.name)
        played.add(e.key)
      }
    }
    const track=events.map(e=>e.key).filter(k=>k in reloadClips).join()
    assert.ok(track&&!seen.has(track),w.name)
    seen.add(track)
  }
  assert.deepEqual([...played].sort(),Object.keys(reloadClips).sort())
})

const shell=e=>/^shell[A-D]$/.test(e.key)
check('pump insertions repeat once per shell and stop on the firing frame',assert=>{
  const {advance,events,g,a}=setup(4,1)
  advance(weapons[4].reload*2+.07)
  assert.equal(a.ammo,3)
  assert.equal(events.filter(shell).length,2)
  assert.ok(events.every(e=>!e.key.startsWith('pump')))
  advance(1/60,{fire:true})
  assert.equal(g.player.reload,0)
  advance(1)
  assert.equal(events.filter(shell).length,2)
  assert.deepEqual(events.map(e=>e.key).filter(k=>k.startsWith('pump')),['pumpA','pumpB'])
})
check('partial loads play only the chambers filled, including the last reserve round',assert=>{
  for(const [weapon,ammo,reserve,count] of [[10,0,2,2],[10,1,2,1],[10,0,1,1],[8,0,2,2]]){
    const {advance,events}=setup(weapon,ammo,reserve)
    advance(weapons[weapon].reload+.15)
    assert.equal(events.filter(shell).length,count)
    if(weapon===10){
      assert.equal(events.filter(e=>e.key==='hingeOpen').length,1)
      assert.equal(events.filter(e=>e.key==='hingeClose').length,1)
    }
  }
})
check('a weapon switch cancels later mechanical cues',assert=>{
  const {advance,events,g}=setup(10)
  advance(.65)
  g.select(0)
  advance(3)
  assert.ok(events.some(e=>e.key==='hingeOpen'))
  assert.ok(!events.some(e=>e.key==='hingeClose'||shell(e)))
})
check('entering earshot late skips old transients and locates the final catch in 3D',assert=>{
  const {a,g,events,hear,sound}=setup(10)
  const other={...a,id:4,x:a.x+1,z:a.z+1,y:.1,eyeHeight:1.5,reload:a.reloadTime*.12}
  g.actors.push(other)
  events.length=0
  hear()
  const heard=events.filter(e=>e.position)
  assert.equal(heard.length,1)
  assert.equal(heard[0].key,'boxLock')
  assert.equal(heard[0].position.x,other.x)
  assert.equal(heard[0].pan,0)
  sound.handling(g)
  assert.equal(events.filter(e=>e.position).length,1)
})

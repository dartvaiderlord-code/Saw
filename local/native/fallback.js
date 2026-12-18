// Feed the existing event, sample-bank and spatialisation code to WinMM.
// Fallback uses linear resampling, smoothed stereo gain, one-pole filters
// and a soft limiter. Room convolution is exclusive to the Web Audio engine.
import {Sound} from '../../dist/sound.js'
const rate=48000, voices=96, stride=9
const bound=(v,lo,hi)=>Math.max(lo,Math.min(v,hi))
const param=value=>({
  value,
  setTargetAtTime(v){this.value=v},
  setValueAtTime(v){this.value=v},
  linearRampToValueAtTime(v){this.value=v}
})
const point=()=>({x:0,y:0,z:0,setPosition(x,y,z){this.x=x;this.y=y;this.z=z}})
const link=props=>({...props,connect(to){this.next=to;return to}})

class WaveBus {
  constructor(device){
    this.device=device
    this.sampleRate=rate
    this.slots=Array(voices).fill(null)
    this.controls=new Float32Array(voices*stride)
    this.serial=0
    this.destination={}
    this.listener={...point(),rightX:1,rightZ:0,setOrientation(x,y,z){
      const r=Math.hypot(x,z)
      if(r>1e-5){this.rightX=-z/r;this.rightZ=x/r}
    }}
  }
  get currentTime(){return performance.now()*.001}
  createGain(){return link({gain:param(1)})}
  createBiquadFilter(){return link({Q:param(0),frequency:param(16000),type:'lowpass'})}
  createStereoPanner(){return link({pan:param(0)})}
  createPanner(){return link({...point(),refDistance:3,rolloffFactor:.67})}
  createDynamicsCompressor(){
    // Peak protection is done once at the physical output in mix.h.
    return link({threshold:param(0),ratio:param(1),attack:param(0),release:param(0),knee:param(0)})
  }
  createBuffer(count,frames,hz){
    const channels=Array.from({length:count},()=>new Float32Array(frames))
    return {duration:frames/hz,hz,channels,getChannelData:i=>channels[i]}
  }
  createBufferSource(){
    const ctx=this
    return link({
      playbackRate:param(1),stopAt:Infinity,loop:false,
      start(time=ctx.currentTime){
        const slot=ctx.slots.indexOf(null)
        if(slot<0){this.onended?.();return}
        this.serial=ctx.serial=ctx.serial%16777214+1
        this.startAt=time
        if(!this.loop)this.stopAt=time+this.buffer.duration/Math.max(.01,this.playbackRate.value)
        ctx.slots[slot]=this
      },
      stop(time=ctx.currentTime){
        // No frame ticks are guaranteed after entering a menu. Fade even
        // sources routed around the main bus, such as surveillance static.
        this.stopping=true
        this.stopAt=Math.min(this.stopAt,time)
      }
    })
  }
  prepare(bank){
    for(const b of Object.values(bank)){
      const [l,r=l]=b.channels
      b.id=this.device.load(l,r)
      b.channels.length=0
    }
    this.device.start()
  }
  flush(){
    const now=this.currentTime,c=this.controls,ear=this.listener
    for(let i=0;i<voices;i++){
      const src=this.slots[i],k=i*stride
      if(!src)continue
      if(now>=src.stopAt){
        src.onended?.()
        this.slots[i]=null
        c[k]=0
        continue
      }
      let level=src.stopping?0:1,pan=0,low=rate*.47,high=0
      for(let n=src.next;n;n=n.next){
        if(n.gain)level*=n.gain.value
        if(n.pan)pan=n.pan.value
        if(n.frequency){
          if(n.type==='highpass')high=Math.max(high,n.frequency.value)
          else low=Math.min(low,n.frequency.value)
        }
        if(n.refDistance){
          const dx=n.x-ear.x,dz=n.z-ear.z,d=Math.hypot(dx,n.y-ear.y,dz)
          pan=(ear.rightX*dx+ear.rightZ*dz)/Math.max(.29,d)
          level/=1+n.rolloffFactor*Math.max(0,d/n.refDistance-1)
        }
      }
      pan=bound(pan,-1,1)
      c[k]=src.serial
      c[k+1]=src.buffer.id
      c[k+2]=Math.max(0,Math.round((src.startAt-now)*rate))
      c[k+3]=+src.loop
      c[k+4]=level*Math.sqrt(1-pan)
      c[k+5]=level*Math.sqrt(1+pan)
      c[k+6]=src.playbackRate.value*src.buffer.hz/rate
      c[k+7]=1-Math.exp(-2*Math.PI*low/rate)
      c[k+8]=1-Math.exp(-2*Math.PI*high/rate)
    }
    this.device.submit(c)
  }
}

export function simpleSound(){
  let backend
  try{
    backend=require('./wave.node')
    const bus=new WaveBus(backend)
    const sound=new Sound(bus)
    bus.prepare(sound.bank)
    return {
      volume(v){sound.volume(v);bus.flush()},
      active(on){sound.active(on);bus.flush()},
      ui(name){sound.ui(name);bus.flush()},
      update(g,dt){sound.update(g,dt);bus.flush()},
      close(){backend.close()}
    }
  }catch(error){
    backend?.close()
    console.warn('No WinMM playback device:',error.message)
    return {volume(){},active(){},ui(){},update(){},close(){}}
  }
}

// Analytical critically damped filters. A single frame of mouse motion
// drives a short recovery, independent of the monitor's refresh rate.
const clamp=(v,range=1)=>Math.max(-range,Math.min(range,v))
export class Spring {
  constructor(){this.reset()}
  reset(){this.x=this.v=0}
  follow(target,rate,dt){
    const d=this.x-target,k=this.v+rate*d,decay=Math.exp(-rate*dt)
    this.x=target+(d+k*dt)*decay
    this.v=(this.v-k*rate*dt)*decay
    return this.x
  }
}
export class Carry {
  constructor(){
    this.yaw=new Spring()
    this.pitch=new Spring()
    this.forward=new Spring()
    this.side=new Spring()
    this.slice=new Spring()
    this.reset()
  }
  reset(){
    this.yaw.reset();this.pitch.reset();this.forward.reset();this.side.reset();this.slice.reset()
    this.corner=0
    this.phase=this.hz=0
  }
  // One smooth traverse per left/right pair. Integrate the filtered rate
  // over the frame so that sudden stops don't freeze the rig mid-swing.
  walk(dt,speed,sprint,load){
    const hz=Math.min(sprint?1.95:1.03,Math.max(0,speed)*(sprint?.25:.238))
    const rate=10-load*2
    const change=(hz-this.hz)*(-Math.expm1(-rate*dt))
    this.hz+=change
    this.phase=(this.phase+2*Math.PI*(hz*dt-change/rate))%(2*Math.PI)
    return this.phase
  }
  update(dt,dx,dy,fx,fz,load){
    const rate=36-12*load,scale=1/Math.max(.001,dt)
    this.yaw.follow(clamp(dx*scale,5),rate,dt)
    this.pitch.follow(clamp(dy*scale,4),rate+1,dt)
    this.side.follow(fx,rate*.67,dt)
    this.forward.follow(fz,rate*.7,dt)
    this.slice.follow(this.corner,21,dt)
  }
}

// Compare the two sides of an opening near shoulder height. This only
// animates the weapon, never modifies camera rotation or the firing ray.
export function corner(g,eye,probe,sinYaw,cosYaw){
  let wall=0
  for(let side=-1;side<=1;side+=2){
    probe.set(eye.x-1.14*sinYaw+.64*cosYaw*side,eye.y-.11,eye.z-1.14*cosYaw-.64*sinYaw*side)
    const hit=g.wall(eye,probe)
    if(hit)wall+=side*(1-hit.time)
  }
  return clamp(wall*1.51)
}

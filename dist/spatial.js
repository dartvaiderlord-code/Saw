// Axis-aligned obstacle lists indexed in the horizontal plane. The padding
// permits rays to skip between cells without missing thin corner crossings.
import {rayBox} from './hitboxes.js'

const empty=[]
const size=16, padding=6
const key=(x,z)=>Math.floor(x/size)*1024+Math.floor(z/size)

export class Spatial {
  constructor(map,boxes) {
    this.map=map
    this.cells=new Map()
    this.stamp=0
    for(const b of boxes){
      b.stamp=0
      for(let x=Math.floor((b.x0-padding)/size);x<=Math.floor((b.x1+padding)/size);x++)
        for(let z=Math.floor((b.z0-padding)/size);z<=Math.floor((b.z1+padding)/size);z++){
          const index=x*1024+z
          if(!this.cells.has(index))this.cells.set(index,[])
          this.cells.get(index).push(b)
        }
    }
  }

  near(x,z){
    return this.cells.get(key(x,z))||empty
  }

  ground(x,z,y){
    let h=this.map.minY??Math.max(0,this.map.ground?.(x,z)||0)
    for(const b of this.near(x,z)){
      if(b.h>h && b.h<=y+.001 && x>=b.x0 && x<=b.x1 && z>=b.z0 && z<=b.z1)h=b.h
    }
    return h
  }

  cast(o,dx,dy,dz,limit,skip){
    const stamp=++this.stamp
    let box=null
    const n=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))*limit/(2*padding)))
    const step=limit/n
    let last
    for(let i=0;i<n;i++){
      const t=step*(i+.5)
      const list=this.near(o.x+dx*t,o.z+dz*t)
      if(list!==last){
        for(const b of list){
          if(b.stamp===stamp || skip?.includes(b))continue
          b.stamp=stamp
          const at=rayBox(o.x,o.y,o.z,dx,dy,dz,b.x0,b.x1,b.low,b.h,b.z0,b.z1)
          if(at<limit){limit=at;box=b}
        }
        last=list
      }
      if(limit<=(i+1)*step)break
    }
    if(this.map.ground){
      // March over the same heightfield as the rendered island. Refine the
      // first crossing so a shot lands on the slope, not behind a ridge.
      const ground=this.map.ground
      const samples=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))*limit/2))
      const delta=limit/samples
      for(let j=1;j<=samples;j++){
        const t=j*delta
        const x=o.x+dx*t, z=o.z+dz*t
        if(o.y+dy*t>=Math.max(0,ground(x,z)))continue
        let lo=t-delta,hi=t
        for(let k=0;k<11;k++){
          const mid=(lo+hi)*.5
          if(o.y+dy*mid<Math.max(0,ground(o.x+dx*mid,o.z+dz*mid)))hi=mid
          else lo=mid
        }
        const u=o.x+dx*lo,v=o.z+dz*lo
        const nx=ground(u-.25,v)-ground(u+.25,v),nz=ground(u,v-.25)-ground(u,v+.25)
        const norm=1/Math.hypot(nx,.5,nz)
        return {time:lo,mat:'concrete',nx:nx*norm,ny:.5*norm,nz:nz*norm}
      }
    }
    return contactNormal(o,dx,dy,dz,limit,box)
  }
}

export function contactNormal(o,dx,dy,dz,limit,box){
  if(!box)return null
  const tx=dx?((dx>0?box.x0:box.x1)-o.x)/dx:-Infinity
  const ty=dy?((dy>0?box.low:box.h)-o.y)/dy:-Infinity
  const tz=dz?((dz>0?box.z0:box.z1)-o.z)/dz:-Infinity
  const hit={time:limit,mat:box.mat,box,nx:0,ny:0,nz:0}
  if(tx>=ty&&tx>=tz)hit.nx=-Math.sign(dx)
  else if(ty>=tz)hit.ny=-Math.sign(dy)
  else hit.nz=-Math.sign(dz)
  return hit
}

import {rayBox} from './hitboxes.js'
import {contactNormal} from './spatial.js'

// In the lodge, every particle is above a slab. The city occupancy mask
// would send every drop to the full ballistic solver. Lazily collect the
// boxes around the effect instead. Spatial is replaced after any breach.
const reach=.65
export function closeBoxes(g,x,z){
  const s=g.spatial
  if(!s?.near)return g.surfaces||[]
  const i=Math.floor(x*.5),j=Math.floor(z*.5)
  const cache=s.fxColumns??=new Map(),key=i*1024+j
  let list=cache.get(key)
  if(list)return list
  list=[]
  const left=i*2-reach,right=i*2+2+reach,back=j*2-reach,front=j*2+2+reach
  for(const b of s.near(i*2+1,j*2+1)){
    if(b.x1>=left&&b.x0<=right&&b.z1>=back&&b.z0<=front)list.push(b)
  }
  cache.set(key,list)
  return list
}

export function floorBelow(g,x,z,ceiling){
  let top=g.map.minY??0
  for(const b of closeBoxes(g,x,z)){
    if(b.h>top&&b.h<=ceiling+.001&&x>=b.x0&&x<=b.x1&&z>=b.z0&&z<=b.z1)top=b.h
  }
  return top
}

// Use the same time parameter, contact normal and box order as Spatial.cast.
// The midpoint padding encloses both ends of every accepted segment.
function closeTrace(g,a,b){
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z
  if(Math.max(Math.abs(dx),Math.abs(dz))>2*reach)return g.wall(a,b,1)
  const list=closeBoxes(g,a.x+dx*.5,a.z+dz*.5)
  const y0=Math.min(a.y,b.y)-1e-10,y1=Math.max(a.y,b.y)+1e-10
  const x0=Math.min(a.x,b.x)-1e-10,x1=Math.max(a.x,b.x)+1e-10
  const z0=Math.min(a.z,b.z)-1e-10,z1=Math.max(a.z,b.z)+1e-10
  let time=1,box=null
  for(let i=0;i<list.length;i++){
    const s=list[i]
    if(s.low>y1||s.h<y0||s.x0>x1||s.x1<x0||s.z0>z1||s.z1<z0)continue
    const at=rayBox(a.x,a.y,a.z,dx,dy,dz,s.x0,s.x1,s.low,s.h,s.z0,s.z1)
    if(at<time){time=at;box=s}
  }
  return contactNormal(a,dx,dy,dz,time,box)
}

// Most spray segments are a few centimetres long and will never touch a
// wall. Use a one-metre occupancy grid to skip the full ray query in open air.
const stride=96,origin=48,grids=new WeakMap()
function build(g){
  const grid=new Uint8Array(stride*stride)
  for(const s of g.surfaces){
    const l=Math.max(0,origin+Math.floor(s.x0-.004)),r=Math.min(stride-1,origin+Math.floor(s.x1+.004))
    const b=Math.max(0,origin+Math.floor(s.z0-.004)),t=Math.min(stride-1,origin+Math.floor(s.z1+.004))
    for(let i=b;i<=t;i++)grid.fill(1,i*stride+l,i*stride+r+1)
  }
  grids.set(g.surfaces,grid)
  return grid
}
export function trace(g,a,b){
  if(g.mode==='siege'&&g.spatial?.near)return closeTrace(g,a,b)
  if(g.map?.br){
    if(!g.nearby(a.x,a.z).length)return null
    return g.wall(a,b,1)
  }
  if(!g.surfaces)return g.wall(a,b,1)
  const grid=grids.get(g.surfaces)||build(g)
  const x=origin+Math.floor(a.x),z=origin+Math.floor(a.z)
  const X=origin+Math.floor(b.x),Z=origin+Math.floor(b.z)
  if(Math.abs(x-X)<2&&Math.abs(z-Z)<2&&!grid[x+z*stride]&&!grid[X+Z*stride]&&
    !grid[x+Z*stride]&&!grid[X+z*stride])return null
  return g.wall(a,b,1)
}

import {Vector3,Ray} from './lib/three.module.min.js'

// The map uses metres and static world-space vertices. Index the surfaces in
// one-metre cells once. Every spatter is projected onto the actual boards, doors
// and trim without raycasting the rest of the city.
const v1=new Vector3(),v2=new Vector3(),v3=new Vector3(),point=new Vector3()
const normal=new Vector3(),ray=new Ray()
const key=(x,z)=>x+z*1024
export class Surfaces {
  constructor(group,map){
    const w=(map?.width||44)/2+2,d=(map?.depth||48)/2+2
    this.cells=new Map()
    this.data=[]
    group?.traverse(obj=>{
      if(!obj.isMesh||obj.userData.ignoreHits||!obj.geometry.index)return
      const {geometry}=obj
      const indices=geometry.index.array,pos=geometry.attributes.position
      const id=this.data.push({indices,pos})-1
      for(let j=0;j<indices.length;j+=3){
        v1.fromBufferAttribute(pos,indices[j])
        v2.fromBufferAttribute(pos,indices[j+1])
        v3.fromBufferAttribute(pos,indices[j+2])
        if(Math.min(v1.y,v2.y,v3.y)>6||Math.max(v1.y,v2.y,v3.y)<.06)continue
        const x0=Math.floor(Math.min(v1.x,v2.x,v3.x)-.27),x1=Math.floor(Math.max(v1.x,v2.x,v3.x)+.27)
        const z0=Math.floor(Math.min(v1.z,v2.z,v3.z)-.27),z1=Math.floor(Math.max(v1.z,v2.z,v3.z)+.27)
        if(x0>w||x1< -w||z0>d||z1< -d)continue
        for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){
          const k=key(x,z)
          if(!this.cells.has(k))this.cells.set(k,[])
          this.cells.get(k).push(id,j)
        }
      }
    })
  }
  project(pos,n){
    const block=this.cells.get(key(Math.floor(pos.x),Math.floor(pos.z)))
    if(!block||pos.y<.01)return
    ray.origin.copy(pos).addScaledVector(n,.26)
    ray.direction.copy(n).negate()
    let nearest=.353
    for(let i=0;i<block.length;i+=2){
      const {indices,pos:attr}=this.data[block[i]],j=block[i+1]
      v1.fromBufferAttribute(attr,indices[j])
      v2.fromBufferAttribute(attr,indices[j+1])
      v3.fromBufferAttribute(attr,indices[j+2])
      if(ray.intersectTriangle(v1,v2,v3,false,point)){
        const d=point.distanceTo(ray.origin)
        if(d>=nearest)continue
        normal.crossVectors(v2.sub(v1),v3.sub(v1)).normalize()
        if(Math.abs(normal.dot(ray.direction))<.55)continue
        if(normal.dot(ray.direction)>0)normal.negate()
        nearest=d
        pos.copy(point)
        n.copy(normal)
      }
    }
  }
}

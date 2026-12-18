import * as T from './lib/three.module.min.js'

// Orange route bands are readable from both the apron and the roof. The
// upper line always runs from its actual tie-off to the climber's hip.
export function rigging(scene){
  const tube=new T.CylinderGeometry(1,1,1,10),block=new T.BoxGeometry()
  const ropeMat=new T.MeshStandardMaterial({roughness:.74})
  const metal=new T.MeshStandardMaterial({roughness:.41,metalness:.37})
  const lines=new T.InstancedMesh(tube,ropeMat,200),anchors=new T.InstancedMesh(block,metal,120)
  const v=new T.Vector3(),up=new T.Vector3(0,1,0),obj=new T.Object3D(),color=new T.Color()
  function add(m,c){
    obj.updateMatrix();m.setMatrixAt(m.count,obj.matrix)
    m.setColorAt(m.count++,color.setHex(c))
  }
  function line(x,y,z,u,h,w,r,c){
    v.set(u-x,h-y,w-z)
    obj.position.set((x+u)*.5,(y+h)*.5,(z+w)*.5)
    obj.scale.set(r,v.length(),r)
    obj.quaternion.setFromUnitVectors(up,v.normalize())
    add(lines,c)
  }
  function box(r,along,across,y,length,width,height,c){
    obj.position.set(r.x+along*r.nx+across*r.nz,y,r.z+along*r.nz-across*r.nx)
    obj.rotation.set(0,Math.atan2(r.nx,r.nz),0)
    obj.scale.set(width,height,length)
    add(anchors,c)
  }
  for(const m of [anchors,lines]){m.frustumCulled=false;scene.add(m)}
  return {update(g){
    lines.count=anchors.count=0
    for(const r of g.map.ropes){
      const {nx,nz,top}=r
      const x=r.x-.53*nx,z=r.z-.53*nz
      box(r,-1.08,0,top+.055,.82,.58,.11,0x343635)
      box(r,-1.09,0,top+.26,.17,.24,.46,0x1a2022)
      box(r,-.85,0,top+.46,.98,.185,.115,0xff8625)
      for(const sign of [-1,1])box(r,-.45,.108*sign,top+.427,.22,.051,.203,0x313e42)
      line(x,top+.423,z,x,top+.14,z,.026,0xffbc46)
      const people=g.actors.filter(a=>a.rope===r&&a.alive)
      if(!people.length){
        const wave=.043*Math.sin(g.elapsed*2+r.x)
        const bx=x+.11*nx+wave*nz,bz=z+.11*nz-wave*nx
        line(x,top+.14,z,bx,.31,bz,.021,0x39322a)
        for(let j=0;j<6;j++){
          const t=(j+.45)/6,px=bx+(x-bx)*t,pz=bz+(z-bz)*t,h=.31+(top-.17)*t
          line(px,h,pz,px,h+.159,pz,.027,0xffa222)
        }
        line(bx,.25,bz,bx,.64,bz,.049,0xff8221)
        box(r,-.44,0,.37,.13,.22,.11,0x1f2d34)
      }
      for(const a of people){
        if(a===g.view)continue
        const u=a.x-.17*nx+.21*nz,w=a.z-.17*nz-.21*nx,h=a.y+.81
        line(x,top+.14,z,u,h,w,.023,0x41311c)
        line(u,h,w,u,.11,w,.018,0x453825)
        line(u,h-.08,w,u,h+.094,w,.052,0xff8422)
      }
    }
    for(const m of [anchors,lines]){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true}
  },dispose(){
    for(const m of [anchors,lines]){scene.remove(m);m.dispose();m.geometry.dispose();m.material.dispose()}
  }}
}

import * as T from './lib/three.module.min.js'
import {mergeGeometries} from './lib/addons/utils/BufferGeometryUtils.js'
import {groundY} from './fracture.js'
import {trace} from './fx-contact.js'

const V=T.Vector3,rand=Math.random,signed=()=>rand()*2-1,pi=Math.PI
const {sin,cos,min,max}=Math
const matrix=new T.Object3D(),next=new V(),point=new V(),axis=new V(),up=new V(0,1,0)
const floor={nx:0,ny:1,nz:0}
const count=72

// Close-up anatomical silhouettes are authored in centimetres, with
// independently coloured lobes, sheaths, vessels, and exposed bone.
function geometry(type){
  const parts=[]
  function append(g,color){
    g=g.index?g.toNonIndexed():g
    g.deleteAttribute('uv')
    const p=g.attributes.position
    const rgb=new Float32Array(p.count*3)
    const dye=new T.Color(color)
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
      const tone=.77+.14*sin(y*1.35+x*.84+cos(z*2.35))+.09*cos(z*2.41-y*.8)
      rgb[3*i]=dye.r*tone;rgb[3*i+1]=dye.g*tone;rgb[3*i+2]=dye.b*tone
    }
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    parts.push(g)
  }
  function lobe(color,pos,size,tilt,warp=(x,y,z)=>[x,y,z]){
    const g=new T.SphereGeometry(1,19,14),p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const [x,y,z]=warp(p.getX(i),p.getY(i),p.getZ(i))
      const r=1+.035*sin(y*12+sin(z*9))*cos(x*9)+.022*cos(y*8+x*11)
      p.setXYZ(i,x*r*size[0],y*r*size[1],z*r*size[2])
    }
    g.computeVertexNormals()
    g.rotateZ(tilt);g.translate(...pos)
    append(g,color)
  }
  function vessel(color,r,coords){
    const path=new T.CatmullRomCurve3(coords.map(p=>new V(...p)))
    append(new T.TubeGeometry(path,coords.length*3,r,7,false),color)
  }
  if(type==='heart'){
    lobe(0x9b1920,[0,-1,0],[5.3,6.6,4.2],-.42,(x,y,z)=>[x*(.96+y*.29),y,z*(.9+.3*y)])
    lobe(0x78101b,[-2.8,2.1,0],[3.3,3.8,3.2],.37)
    lobe(0x76161d,[1.5,2,-1.7],[3.5,3.8,2.8],-.57)
    vessel(0xaf4640,1.04,[[0,3,-.4],[.3,6,-.9],[2.5,7.2,.3],[4,6.3,2]])
    vessel(0x59202b,.85,[[-3,2,1],[-3,4,0],[-4.8,6,-1]])
    vessel(0xb35c47,.26,[[-3,1,3],[.2,1.6,3.83],[-.3,-1,3.9],[-2,-3,3.1],[-2.3,-5,2.2]])
    vessel(0xa84637,.14,[[0,1.5,3.8],[1,-.3,3.8],[2,-1.2,3.4]])
  }else if(type==='lung'){
    const wedge=(x,y,z)=>[x*(1-.31*y),y-.11*x,z*(.9-.38*y)]
    lobe(0xab393a,[0,1.7,0],[4.8,8.35,4.65],.21,wedge)
    lobe(0x93262f,[.3,-4.6,.4],[5,4.35,5.1],-.32,wedge)
    lobe(0x7d1f24,[1.3,-3,-1.8],[4.1,5.4,3.2],-.21)
    vessel(0xbc7c6a,1.03,[[3,0,.5],[5,2,.8],[6.4,4,.7]])
    vessel(0x74202b,.57,[[1,-3,2],[4,0,1],[7,2,2]])
  }else if(type==='liver'){
    const shape=(x,y,z)=>[x,y*(1-x*.28)-.06*cos(x*5),z*(1-x*.21)]
    lobe(0x68141d,[-2,0,0],[8.8,5.8,3.6],.18,shape)
    lobe(0x831523,[5,.64,0],[6.1,4.2,2.91],.32,shape)
    vessel(0x921d26,.39,[[-6,-.8,3.5],[-3,.5,3.5],[-1,1,3.5],[1,3,2.4]])
  }else if(type==='kidney'){
    lobe(0x921924,[0,0,0],[3.4,5.8,3.2],.38,(x,y,z)=>[x-.55*y*y,y,z])
    vessel(0xbb685a,.45,[[1,0,1.2],[3,0,2],[4,-2,2],[6,-4,2.3]])
  }else if(type==='brain'){
    for(let k=0;k<2;k++){
      lobe(k?0xbb6460:0xab5456,[1.5*(k?1:-1),0,0],[2.4,3.6,4.8],k?.21:-.16,(x,y,z)=>{
        const r=.97+.1*sin(19*x+sin(11*y)+z*8)*cos(8*z+3*sin(y*5))
        return [r*x,r*y,r*z]
      })
    }
    vessel(0x8e2222,.35,[[0,.7,-3],[0,-1.5,0],[0,-3.4,1],[-.8,-5.7,3]])
  }else{
    // Fractured cortical slivers, marrow, and a thin strip of attached tissue.
    lobe(0xc79575,[0,.9,0],[1.24,5.45,1.19],.19,(x,y,z)=>[x*(.92+.19*cos(y*6)),y,.92*z])
    lobe(0xc9896b,[.52,-3.8,0],[1.85,1.55,1.42],-.35)
    lobe(0x890d15,[.79,-.08,.14],[1.4,3.9,1.41],.04)
    vessel(0x9f2521,.35,[[-1,-1,.3],[-1.3,1,-.3],[-1.9,3.6,.24],[0,6,.45]])
  }
  const geo=mergeGeometries(parts)
  geo.scale(.01,.01,.01)
  for(const piece of parts)piece.dispose()
  return geo
}

function coating(){
  const mat=new T.MeshStandardMaterial({roughness:.27,metalness:0,vertexColors:true})
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 localTissue;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      localTissue=position*100.;
    `)
    shader.fragmentShader='varying vec3 localTissue;\n'+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        vec3 p=localTissue;
        float folds=sin(p.x*3.1+sin(p.y*1.8)+p.z*.77)*cos(p.y*2.+p.z*1.1);
        float fine=sin(14.*p.x+sin(7.*p.z+folds*3.)+3.*p.y);
        float capillary=1.-smoothstep(.025,.16,abs(sin(p.x*.62+1.4*cos(p.y*.59)+p.z*.62+.16*folds)));
        diffuseColor.rgb*=.99+.13*folds+.051*fine;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.11,.0015,.004),capillary*.72);
        roughnessFactor=.205+.096*folds+.024*fine;
      `)
      .replace('#include <opaque_fragment>',`
        float fres=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),4.);
        vec3 refl=reflect(-normalize(vViewPosition),normal);
        float env=smoothstep(.22,.91,refl.y);
        outgoingLight+=vec3(.39,.52,.65)*env*(.064+.36*fres);
        outgoingLight+=diffuseColor.rgb*vec3(.17,.14,.12);
        #include <opaque_fragment>
      `)
  }
  return mat
}
const abdominal=['heart','lung','lung','liver','kidney','kidney','bone','bone','bone','bone']
export class Viscera{
  constructor(scene,fx){
    this.fx=fx
    this.list=[]
    this.meshes={}
    const mat=coating()
    for(const name of new Set([...abdominal,'brain'])){
      const mesh=new T.InstancedMesh(geometry(name),mat,count)
      mesh.count=0;mesh.frustumCulled=false;mesh.visible=false
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      scene.add(mesh)
      this.meshes[name]=mesh
    }
  }
  clear(){
    this.list.length=0
    for(const m of Object.values(this.meshes)){m.count=0;m.visible=false}
  }
  burst(g,e,origin,dir,high){
    const owner=g.actors[e.target],head=e.zone==='head',heavy=e.damage>=65
    const torso=e.zone==='body'
    if(!owner||g.graphics?.fragmentLife===0)return
    let n=torso?heavy?10:6:head?heavy?9:5:e.lost?4:1
    if(!high)n=Math.max(1,Math.ceil(n*.58))
    const angle=Math.atan2(dir.x,dir.z)+rand()*.84
    for(let i=0;i<n;i++){
      const type=torso?abdominal[i]:head&&i<Math.ceil(n*.61)?'brain':'bone'
      const bone=type==='bone',s=(heavy?1:.87)*(.79+rand()*.45)
      const t=angle+i*2.39996,force=(heavy?2.3:1.75)+rand()*2.2
      const shift=i%4===0?-1:.55
      const v=new V(sin(t)*force,(heavy?1.38:.76)+rand()*(heavy?3.29:2.33),cos(t)*force)
      v.addScaledVector(dir,shift)
      if(e.weapon===9)v.multiplyScalar(1.63)
      else if(e.weapon===8||e.weapon===2)v.addScaledVector(dir,-2.16)
      else if(e.weapon===4)v.multiplyScalar(1.27)
      const pos=origin.clone().addScaledVector(v,.009)
      const rotation=new T.Quaternion().random()
      const spin=new V(signed(),signed(),signed()).normalize()
      const size=new V(s,s,s)
      if(head&&!bone)size.multiplyScalar(.71+rand()*.37)
      if(bone)size.multiplyScalar(heavy?.99:.71)
      const r=({brain:.036,lung:.046,liver:.035,heart:.045,kidney:.031,bone:.012})[type]*size.x
      if(this.list.length===count)this.list.shift()
      const lifetime=owner.damage
      this.list.push({owner,lifetime,type,pos,v,rotation,spin,size,r,age:0,speed:signed()*20,rest:false,
        bounce:0,wet:0,squash:0})
    }
  }
  update(g,dt,high){
    for(const m of Object.values(this.meshes))m.count=0
    const limit=g.graphics?.fragmentLife??20
    let active=0
    const k=Math.max(1,Math.ceil(dt*65)),h=dt/k
    for(const item of this.list){
      const {owner,lifetime,pos,v,rotation,size,r,type}=item
      item.age+=dt
      if(item.age>=limit||g.cleanFx&&lifetime!==owner.damage||g.actors[owner.id]!==owner)continue
      this.list[active++]=item
      item.squash*=Math.exp(-dt*12)
      for(let i=0;i<k&&!item.rest;i++){
        v.y-=h*9.81
        next.copy(pos).addScaledVector(v,h)
        const hit=trace(g,pos,next)
        const land=groundY(g,next,pos.y+.02)
        if(hit||next.y<=land+r){
          if(hit){
            axis.set(hit.nx,hit.ny,hit.nz)
            pos.lerp(next,hit.time).addScaledVector(axis,.004)
          }else{
            axis.copy(up);pos.copy(next);pos.y=land+r
          }
          const normalSpeed=Math.min(0,v.dot(axis))
          v.addScaledVector(axis,-1.43*normalSpeed).multiplyScalar(type==='bone'?.75:.61)
          item.speed*=.46
          item.squash=Math.min(.46,-normalSpeed*.055)
          if(item.bounce++<3){
            point.copy(pos)
            if(!hit)point.y=land+.001
            this.fx.marks.add(g,point,hit||floor,5+(rand()*6|0),.24+7*r,.8)
            if(high)for(let j=0;j<7;j++)this.fx.emit(pos,2,signed()*1.7,rand()*1.45,signed()*1.7,.012+rand()*.026,.41)
            if(item.bounce===1)g.events.push({type:'organ',id:owner.id,x:pos.x,y:pos.y,z:pos.z,weight:r})
          }
          if(axis.y>.8&&(v.lengthSq()<.31||item.age>2.65)){
            item.rest=true
            if(!hit)pos.y=land+r
          }
        }else pos.copy(next)
        matrix.quaternion.setFromAxisAngle(item.spin,item.speed*h)
        rotation.premultiply(matrix.quaternion)
      }
      if(item.age>4&&item.bounce&&pos.y<=groundY(g,pos)+r+.006)item.rest=true
      if(item.rest){
        // Settle along the broadest face.
        matrix.rotation.set(pi*.5,0,owner.id+item.spin.z*7)
        rotation.slerp(matrix.quaternion,1-Math.exp(-dt*13))
      }else if((item.wet-=dt)<0){
        this.fx.emit(pos,2,v.x*.74,v.y*.72,v.z*.74,.024+rand()*.021,.7)
        item.wet=.024+rand()*.033
      }
      const mesh=this.meshes[type],factor=Math.min(1,(limit-item.age)/Math.min(1,limit*.22))
      const squash=item.squash
      matrix.position.copy(pos);matrix.quaternion.copy(rotation)
      matrix.scale.set(size.x*(1+squash*.36),size.y*(1-squash),size.z*(1+squash*.35)).multiplyScalar(factor)
      matrix.updateMatrix()
      mesh.setMatrixAt(mesh.count++,matrix.matrix)
    }
    this.list.length=active
    for(const m of Object.values(this.meshes)){
      m.visible=m.count>0
      if(m.visible){
        m.instanceMatrix.needsUpdate=true
        m.castShadow=high
      }else m.castShadow=false
    }
  }
}

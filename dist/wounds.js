import {Viscera} from './viscera.js'
import {groundY} from './fracture.js'
import {trace} from './fx-contact.js'
import * as T from './lib/three.module.min.js'

// Purely visual simulation in metres. None of the meshes below take part in
// hit tests, navigation or damage. All wounds retain the identity of the life
// they came from, including range targets which reset in place.
const V=T.Vector3,rand=Math.random,sin=Math.sin,cos=Math.cos,pi=Math.PI
const signed=()=>rand()*2-1, min=Math.min,max=Math.max,clamp=x=>min(1,max(0,x))
const UP=new V(0,1,0),floor={nx:0,ny:1,nz:0},splash=()=>4+(rand()*8|0)
const center=new V(),a=new V(),b=new V(),c=new V(),tmp=new V()
const tangent=new V(),normal=new V(),axis=new V(),cross=new V()
const rot=new T.Quaternion(),pose=new T.Object3D()
const cap=(list,entry,n)=>{if(list.length>=n)list.shift();list.push(entry)}
const dead=(g,p)=>p.owner.damage!==p.life||g.actors[p.owner.id]!==p.owner
// Respawning changes the animated skeleton, not the location of loose
// debris. Explicit training resets and round changes still clear both.
const looseExpired=(g,p)=>g.actors[p.owner.id]!==p.owner||g.cleanFx&&p.owner.damage!==p.life
const fade=(age,limit)=>clamp((limit-age)/min(1,.22*limit))
const bodyHidden=(g,p)=>!p.owner.alive&&p.owner.deadFor>=(g.graphics?.corpseLife??45)
export const maxJets=36,maxCoils=18,maxParts=156
const sides=8,maxRings=maxJets*35+maxCoils*72
const circle=Array.from({length:sides},(_,i)=>[cos(i*pi*2/sides),sin(i*pi*2/sides)])

// A single dynamic mesh with parallel transported frames for the liquid
// columns and the soft tissue. Positions and normals are rebuilt in place.
class Strands{
  constructor(scene){
    const geo=this.geometry=new T.BufferGeometry()
    const attr=(name,n)=>{
      const v=new T.BufferAttribute(new Float32Array(maxRings*sides*n),n)
      geo.setAttribute(name,v.setUsage(T.DynamicDrawUsage))
      return v
    }
    this.p=attr('position',3);this.n=attr('normal',3);this.uv=attr('vein',2)
    this.indices=new T.BufferAttribute(new Uint16Array(maxRings*sides*6),1)
    geo.setIndex(this.indices.setUsage(T.DynamicDrawUsage))
    this.sun={value:new V(.6,.65,.3)}
    const mat=new T.ShaderMaterial({
      uniforms:{sun:this.sun},side:T.DoubleSide,
      vertexShader:`
        attribute vec2 vein;
        varying vec3 N,P;
        varying vec2 U;
        void main(){
          P=position;N=normal;U=vein;
          gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        uniform vec3 sun;
        varying vec3 N,P;
        varying vec2 U;
        void main(){
          vec3 V=normalize(cameraPosition-P);
          vec3 n=normalize(N)*(gl_FrontFacing?1.:-1.);
          float stripe=sin(U.y*9.+n.y*6.+1.97*sin(U.y*4.+n.x*3.));
          float skin=U.x;
          vec3 liquid=vec3(.29,.0018,.0038);
          vec3 tissue=mix(vec3(.24,.009,.011),vec3(.52,.111,.076),.53+.47*stripe);
          vec3 color=mix(liquid,tissue,skin);
          float glint=pow(max(0.,dot(n,normalize(sun+V))),72.);
          float fres=pow(1.-clamp(dot(n,V),0.,1.),4.);
          float env=smoothstep(.15,.83,reflect(-V,n).y);
          vec3 light=vec3(.41,.44,.49)+max(0.,dot(n,sun))*vec3(.94,.77,.57);
          vec3 result=color*light*(.88+.12*stripe);
          result+=vec3(.32,.43,.57)*env*(.12+fres*.34)+vec3(1.,.87,.69)*glint*.81;
          gl_FragColor=vec4(result,1.);
          #include <colorspace_fragment>
        }`
    })
    const mesh=this.mesh=new T.Mesh(geo,mat)
    mesh.frustumCulled=false
    scene.add(mesh);this.reset()
  }
  reset(){this.i=0;this.j=0;this.mesh.visible=false;this.geometry.setDrawRange(0,0)}
  ring(pos,dir,radius,skin,u,first){
    tangent.copy(dir).normalize()
    if(tangent.lengthSq()<.5)tangent.copy(UP)
    if(first||Math.abs(axis.dot(tangent))>.97){
      axis.set(1,0,0)
      if(Math.abs(tangent.x)>.8)axis.set(0,0,1)
    }
    cross.crossVectors(tangent,axis).normalize()
    axis.crossVectors(cross,tangent).normalize()
    for(let k=0;k<sides;k++){
      const i=this.i++,j=k+1===sides?i-sides+1:i+1
      const xy=circle[k]
      normal.copy(axis).multiplyScalar(xy[0]).addScaledVector(cross,xy[1])
      const r=radius*(1+.064*sin(k*2+u*3.1))
      this.p.setXYZ(i,pos.x+normal.x*r,pos.y+normal.y*r,pos.z+normal.z*r)
      this.n.setXYZ(i,normal.x,normal.y,normal.z)
      this.uv.setXY(i,skin,u)
      if(first)continue
      this.indices.setXYZ(this.j,i-sides,j-sides,i)
      this.indices.setXYZ(this.j+3,i,j-sides,j)
      this.j+=6
    }
  }
  flush(){
    this.mesh.visible=this.j>0
    this.geometry.setDrawRange(0,this.j)
    if(!this.j)return
    for(const field of [this.p,this.n,this.uv,this.indices]){
      field.clearUpdateRanges()
      field.addUpdateRange(0,field===this.indices?this.j:this.i*field.itemSize)
      field.needsUpdate=true
    }
  }
}
function fragments(scene){
  // Uneven torn edges with a glossy wet layer over the muscle fibres.
  const geo=new T.SphereGeometry(1,22,17),v=geo.attributes.position,cols=[]
  for(let i=0;i<v.count;i++){
    const x=v.getX(i),y=v.getY(i),z=v.getZ(i)
    const fibre=sin(14*x+sin(y*4)+z*5)*sin(7*z-y*2)
    const r=1+.108*fibre+.18*cos(x*5-y*4+z*2)+.066*sin(y*13+z*5)
    v.setXYZ(i,x*r,y*r,z*r)
    const k=.48+.43*fibre
    cols.push(.15+.3*k,.002+k*k*.033,.003+.028*k*k)
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(cols,3))
  geo.computeVertexNormals()
  const mat=new T.MeshStandardMaterial({roughness:.245,metalness:0,vertexColors:true,side:T.DoubleSide})
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 woundLocal;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      woundLocal=position;
    `)
    shader.fragmentShader='varying vec3 woundLocal;\n'+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        vec3 p=woundLocal;
        float fibres=.5+.5*sin(p.z*26.+p.x*33.+sin(p.y*9.+cos(p.z*11.))*3.+sin(p.z*14.+p.y*6.))*sin(p.x*19.+p.y*12.);
        diffuseColor.rgb*=.57+.36*fibres;
        diffuseColor.rgb+=vec3(.11,.036,.027)*smoothstep(.8,1.,fibres)*smoothstep(-.3,1.,p.x);
        roughnessFactor=.18+fibres*.19;
      `)
      .replace('#include <opaque_fragment>',`
        float fres=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),4.);
        outgoingLight+=vec3(.16,.18,.22)*(.11+fres*.5)*smoothstep(-.33,.68,normal.y);
        #include <opaque_fragment>
      `)
  }
  const mesh=new T.InstancedMesh(geo,mat,maxParts)
  mesh.count=0;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(mesh)
  return mesh
}
export class Wounds{
  constructor(scene,fx){
    this.fx=fx
    this.strands=new Strands(scene)
    this.meat=fragments(scene)
    this.organs=new Viscera(scene,fx)
    this.clear()
  }
  clear(){
    this.jets=[];this.coils=[];this.parts=[]
    this.meat.visible=false;this.meat.count=0;this.strands.reset();this.organs.clear()
  }
  connect(binding,zone,node,origin,dir,size,speed,duration,cut=false){
    if(!node)return
    const inverse=node.getWorldQuaternion(new T.Quaternion()).invert()
    const local=origin?node.worldToLocal(origin.clone()):new V()
    const last=node.localToWorld(local.clone())
    cap(this.jets,{...binding,node,local,last,dir:dir.clone().normalize().applyQuaternion(inverse),
      size,speed,duration,cut,age:0,lag:0,wet:0,phase:rand()*1.7,trail:[],zone},maxJets)
  }
  tear(g,event,high){
    if(g.gore===false||!event.node)return
    const owner=g.actors[event.target]
    if(!owner)return
    const {x,y,z,dx,dy,dz,node,zone}=event
    const dir=new V(dx,dy,dz).normalize()
    const pos=new V(x,y,z),binding={owner,life:owner.damage,detached:event.detached}
    if(high||rand()<.48)this.connect(binding,zone,node,pos,dir,.012+rand()*.011,3+rand()*2.9,1.35+rand()*1.57,true)
    for(let i=0;i<(high?19:8)*(g.graphics?.density??1);i++){
      const v=1.44+rand()*3.2
      this.fx.emit(pos,2,v*dir.x+signed()*1.63,v*dir.y+rand()*2.11,v*dir.z+signed()*1.63,.011+rand()**3*.049,.84+rand()*.51)
    }
    this.fx.emit(pos,5,dir.x*.86,dir.y*.68+.2,dir.z*.86,.31+rand()*.41,.24,.68)
  }
  hit(g,e,actors,high){
    if(!actors||g.gore===false)return
    const owner=g.actors[e.target],rig=actors.rigs[e.target]
    if(!rig||!owner||!e.zone||e.id<0||e.weapon===-1||e.cause==='zone')return
    const binding={owner,life:owner.damage},zone=e.zone
    const severed=e.lost||(zone==='head'&&!e.hp&&e.rupture)
    const rupture=zone==='body'&&!e.hp&&e.damage>=36
    const force=e.damage>=65||e.weapon===9,major=severed||rupture||!e.hp
    const sign=zone[0]==='l'?-1:1,arm=zone.endsWith('a')
    const entry=new V(-(e.dx||0),-(e.dy||0),-(e.dz||0)).normalize()
    const jet=(...args)=>this.connect(binding,zone,...args)
    if(severed||rupture){
      const origin=rupture?rig.body.localToWorld(new V(0,.236,0)):new V(e.x,e.y,e.z)
      this.organs.burst(g,e,origin,entry,high)
    }
    if(severed){
      const stump=rig.stumps[zone],head=zone==='head'
      const out=head?new V(.18,1,.06):new V(arm?sign:sign*.75,arm?.24:-.66,-.32)
      out.applyQuaternion(rig.body.getWorldQuaternion(rot)).addScaledVector(entry,.34)
      if(head){
        // One source fixed to the body. Detached droplets fly independently
        // when the body rotates, without ribbons stretching between frames.
        jet(stump,null,out,.013,4.3,2.65,true)
      }else{
        jet(stump,null,out,.042,6.42,5.25,true)
        if(high)jet(stump,null,out.clone().add(new V(signed()*.9,.76,signed()*.84)),.018,5.62,3.8,true)
        if(high)jet(stump,null,out.clone().add(new V(signed()*.34,.57,signed()*.48)),.023,5.36,3.7,true)
        if(high)jet(stump,null,out.clone().add(new V(signed()*.25,-.63,signed()*.58)),.017,4.36,3.2,true)
      }
      const part=actors.fragments.find(f=>f.owner===owner&&f.zone===zone&&(!f.lifetime||f.lifetime===owner.lost))
      if(part){
        const shape=part.pivot.children[0]
        const nozzle=shape.children.at(-1)||shape
        this.connect({...binding,detached:true},zone,nozzle,null,new V(.1,head?-1:1,0).applyQuaternion(shape.getWorldQuaternion(rot)),.024,head?1.47:4.66,head?.39:2.68,true)
      }
    }else{
      const wound=rig.lastWound?.event===e?rig.lastWound:null
      const node=wound?.node||(zone==='body'?rig.body:rig.limbs[zone])
      const where=new V(e.x,e.y,e.z)
      // Clip box-corner hits onto the animated sleeve / boot rather than
      // welding them to an empty point in the conservative gameplay bounds.
      if(wound)node.localToWorld(where.copy(wound.local))
      else if(zone!=='body'&&zone!=='head'){
        node.worldToLocal(where)
        where.x=Math.max(-.082,min(.082,where.x));where.z=Math.max(-.09,min(.09,where.z))
        node.localToWorld(where)
      }
      entry.y+=.36
      entry.x+=signed()*.41;entry.z+=signed()*.41
      jet(node,where,entry,major?.033:.022,major?5.7:4.15,major?2.91:1.42)
      const side=new V(entry.z,signed()*.24,-entry.x).multiplyScalar(rand()<.5?1:-1)
      if(high||major)jet(node,where,entry.clone().addScaledVector(side,1.39).addScaledVector(UP,.29),
        major?.022:.014,major?5.2:3.37,major?2.4:.82)
      if(high&&major)jet(node,where,entry.clone().add(new V(.65*signed(),.5,.65*signed())),.012,4.7,1.34)
    }
    if(g.graphics?.fragmentLife===0)return
    const count=Math.ceil((severed?22:rupture?32:major?13:5)*(high?1:.48)*(g.graphics?.density??1))
    for(let i=0;i<count;i++){
      const speed=(.84+rand()*3.91)*(i%3?-1:1)
      const size=(.011+rand()**1.65*.039)*(force?1.31:major?1:.63)
      const pos=new V(e.x,e.y,e.z)
      const v=new V((e.dx||0)*speed+signed()*3.6,.68+rand()*3.94,(e.dz||0)*speed+signed()*3.61)
      v.multiplyScalar(e.weapon===9?1.6:e.weapon===4?1.21:1)
      const spin=new V(signed(),signed(),signed()).multiplyScalar(15)
      const scale=new V(size*(.6+rand()),size*(1+rand()),size*(.32+rand()*.45))
      cap(this.parts,{...binding,pos,scale,v,spin,age:0,angles:new T.Euler(),rest:false},maxParts)
    }
    if(rupture){
      const dir=new V(-(e.dx||0),0,-(e.dz||0)).normalize()
      if(!dir.lengthSq())dir.set(-sin(owner.yaw),0,-cos(owner.yaw))
      const side=new V(dir.z,0,-dir.x)
      const front=dir.clone().applyQuaternion(rig.body.getWorldQuaternion(rot).invert()).z<0
      const core=rig.body.localToWorld(new V(0,.215,front?-.147:.157))
      const anchor=rig.body.worldToLocal(core.clone())
      // The gaping fabric follows the body and remains connected to the base
      // of the strands during the fall.
      const offset=rig.body.getWorldQuaternion(rot).invert()
      for(let k=0;k<11;k++){
        const angle=k*2*pi/11
        const local=anchor.clone().add(tmp.copy(side).applyQuaternion(offset).multiplyScalar(cos(angle)*.102))
        local.y+=sin(angle)*.099
        const scale=new V(.049+rand()*.028,.024+rand()*.021,.037+rand()*.023)
        cap(this.parts,{...binding,pos:core.clone(),scale,age:0,angles:new T.Euler(0,0,angle),
          node:rig.body,local,rest:true},maxParts)
      }
      jet(rig.body,core,dir.clone().addScaledVector(UP,.59),.041,5.87,3.2,true)
      if(high)for(let k=0;k<3;k++){
        const axis=dir.clone().multiplyScalar(k===2?-1:1).addScaledVector(side,signed()*1.36)
        axis.y=.39+rand()*.95
        const base=core.clone().addScaledVector(side,signed()*.1).addScaledVector(UP,signed()*.081)
        jet(rig.body,base,axis,.021+rand()*.01,5.6+rand()*1.31,1.61+rand()*1.51,true)
      }
      // Expel the loose pieces without the long, permanent abdominal tether.
      for(let j=1;j<(high?force?7:4:force?4:2);j++){
        const loose=j>=2||(!force&&j===1)
        const nodes=[],n=loose?12+(rand()*15|0):13,scale=.68+rand()*.24,phase=rand()*6.28
        const angle=j*2.4+rand()*.51
        const drift=side.clone().multiplyScalar(cos(angle)*3.76).addScaledVector(dir,sin(angle)*2.65)
        drift.y=1.96+rand()*2.53
        for(let i=0;i<n;i++){
          const u=i/n,t=u*(loose?8:14)+phase
          const p=core.clone().addScaledVector(dir,u*(loose?.22:.34)).addScaledVector(side,(j?-.82:.8)*u*.2)
          p.addScaledVector(UP,.062*sin(t)).addScaledVector(side,.06*cos(t))
          const velocity=dir.clone().multiplyScalar(.73+u*.88+.47*cos(t))
            .addScaledVector(side,(j?-1:1)*(.98+u*.83)+.7*sin(t))
            .addScaledVector(UP,.9*cos(t)-.16)
          if(loose){
            velocity.multiplyScalar(.27).add(drift)
            velocity.y+=1.36*sin(t)+1.55*(u-.5)
            velocity.addScaledVector(side,cos(phase)*2.7*(u-.4))
          }
          nodes.push({p,last:p.clone().addScaledVector(velocity,-1/90),r:(.031+.005*cos(t*2.7))*scale})
        }
        const guards=[[rig.body,.009,.214],[rig.body,.22,.239],[rig.body,.42,.25]]
        for(const z of ['ll','rl'])if(!owner.lost[z]&&!rig.secondary?.[z])guards.push([rig.limbs[z],-.116,.14],[rig.limbs[z],-.31,.124])
        const hull=guards.map(([bone,y,r])=>({bone,y,r,pos:new V()}))
        cap(this.coils,{...binding,node:rig.body,anchor,nodes,hull:loose?[]:hull,phase,age:0,lag:0,scale,loose,wet:0},maxCoils)
      }
    }
  }
  droplets(g,j,dt,high){
    // Sample at fixed time intervals. A short impulse gives way to slower
    // discontinuous drops. Only the source follows the animated joint.
    const h=1/120
    center.copy(j.local)
    j.node.localToWorld(center)
    j.node.getWorldQuaternion(rot)
    j.lag+=dt
    const density=(g.graphics?.density??1)*(high?1:.53)
    const carry=Math.min(.32/Math.max(.001,dt),1.15/Math.max(.001,j.last.distanceTo(center)))
    c.copy(center).sub(j.last).multiplyScalar(carry)
    while(j.lag>=h&&j.age<j.duration){
      j.lag-=h;j.age+=h
      const t=j.age,r=clamp(1-t/j.duration)
      const beat=(t*1.75-.099*t*t+j.phase*.027)%1
      const pulse=Math.exp(-beat*9)+.19*Math.exp(-((beat-.27)**2)/.007)
      const flow=clamp((1.17*pulse+.10+Math.exp(-t*9))*r**1.3)
      j.wet+=density*(.061*r+flow*2.62)
      const n=Math.floor(j.wet)
      j.wet-=n
      if(!n)continue
      a.copy(center).lerp(j.last,clamp(j.lag/dt))
      b.copy(j.dir).applyQuaternion(rot)
      for(let k=0;k<n;k++){
        const speed=j.speed*(.06+.94*Math.sqrt(flow))*(.78+rand()*.31)
        const scatter=(.04+.28*flow)*(k===0?.43:1)
        const width=j.size*(.61+.94*rand())*(.75+.39*flow)
        this.fx.emit(a,2,b.x*speed+signed()*scatter+c.x,b.y*speed+signed()*scatter+c.y,
          b.z*speed+signed()*scatter+c.z,width,.69+rand()*.38,.87+.13*rand())
      }
    }
    j.last.copy(center)
    return j.age<j.duration
  }
  flow(g,j,dt,high){
    if(dead(g,j)||!j.node.parent||(!j.cut&&j.owner.lost[j.zone])||bodyHidden(g,j))return false
    if(j.detached&&j.age>=(g.graphics?.fragmentLife??20))return false
    if(j.zone==='head')return this.droplets(g,j,dt,high)
    const h=1/72,trail=j.trail,fx=this.fx
    center.copy(j.local)
    j.node.localToWorld(center)
    j.node.getWorldQuaternion(rot)
    j.lag+=dt
    while(j.lag>=h){
      j.lag-=h;j.age+=h;j.wet-=h
      const t=j.age,r=t/j.duration,pressure=clamp(1-r)
      const beat=.41+.72*Math.pow(.5+.5*cos(t*11.37+j.phase*.29),3)
      const k=j.speed*(.67*beat+.33)*Math.sqrt(pressure)
      a.copy(center).lerp(j.last,min(1,j.lag/dt))
      for(let i=trail.length-1;i>=0;i--){
        const q=trail[i],p=q.p,v=q.v
        q.t+=h
        if(q.t>q.life){trail.splice(i,1);continue}
        b.copy(p).addScaledVector(v,h);v.y-=h*9.81
        const hit=trace(g,p,b)
        const surface=groundY(g,b,p.y+.02)
        if(b.y<surface+.006||hit){
          if(hit)p.lerp(b,hit.time)
          else{p.copy(b);p.y=surface+.001}
          if(j.wet<=0){
            fx.marks.add(g,p,hit||floor,splash(),.14+.29*pressure,.75)
            if(!hit&&j.cut&&rand()<.32)fx.marks.add(g,p,floor,12+(rand()*4|0),.43+rand()*.32,.8)
            j.wet=.11
            if(high)for(let l=0;l<4;l++)fx.emit(p,2,signed()*.82,rand()*.85,signed()*.82,.018,.25)
          }
          trail.splice(i,1);continue
        }
        p.copy(b)
      }
      if(pressure<=0)continue
      const phase=t*22+j.phase
      b.copy(j.dir).applyQuaternion(rot).multiplyScalar(k)
      b.x+=.39*sin(phase);b.z+=.38*cos(phase*.72);b.y+=.32*sin(phase*.53)
      b.y+=j.cut?.47*pressure:.2*pressure
      const size=j.size*(.92+.19*sin(phase*1.53))*Math.sqrt(pressure)
      trail.unshift({p:a.clone(),v:b.clone(),t:0,life:.178+.223*pressure,r:size,phase})
      if(rand()<(high?.88:.36)){
        const scatter=.31+.44*pressure
        fx.emit(a,2,b.x+signed()*scatter,b.y+signed()*scatter,b.z+signed()*scatter,
          (.009+rand()**2*.026)*(.41+pressure),.92)
      }
      if(high&&rand()<.077*pressure)fx.emit(a,5,b.x*.23,.18,b.z*.23,.23+pressure*.21,.19,.38)
    }
    j.last.copy(center)
    for(let i=0;i<trail.length;i++){
      const q=trail[i],p=q.p,u=q.t/q.life
      a.copy(trail[i+1]?.p||p).sub(trail[i-1]?.p||center)
      const first=i===0||p.distanceToSquared(trail[i-1].p)>.029||(u>.51&&a.dot(q.v)>.02)
      const width=q.r*(1-.86*u*u)*(.94-.36*sin(u*29+q.phase))
      this.strands.ring(p,a,width,.04,q.phase,first)
    }
    return j.age<j.duration||trail.length>0
  }
  spill(g,l,dt){
    const life=g.graphics?.fragmentLife??20
    if(l.age+dt>=life||looseExpired(g,l)||!l.loose&&(dead(g,l)||l.owner.alive))return false
    const nodes=l.nodes,n=nodes.length
    const h=1/90,spacing=.035*l.scale
    if(!l.loose){center.copy(l.anchor);l.node.localToWorld(center)}
    l.age+=dt;l.lag+=dt
    if(!l.loose&&l.age>.13){l.loose=true;l.hull.length=0;nodes[0].last.copy(nodes[0].p)}
    for(const s of l.hull)s.bone.localToWorld(s.pos.set(0,s.y,0))
    // A pinned strand follows the torso. Loose strands have a free root,
    // so the blast can send them tumbling independently into the scenery.
    const free=l.loose?0:1
    while(l.lag>=h&&l.age<3.8){
      l.lag-=h
      if(!l.loose)nodes[0].p.copy(center)
      for(let i=free;i<n;i++){
        const {p,last,r}=nodes[i]
        nodes[i].base=groundY(g,p)
        a.copy(p).sub(last).multiplyScalar(p.y<nodes[i].base+r+.001?.77:.991)
        last.copy(p)
        p.add(a);p.y-=9.81*h*h
      }
      for(let pass=0;pass<5;pass++){
        for(let i=1;i<n;i++){
          const {p,r}=nodes[i],q=nodes[i-1].p
          a.copy(p).sub(q)
          const d=max(.00001,a.length())
          a.multiplyScalar((d-spacing)/d*(i===1&&!l.loose?1:.5))
          p.sub(a)
          if(i!==1||l.loose)q.add(a)
          if(pass===1||pass===4)for(const hull of l.hull){
            const len=tmp.copy(p).sub(hull.pos).lengthSq()
            const reach=hull.r+r*.7
            if(len<reach*reach&&len>1e-10)p.addScaledVector(tmp,reach/Math.sqrt(len)-1)
          }
          if(p.y<r+nodes[i].base)p.y=r+nodes[i].base
        }
      }
      l.wet-=h
      for(let i=free;i<n;i++){
        const {p,r,last,base}=nodes[i]
        // Keep a small amount of separation at the folds.
        for(let k=i+3;k<n;k++){
          const other=nodes[k]
          a.copy(p).sub(other.p)
          const len=a.lengthSq(),total=r+other.r
          if(len>=total*total||len<1e-10)continue
          a.multiplyScalar((total/Math.sqrt(len)-1)*.32)
          p.add(a);other.p.sub(a)
        }
        if(l.loose&&l.wet<=0&&i%5===0&&l.age<1.6){
          if(p.y<base+r+.001&&last.y>base+r+.001){
            tmp.copy(p);tmp.y=base+.001
            this.fx.marks.add(g,tmp,floor,splash(),.48,.57)
            l.wet=.11
          }else if(p.y>base+r+.03){
            this.fx.emit(p,2,signed()*.52,.06,signed()*.61,.029,.74)
            l.wet=.055
          }
        }
        if(p.y<base+r)p.y=base+r
        const hit=trace(g,last,p)
        if(hit){
          p.lerp(last,1-hit.time)
          p.x+=hit.nx*.002;p.y+=hit.ny*.002;p.z+=hit.nz*.002
        }
      }
    }
    const scale=fade(l.age,life)
    for(let i=0;i<n;i++){
      const {p,r}=nodes[i],left=nodes[max(0,i-1)].p,right=nodes[min(n-1,i+1)].p
      const u=i*.721+l.phase
      a.copy(right).sub(left)
      b.copy(p).multiplyScalar(.75).addScaledVector(left,.125).addScaledVector(right,.125)
      this.strands.ring(b,a,(i===n-1||l.loose&&i===0?.004:r)*scale,.61+.12*sin(u),u,i===0)
      if(i<n-1){
        a.copy(right).sub(p);b.copy(p).lerp(right,.5)
        this.strands.ring(b,a,(r+nodes[i+1].r)*.49*scale,.62,u+.36,false)
      }
    }
    return true
  }
  fragment(g,q,dt){
    if(q.age+dt>=(g.graphics?.fragmentLife??20)||looseExpired(g,q))return false
    if(q.node&&(dead(g,q)||bodyHidden(g,q)))return false
    q.age+=dt
    if(q.node)q.node.localToWorld(q.pos.copy(q.local))
    if(q.rest)return true
    const {pos:p,v,angles,spin,scale}=q
    const r=scale.z*.9
    v.y-=9.81*dt
    a.copy(p).addScaledVector(v,dt)
    const hit=trace(g,p,a)
    const surface=groundY(g,a,p.y+.02)
    if(hit||a.y<=surface+r){
      if(hit){
        p.lerp(a,hit.time)
        tmp.set(hit.nx,hit.ny,hit.nz)
        p.addScaledVector(tmp,.003)
      }else{
        p.copy(a);p.y=surface+r
        tmp.copy(UP)
      }
      v.addScaledVector(tmp,-1.34*min(0,v.dot(tmp))).multiplyScalar(.59)
      spin.multiplyScalar(.45)
      if(!hit&&v.lengthSq()<.47||q.age>2.5)q.rest=true
      if(!q.stained){
        b.copy(p)
        if(!hit)b.y=surface+.001
        this.fx.marks.add(g,b,hit||floor,splash(),scale.x*7+.1,.93)
        q.stained=true
      }
    }else p.copy(a)
    angles.x+=spin.x*dt;angles.y+=spin.y*dt;angles.z+=spin.z*dt
    if(q.rest&&p.y<=surface+r+.001){
      angles.x=pi*.5;angles.y=0
      p.y=surface+scale.z*.9
    }
    return true
  }
  update(g,dt,high,sun){
    if(g.gore===false){this.clear();return}
    const s=this.strands
    s.reset()
    if(sun)s.sun.value.copy(sun).normalize()
    this.jets=this.jets.filter(j=>this.flow(g,j,dt,high))
    this.coils=this.coils.filter(l=>this.spill(g,l,dt))
    s.flush()
    this.organs.update(g,dt,high)
    this.parts=this.parts.filter(q=>this.fragment(g,q,dt))
    this.meat.count=this.parts.length
    for(let i=0;i<this.parts.length;i++){
      const q=this.parts[i]
      pose.position.copy(q.pos);pose.rotation.copy(q.angles)
      if(q.node)pose.quaternion.premultiply(q.node.getWorldQuaternion(rot))
      pose.scale.copy(q.scale).multiplyScalar(fade(q.age,g.graphics?.fragmentLife??20))
      pose.updateMatrix()
      this.meat.setMatrixAt(i,pose.matrix)
    }
    this.meat.visible=this.parts.length>0
    if(this.parts.length)this.meat.instanceMatrix.needsUpdate=true
  }
}

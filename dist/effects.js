import {Tracks} from './tracks.js'
import * as T from './lib/three.module.min.js'
import {Burst} from './burst.js'
import {trace} from './fx-contact.js'
import {groundY} from './fracture.js'
import {Wounds} from './wounds.js'
import {Marks} from './impacts.js'
const burstCount=3680, hazeCount=1024, total=burstCount+hazeCount
const rnd=()=>Math.random()-.5
const hand=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3()
function charge(scene){
  const node=new T.Group()
  const geo=new T.BoxGeometry()
  const block=(color,x,y,z,w,h,d)=>{
    const part=new T.Mesh(geo,new T.MeshLambertMaterial({color}))
    part.scale.set(w,h,d);part.position.set(x,y,z);node.add(part);return part
  }
  block(0x171d24,0,.13,0,.66,.23,.49)
  for(const x of [-.22,.22])block(0xff9337,x,.14,0,.086,.258,.51)
  for(const x of [-.305,.305])block(0x677780,x,.248,0,.068,.07,.45)
  const blink=block(0xff3d1c,0,.27,0,.249,.06,.12)
  const light=new T.PointLight(0xff3611,0,2.7)
  light.position.y=.6
  node.add(light);scene.add(node)
  return (g,quality)=>{
    node.visible=g.phase==='planted'
    if(node.visible){
      node.position.set(g.bomb.x,g.bomb.y||0,g.bomb.z)
      const glow=g.beep/Math.max(.15,Math.min(1.1,g.time/16))>.75
      blink.material.emissive.setHex(glow?0xff5523:0x751205)
      light.intensity=quality&&glow?3:0
    }
  }
}
// Short-lived spray, ballistic drops, impact fragments and dust share a single points buffer.
const rand=Math.random,tau=Math.PI*2,floor={nx:0,ny:1,nz:0}
const RICOCHET=0,STONE=1,BLOOD=2,DUST=3,SMOKE=4,MIST=5,WOOD=6,FLASH=7,FIRE=8
const next=new T.Vector3(),spot=new T.Vector3()
const stainId=()=>4+Math.floor(rand()*8)
// The procedural island is not level. Align terrain marks with the local
// tangent and restrict corner clipping to the current neighbourhood.
const patchNormal={nx:0,ny:1,nz:0}
class TerrainMarks extends Marks{
  add(g,pos,n,id,size,ratio=1){
    if(g.mode!=='br')return super.add(g,pos,n,id,size,ratio)
    const {x,y,z}=pos
    if(!Number.isFinite(x+y+z))return
    const map=g.map
    if(n.ny>.9&&map?.ground&&Math.abs(y-map.ground(x,z))<.09){
      const h=Math.min(.39,Math.max(.061,size*.35))
      patchNormal.nx=(map.ground(x-h,z)-map.ground(x+h,z))/(2*h)
      patchNormal.nz=(map.ground(x,z-h)-map.ground(x,z+h))/(2*h)
      n=patchNormal
    }
    super.add(g,pos,n,id,size,ratio)
  }
}
function poolAt(g,x,z,ceiling){
  const pos={x,y:.001,z}
  pos.y+=groundY(g,pos,ceiling)
  return pos
}
// Author a lathed case in local metres. Revolvers keep their cases until
// the cylinder is opened, pump/bolt weapons wait for the return stroke.
const materialLimits=[520,480]
const turn=new T.Object3D(),debrisNormal=new T.Vector3(),tint=new T.Color()
function brassGeometry(){
  const path=[[0,-.020],[.0064,-.020],[.0064,-.0184],[.0052,-.018],
    [.0052,-.017],[.0061,-.016],[.0058,.013],[.0048,.015],[.0048,.02],
    [.0041,.02],[.0041,.011],[0,.011]]
  const geo=new T.LatheGeometry(path.map(([x,y])=>new T.Vector2(x,y)),10)
  const count=geo.attributes.position.count,colors=[]
  for(let i=0;i<count;i++){
    const j=i%path.length,k=j>8?.12:j===3?.48:j<3?1.26:1
    colors.push(k,k,k)
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  return geo
}
class Debris{
  constructor(scene){
    this.groups=[brassGeometry(),new T.IcosahedronGeometry(1,0)].map((geo,i)=>{
      const mat=new T.MeshStandardMaterial(i?{roughness:.87,flatShading:true}:
        {metalness:.52,roughness:.38,vertexColors:true})
      const mesh=new T.InstancedMesh(geo,mat,materialLimits[i])
      mesh.name=i?'Impact chips':'Spent cases'
      mesh.frustumCulled=false;mesh.count=0;mesh.visible=false
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      mesh.setColorAt(0,tint.setHex(0xffffff))
      mesh.instanceColor.setUsage(T.DynamicDrawUsage)
      scene.add(mesh)
      return {mesh,items:[],max:materialLimits[i]}
    })
  }
  clear(){
    for(const {mesh,items} of this.groups){mesh.count=items.length=0;mesh.visible=false}
  }
  spawn(index,p,v,size,color,radius,delay=0,owner=-1){
    const group=this.groups[index]
    if(group.items.length===group.max)group.items.shift()
    group.items.push({p,v,size,color,radius,owner,age:-delay,angle:rand()*tau,
      spin:15+rnd()*25,roll:rand()*tau,rest:false})
  }
  eject(g,e){
    const actor=g.actors[e.id],gun=e.weapon??actor.weapon
    const cylinder=gun===6,pair=gun===10,shell=gun===4||pair
    if(gun===9||(cylinder||pair)!==(e.type==='reload'))return
    const yaw=actor.yaw,c=Math.cos(yaw),s=Math.sin(yaw)
    const delay=pair?.24*(actor.reloadTime||2.65):gun===4?.256:gun===8?.35:gun===2?.335:cylinder?.81:0
    const w=shell?1.63:gun===7?.8:1
    const h=shell?1.55:gun===0||cylinder?.56:gun===8?1.4:1
    const n=pair?Math.max(0,2-actor.ammo):cylinder?Math.max(0,6-actor.ammo):1
    for(let i=0;i<n;i++){
      const side=pair?(i?.53:-.76):gun===7?0:cylinder?rnd()*1.5:1.16+rand()*1.63
      const up=pair?1.58+rand()*.35:gun===7?-1.6:cylinder?.21:1.14+rand()*.79
      const back=.44+rnd()*1.08
      const p=new T.Vector3(e.x+.144*c-.28*s,e.y-.209,e.z-.144*s-.28*c)
      const v=new T.Vector3(side*c+back*s,up,-side*s+back*c)
      this.spawn(0,p,v,new T.Vector3(w,h,w),shell?0xb22e14:0xeeb74e,.0064*w,delay,e.id)
    }
  }
  chips(e,density){
    const count=Math.max(1,Math.round(2*density))
    const wood=e.mat==='wood',steel=e.mat==='metal'
    for(let i=0;i<count;i++){
      const radius=.004+rand()*.01
      const pos=new T.Vector3(e.x+.011*e.nx,e.y+.011*e.ny,e.z+.011*e.nz)
      const push=1.31+rand()*2.12
      const v=new T.Vector3(e.nx*push+rnd()*1.6,e.ny*push+.51+rand()*1.5,e.nz*push+rnd()*1.6)
      const scale=new T.Vector3(radius*1.39,radius,radius*(wood?3.1:1.65))
      this.spawn(1,pos,v,scale,steel?0x68635a:wood?0x87552c:0xb4a281,radius)
    }
  }
  update(g,camera,dt,life){
    const slices=Math.max(1,Math.ceil(dt*48)),h=dt/slices
    for(const [index,group] of this.groups.entries()){
      const {mesh,items}=group
      let keep=0,num=0
      for(const item of items){
        const {p,v,radius,size}=item
        item.age+=dt
        if(item.age>=life)continue
        items[keep++]=item
        if(item.age<0)continue
        for(let i=0;i<slices&&!item.rest;i++){
          v.y-=9.81*h
          next.copy(p).addScaledVector(v,h)
          const hit=trace(g,p,next)
          const ground=groundY(g,next,p.y+.014)
          if(hit||next.y<=ground+radius){
            if(hit){
              debrisNormal.set(hit.nx,hit.ny,hit.nz)
              p.lerp(next,hit.time).addScaledVector(debrisNormal,radius)
            }else{
              debrisNormal.set(0,1,0);p.copy(next);p.y=ground+radius
            }
            v.addScaledVector(debrisNormal,-1.49*Math.min(0,v.dot(debrisNormal))).multiplyScalar(.69)
            item.spin*=.59
            if(debrisNormal.y>.64&&(v.lengthSq()<.069||item.age>2.1)){
              item.rest=true
              p.y=Math.max(ground+radius,p.y)
            }
          }else p.copy(next)
          item.roll+=item.spin*h
        }
        // The local viewmodel already draws the initial ejection.
        if(item.owner===g.view.id&&item.age<.52)continue
        // Do not submit millimetre-sized objects on the far side of the map.
        if(p.distanceToSquared(camera)>24*24)continue
        turn.position.copy(p)
        turn.rotation.set(item.rest?(index?0:Math.PI*.5):item.roll,item.angle,0,'YXZ')
        turn.scale.copy(size).multiplyScalar(Math.min(1,(life-item.age)/Math.min(.32,.18*life)))
        turn.updateMatrix()
        mesh.setMatrixAt(num,turn.matrix)
        mesh.setColorAt(num++,tint.setHex(item.color))
      }
      items.length=keep;mesh.count=num
      mesh.visible=num>0
      if(num)mesh.instanceColor.needsUpdate=mesh.instanceMatrix.needsUpdate=true
    }
  }
}

export class Effects{
  constructor(scene){
    this.debris=new Debris(scene)
    this.tracks=new Tracks(scene)
    this.charge=charge(scene)
    this.wounds=new Wounds(scene,this)
    this.burst=new Burst(scene)
    this.marks=new TerrainMarks(scene)
    this.flare=new T.PointLight(0xff9f40,0,6)
    scene.add(this.flare)
    this.pos=new Float32Array(total*3)
    this.vel=new Float32Array(total*3)
    this.fx=new Float32Array(total*4)
    this.pool=Array.from({length:total},()=>({}))
    this.geo=new T.BufferGeometry()
    for(const [name,arr,size] of [['position',this.pos,3],['motion',this.vel,3],['spec',this.fx,4]])
      this.geo.setAttribute(name,new T.BufferAttribute(arr,size).setUsage(T.DynamicDrawUsage))
    this.shader=new T.ShaderMaterial({
      uniforms:{focal:{value:1}},
      transparent:true,depthWrite:false,
      vertexShader:`
        attribute vec4 spec;
        attribute vec3 motion;
        uniform float focal;
        varying vec4 style;
        varying vec3 trajectory;
        void main(){
          vec4 mv=modelViewMatrix*vec4(position,1.);
          vec3 vel=mat3(modelViewMatrix)*motion;
          vec2 dir=vel.xy-vel.z*mv.xy/min(-.1,mv.z);
          float speed=length(dir);
          float k=(spec.z==2.||spec.z==0.||spec.z==6.)?1.+min(4.5,speed*.54):1.;
          trajectory=vec3(speed<.001?vec2(1.,0.):dir/speed,k);
          gl_Position=projectionMatrix*mv;
          gl_PointSize=clamp(focal*spec.x*k/max(.12,-mv.z),2.,260.);
          style=spec;
          style.y*=smoothstep(.085,.38,-mv.z);
        }`,
      fragmentShader:`
        varying vec4 style;
        varying vec3 trajectory;
        float hash(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
        float noise(vec2 p){
          vec2 l=floor(p),f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(hash(l),hash(l+vec2(1,0)),f.x),mix(hash(l+vec2(0,1)),hash(l+1.),f.x),f.y);
        }
        void main(){
          vec2 q=vec2(1.,-1.)*(gl_PointCoord*2.-1.);
          vec2 uv=vec2(dot(q,trajectory.xy),dot(q,vec2(-trajectory.y,trajectory.x))*trajectory.z);
          float r=dot(uv,uv);
          if(r>1.) discard;
          vec3 tint;
          float alpha=style.y;
          if(style.z==0.){
            tint=mix(vec3(1.,.24,.006),vec3(3.,1.72,.38),smoothstep(-.8,.65,uv.x));
            alpha*=(1.-r);
          }else if(style.z==1.||style.z==6.){
            if(r>.55+.35*noise(uv*4.+style.ww))discard;
            tint=(style.z==1.?vec3(.62,.49,.33):vec3(.27,.12,.038))*(.87+.34*uv.y);
          }else if(style.z==2.){
            float fine=noise(uv*vec2(4.3,1.7)+style.w);
            uv.y*=1.32-.46*uv.x;
            uv.y+=(fine-.5)*.51;
            float b=dot(uv,uv)+(fine-.5)*.66;
            tint=mix(vec3(.032,.0003,.0009),vec3(.36,.004,.002),.46+.33*uv.y+fine*.22);
            vec2 glint=(uv-vec2(.22,.41))*vec2(.6,1.8);
            tint+=vec3(.38,.17,.12)*exp(-55.*dot(glint,glint));
            alpha*=1.-smoothstep(.59,.98,b);
          }else if(style.z==8.){
            // Curl the fuel pockets into cooling, smoke-darkened edges.
            float age=1.-clamp(alpha,0.,1.);
            vec2 field=uv*2.9+vec2(style.w,.77*style.w)-vec2(.37,2.1)*age;
            float v=noise(field)+.57*noise(field*2.16)+.28*noise(field*4.74);
            float heat=1.19-r*.54+v*.78-1.63*age;
            tint=mix(vec3(.051,.042,.034),vec3(.39,.052,.003),smoothstep(.05,.46,heat));
            tint=mix(tint,vec3(3.1,.63,.023),smoothstep(.46,1.18,heat));
            tint=mix(tint,vec3(4.,2.9,1.3),smoothstep(1.09,1.56,heat));
            alpha*=smoothstep(-.46,.17,v*.55-r)*(1.-r);
          }else if(style.z==7.){
            alpha*=pow(max(0.,1.-r),3.);tint=vec3(4.,1.35,.17);
          }else{
            float grain=noise(uv*3.4+style.ww)*.62+noise(uv*8.6+style.ww)*.28+noise(uv*18.3+style.ww)*.1;
            tint=style.z==3.?vec3(.72,.60,.46):style.z==4.?vec3(.19,.17,.15):vec3(.126,.001,.002);
            alpha*=smoothstep(.07,.67,grain-.33*r)*(1.-r);
          }
          gl_FragColor=vec4(tint,alpha);
          #include <colorspace_fragment>
        }`
    })
    const points=new T.Points(this.geo,this.shader)
    points.frustumCulled=false;points.renderOrder=10;scene.add(points)
    this.lineGeo=new T.BufferGeometry()
    this.linePos=new T.BufferAttribute(new Float32Array(24*6),3).setUsage(T.DynamicDrawUsage)
    this.lineGeo.setAttribute('position',this.linePos)
    const line=new T.LineSegments(this.lineGeo,new T.LineBasicMaterial({color:0xffe6ae,transparent:true,opacity:.77,depthWrite:false,blending:T.AdditiveBlending}))
    line.frustumCulled=false;scene.add(line)
    this.clear()
  }
  clear(){
    this.debris.clear()
    this.tracks.reset()
    this.hazeIndex=0
    this.density=1
    this.linger=null
    this.tracers=[];this.next=0;this.wounds.clear();this.burst.reset();this.marks.reset();this.flare.intensity=0
    for(const p of this.pool)p.t=0
  }
  emit(e,kind,vx,vy,vz,size,life,opacity=1){
    if(this.linger===0&&kind!==BLOOD&&kind!==MIST)return
    // A separate ring keeps a burst of droplets from instantly recycling
    // all the persistent smoke. Age always stays finite, even at infinity.
    const air=kind===DUST||kind===SMOKE
    const p=this.pool[air?burstCount+this.hazeIndex++%hazeCount:this.next++%burstCount]
    p.air=air;p.age=0;p.muzzle=e===hand
    p.x=e.x;p.y=e.y;p.z=e.z;p.dx=vx;p.dy=vy;p.dz=vz
    p.t=p.life=life;p.size=size;p.kind=kind;p.opacity=opacity
    p.soft=kind===MIST||kind===DUST||kind===SMOKE||kind===FLASH||kind===FIRE
  }
  plume(e,kind,count,scale){
    const smoke=kind===SMOKE
    count=Math.max(1,Math.round(count*this.density))
    for(let i=0;i<count;i++){
      const n=rand()*.68
      this.emit(e,kind,(rnd()*.85+(e.nx||0)*n)*scale,(.15+rand()*.6)*scale,
        (rnd()*.85+(e.nz||0)*n)*scale,(.54+rand()*.7)*scale,
        (smoke?.7:.35)*(1+rand())*Math.sqrt(scale),kind===MIST?.63:.45)
    }
  }
  spray(g,e,high){
    const big=e.lost||!e.hp||e.damage>=65
    const scale=big?1.54:e.pellet!=null?.62:1.04
    const count=Math.floor((high?83:29)*scale*scale*this.density)
    // The main spray follows the bullet. Slower, wider droplets travel back towards entry.
    for(let i=0;i<count;i++){
      const theta=tau*rand(),spread=rand()*2.9*scale,force=(i%3?1:-.7)*(.48+rand()*5.6)
      this.emit(e,BLOOD,e.dx*force+Math.sin(theta)*spread,e.dy*force+.6+rnd()*4.1*scale,
        e.dz*force+Math.cos(theta)*spread,(.008+rand()**4*.059)*scale,.55+rand()*.52)
    }
    this.plume(e,MIST,high?6:3,.72*scale)
    const victim=g.actors[e.target]
    const ceiling=(victim?.y??e.y)+.16
    if(e.lost){
      this.marks.add(g,poolAt(g,e.x,e.z,ceiling),floor,stainId(),1.04,.81)
      this.marks.add(g,poolAt(g,e.x+.23*e.dx,e.z+.23*e.dz,ceiling),floor,12+Math.floor(rand()*4),.72,.8)
    }
    if(!e.hp){
      const offsetX=.31*Math.sin(victim.yaw),offsetZ=.31*Math.cos(victim.yaw)
      this.marks.add(g,poolAt(g,victim.x+offsetX,victim.z+offsetZ,ceiling),floor,12+Math.floor(rand()*4),2.21,.91)
      this.marks.add(g,poolAt(g,victim.x+.58*e.dx,victim.z+.58*e.dz,ceiling),floor,12+Math.floor(rand()*4),1.52,.83)
    }
    // A close backstop catches the fine spray before the larger droplets land.
    next.set(e.x+e.dx*3.8,e.y+e.dy*3.8-.22,e.z+e.dz*3.8)
    const hit=g.wall(e,next,1)
    if(hit){
      spot.copy(e).lerp(next,hit.time)
      if(spot.y>groundY(g,spot)+.025)this.marks.add(g,spot,hit,stainId(),(.85+rand()*.32)*scale,.76)
    }
  }
  impact(g,e,high){
    const m=e.mat==='metal',w=e.mat==='wood'
    this.marks.add(g,e,e,m?2:w?1:0,(w?.148:.113)+rand()*.04)
    const kind=m?RICOCHET:w?WOOD:STONE
    const count=Math.round((high?m?23:14:7)*this.density)
    for(let i=0;i<count;i++){
      const force=.83+rand()*(m?8:3)
      this.emit(e,kind,rnd()*3.4+force*e.nx,force*e.ny+1.15+rnd()*2.9,rnd()*3.4+force*e.nz,
        (m?.012:.018)+rand()*.027,.14+.32*rand())
    }
    if(m)this.emit(e,FLASH,0,.1,0,.43,.09)
    if(this.fragmentLife&&e.pellet==null&&spot.copy(e).distanceToSquared(this.eye)<28*28)
      this.debris.chips(e,this.density)
    this.plume(e,w?SMOKE:DUST,m?2:high?5:3,m?.34:.69)
  }
  detonate(g,e,high){
    const base=groundY(g,e,e.y+.08)
    const rocket=e.weapon===9
    const force=rocket?.88:1
    this.flare.position.set(e.x,Math.max(e.y+.53,base+1.06),e.z)
    this.flare.intensity=rocket?198:162
    this.plume(e,SMOKE,high?19:8,4.73*force)
    if(e.y-base<2.6){
      const origin=poolAt(g,e.x,e.z,e.y+.1)
      this.marks.add(g,origin,floor,0,2.48*force)
      // Broad, low ring of soil striations near ground contacts.
      for(let i=0;i<(high?45:24)*this.density;i++){
        const angle=i*2.399963,rad=(3.9+rand()*5.1)*force
        this.emit(origin,DUST,Math.cos(angle)*rad,.55+rand()*1.23,Math.sin(angle)*rad,
          1.37+rand()*1.88,.53+rand()*.63,.58)
      }
    }
    for(let i=0;i<(high?112:57)*this.density;i++){
      const speed=(7+rand()*18)*force,t=i*2.39996
      this.emit(e,i%5?RICOCHET:STONE,speed*Math.sin(t),rand()*16,speed*Math.cos(t),.039+rand()*.077,.32+rand()*1.01)
    }
    for(let i=0;i<(high?21:10)*this.density;i++){
      const t=2.39996*i,k=rand()*6.6*force
      this.emit(e,FIRE,k*Math.sin(t),1+rand()*6.6,k*Math.cos(t),2.3+rand()*2.9,.38+rand()*.61)
    }
    this.emit(e,FLASH,0,.7,0,11,.166)
  }
  motion(g,dt){
    for(const p of this.pool){
      if(p.t<=0)continue
      p.age+=dt
      const limit=p.air?(this.linger??p.life):p.life
      if((this.linger===0&&p.kind!==BLOOD&&p.kind!==MIST)||p.age>=limit){p.t=0;continue}
      // Flashes and sparks cool naturally. Persistent airborne material
      // expands on its normal time scale, then slows to a residual haze.
      if(p.air&&this.linger!=null){
        const residue=p.muzzle?.006:.086
        p.t=p.life*Math.min(1,Math.max(residue,1-p.age/p.life),(limit-p.age)/Math.min(.87,.31*limit))
        if(limit>p.life){
          const resistance=Math.exp(-dt*1.69/p.life)
          p.dx*=resistance;p.dy*=resistance;p.dz*=resistance
        }
      }else p.t=p.life-p.age
      const blood=p.kind===BLOOD
      if(g.gore===false&&(blood||p.kind===MIST)){p.t=0;continue}
      const dy=p.soft?0:9.81*dt
      next.set(p.x+p.dx*dt,p.y+(p.dy-.5*dy)*dt,p.z+p.dz*dt)
      p.dy-=dy
      const groundAt=p.soft?0:groundY(g,next,p.y+.01)
      if(blood){
        const hit=trace(g,p,next)
        const floorTime=next.y<=groundAt?Math.min(1,Math.max(0,(p.y-groundAt)/Math.max(.00001,p.y-next.y))):2
        if(hit||floorTime<=1){
          const ground=floorTime<=(hit?.time??1)
          spot.copy(p).lerp(next,ground?floorTime:hit.time)
          if(ground)spot.y=groundAt+.001
          if(p.size>.031||rand()<.18)this.marks.add(g,spot,ground?floor:hit,stainId(),p.size*(3.75+rand()*4.15),.68+rand()*.26)
          p.t=0
          continue
        }
      }else if(!p.soft&&next.y<groundAt){next.y=groundAt+.008;p.dy=-p.dy*.4;p.dx*=.76;p.dz*=.76}
      p.x=next.x;p.y=next.y;p.z=next.z
    }
  }
  frame(g,c,dt,high,height,actors){
    if(g.round!==this.round||g.cleanFx){this.clear();this.round=g.round;g.cleanFx=false}
    this.linger=g.graphics?.particleLife??null
    this.density=g.graphics?.density??1
    this.fragmentLife=g.graphics?.fragmentLife??20
    this.eye=c.position
    const smoke=this.linger===0?0:this.density
    if(c.userData)c.userData.smoke=smoke
    if(actors?.weaponCamera?.userData)actors.weaponCamera.userData.smoke=smoke
    if(!this.fragmentLife)this.debris.clear()
    this.marks.update(g,dt)
    this.tracks.advance(g,c,dt,high)
    this.charge(g,high)
    this.flare.intensity*=Math.exp(-dt*32)
    this.motion(g,dt)
    this.burst.advance(dt)
    this.tracers=this.tracers.filter(t=>(t.life-=dt)>0)
    const spaced=g.mode==='br'||g.mode==='siege'
    for(const e of g.events){
      const d2=spaced?(e.x-c.position.x)**2+(e.y-c.position.y)**2+(e.z-c.position.z)**2:0
      if(d2>105*105&&e.type!=='explode'&&e.id!==g.view.id&&e.target!==g.view.id)continue
      let detailed=high&&d2<41*41
      if(g.mode==='siege'&&e.type==='hit'&&e.mat==='body'&&e.target!==g.view.id&&e.id!==g.view.id&&d2>49){
        // An off-screen room does not need hundreds of simulated drops.
        if(g.wall(c.position,e,.975)){
          if(d2>16*16)continue
          detailed=false
        }
      }
      if(e.type==='penetration'){
        // A penetration event represents the pair of entry and exit wounds.
        this.impact(g,e,detailed)
        this.impact(g,{...e,x:e.tx,y:e.ty,z:e.tz,nx:-e.nx,ny:-e.ny,nz:-e.nz},detailed)
      }
      if(e.type==='hit'){
        if(e.id<0||e.weapon===-1||e.cause==='zone'||e.mat==='body'&&(!g.actors[e.target]||!e.zone))continue
        if(d2>48*48&&e.mat==='body'&&g.gore!==false){this.plume(e,MIST,3,.83);continue}
        if(e.mat==='body'?g.gore!==false:this.linger!==0)this.burst.hit(e,detailed,this.density)
        if(e.mat!=='body')this.impact(g,e,detailed)
        else if(g.gore!==false){this.spray(g,e,detailed);this.wounds.hit(g,e,actors,detailed)}
        else this.plume(e,DUST,4,.46)
      }
      if(e.type==='tear'&&d2<52*52)this.wounds.tear(g,e,detailed)
      if(e.type==='explode'&&d2<240*240)this.detonate(g,e,detailed)
      if(this.fragmentLife&&(e.type==='shot'||e.type==='reload')&&g.actors[e.id]&&
         spot.copy(e).distanceToSquared(c.position)<28*28)this.debris.eject(g,e)
      if(e.type==='shot'){
        if(!g.actors[e.id])continue
        const first=e.id===g.view.id
        if(first){
          hand.set(.115,-.106,-.74).applyMatrix4(c.matrixWorld)
          if(high)this.plume(hand,DUST,2,.19)
        }else hand.set(e.x-.57*Math.sin(g.actors[e.id].yaw),e.y-.2,e.z-.57*Math.cos(g.actors[e.id].yaw))
        if(high&&this.flare.intensity<8){this.flare.position.copy(hand);this.flare.intensity=[1.7,2.4,5,5.4,6.2,3.4,3.7,1.9,6.5,9.3,7.4][e.weapon]||2}
        if(e.weapon===9||!Number.isFinite(e.tx+e.ty+e.tz))continue
        a.copy(hand);b.set(e.tx,e.ty,e.tz)
        const f=.23+rand()*.58
        this.tracers.push({life:.044,from:a.lerp(b,first?.09:f*.35).clone(),to:b.clone().lerp(hand,.09)})
      }
    }
    this.debris.update(g,c.position,dt,this.fragmentLife)
    this.burst.update(g)
    this.wounds.update(g,dt,high,c.userData?.sun)
    let i=0
    for(const p of this.pool){
      if(p.t<=0)continue
      const r=p.t/p.life
      this.pos[3*i]=p.x;this.pos[3*i+1]=p.y;this.pos[3*i+2]=p.z
      this.vel[3*i]=p.dx;this.vel[3*i+1]=p.dy;this.vel[3*i+2]=p.dz
      this.fx[4*i]=p.size*(p.soft?1.37-r:r*.51+.57)
      this.fx[4*i+1]=p.opacity*(p.soft?r:Math.min(1,3.6*r))
      this.fx[4*i+2]=p.kind;this.fx[4*i+3]=p.life*13
      i++
    }
    this.geo.setDrawRange(0,i)
    if(i)for(const attr of Object.values(this.geo.attributes)){
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,i*attr.itemSize)
      attr.needsUpdate=true
    }
    this.shader.uniforms.focal.value=height*.5*c.projectionMatrix.elements[5]
    i=0
    for(const t of this.tracers.slice(-24)){
      this.linePos.setXYZ(i++,t.from.x,t.from.y,t.from.z)
      this.linePos.setXYZ(i++,t.to.x,t.to.y,t.to.z)
    }
    this.lineGeo.setDrawRange(0,i)
    if(i)this.linePos.needsUpdate=true
  }
}

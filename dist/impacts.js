import {closeBoxes} from './fx-contact.js'
// Even completely removed panels must not receive free-floating decals.
const panelsByMap=new WeakMap()
function panelsAt(map,pos){
  let index=panelsByMap.get(map)
  if(!index){index=new Map();panelsByMap.set(map,index)}
  const x=Math.floor(pos.x*.5),z=Math.floor(pos.z*.5),key=x*1024+z
  let list=index.get(key)
  if(!list){
    list=map.panels.filter(p=>Math.abs(p.x-2*x-1)<p.w*.5+1.02&&Math.abs(p.z-2*z-1)<p.d*.5+1.02)
    index.set(key,list)
  }
  return list
}
import * as T from './lib/three.module.min.js'

// One atlased draw for all surface impacts. Geometry stays in world space.
// Reserve independent rings for bullet marks, broad pools and fine spray.
// A single nearby burst produces many hundreds of small droplets.
const budgets=[1280,1280,3584],capacity=budgets.reduce((a,b)=>a+b)
const random=Math.random, tau=Math.PI*2
const forward=new T.Vector3(0,0,1),normal=new T.Vector3(),pose=new T.Object3D()
function atlas(){
  const cell=256,canvas=document.createElement('canvas')
  canvas.width=canvas.height=4*cell
  const p=canvas.getContext('2d')
  function oval(x,y,w,h,t,color){
    p.fillStyle=color;p.beginPath();p.ellipse(x,y,w,h,t,0,tau);p.fill()
  }
  function stain(x,y,r,irregular,color){
    p.fillStyle=color;p.beginPath()
    const phase=random()*tau
    for(let i=0;i<80;i++){
      const t=i*tau/80
      const k=r*(1+irregular*(Math.sin(t*7+phase)*.31+Math.cos(t*3-phase)*.44+random()*.45))
      p.lineTo(x+k*Math.cos(t),y+k*Math.sin(t))
    }
    p.closePath();p.fill()
  }
  for(let id=0;id<16;id++){
    p.save()
    p.translate(cell*(id%4+.5),cell*(Math.floor(id/4)+.5))
    p.beginPath();p.rect(-124,-124,248,248);p.clip()
    if(id<4){
      // Dusty limestone chips, wood grain, and bright shaved metal.
      const color=['#c9ac82','#90623e','#bdc6c7','#c2ad92'][id]
      const gradient=p.createRadialGradient(0,0,19,0,0,115)
      gradient.addColorStop(0,'#1a1109a7');gradient.addColorStop(1,'#291d1500')
      oval(0,0,115,115,0,gradient)
      if(id===1)p.scale(.64,1.22)
      stain(0,0,53,.42,color)
      for(let j=0;j<57;j++){
        const angle=random()*tau,r=35+random()*57
        oval(Math.cos(angle)*r,Math.sin(angle)*r,1+random()*13,1+random()*3,angle,random()<.45?color:'#2d211b98')
      }
      stain(0,-2,41,.25,'#443531');stain(0,-4,33,.24,'#1d1714');stain(0,-10,23,.29,'#090905')
    }else{
      const pool=id>=12, red=()=>['#630708','#500406','#6d0a0a','#77110d','#400407'][Math.floor(random()*5)]
      stain(0,0,pool?67:26+random()*11,pool?.24:.56,red())
      const n=pool?58:145
      for(let j=0;j<n;j++){
        const theta=random()*tau
        const c=Math.cos(theta),s=Math.sin(theta)
        const r=pool?random()*77:114*Math.pow(random(),1.28)
        const w=(pool?3+random()**1.5*19:(.7+Math.pow(random(),3)*8)*(1-r/157))
        const len=w*(pool?1.31:1+random()*1.5)
        oval(c*r,s*r,len,w,theta,red())
        if(j%7===0){
          oval(c*(r+7),s*(r+7),w*.88,w*.32,theta,'#da37312b')
          if(!pool)oval(c*r*.73,s*r*.73,r*.32,w*.43,theta,red())
        }
      }
      if(id>=8&&!pool){
        // Longer gravity streaks are reserved for fresh hits on vertical faces.
        for(let i=0;i<16;i++){
          const x=(random()-.5)*95,w=.7+random()*1.8
          const d=23+random()**1.25*91
          const ink=red()
          p.beginPath()
          p.moveTo(x,1)
          p.bezierCurveTo(x+2,18,x-1,d*.77,x,d)
          p.lineWidth=w
          p.strokeStyle=ink
          p.stroke()
          oval(x,d,w*.88,w*1.52,0,ink)
        }
      }
      if(pool){
        stain(0,0,59,.42,'#430103ba')
        for(let i=0;i<225;i++){
          const a=random()*tau,d=64+random()*49
          oval(Math.cos(a)*d,Math.sin(a)*d,.41+random()**2*4.3,.51+random()*1.7,a,red())
        }
        for(let i=0;i<10;i++)oval((random()-.5)*91,(random()-.5)*88,4+12*random(),.7,random()*.3,'#ec7b643f')
      }
    }
    p.restore()
  }
  const texture=new T.CanvasTexture(canvas)
  texture.colorSpace=T.SRGBColorSpace
  texture.anisotropy=4
  return texture
}

export class Marks {
  constructor(scene){
    const geometry=new T.PlaneGeometry()
    const fields=this.fields=new T.InstancedBufferAttribute(new Float32Array(4*capacity),4)
    fields.setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('record',fields)
    // A single byte per destructible cell clips existing splashes as holes
    // open. All stains still use one instanced draw, including in the cellar.
    this.coords=new T.InstancedBufferAttribute(new Float32Array(4*capacity),4).setUsage(T.DynamicDrawUsage)
    this.grid=new T.InstancedBufferAttribute(new Float32Array(3*capacity),3).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('panelFrame',this.coords)
    geometry.setAttribute('panelGrid',this.grid)
    const uniforms=this.uniforms={stamps:{value:atlas()},support:{value:null},time:{value:0},enabled:{value:1},lifetime:{value:90},cutoff:{value:-1}}
    const material=new T.ShaderMaterial({
      uniforms,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,transparent:true,
      vertexShader:`
        attribute vec4 record;
        attribute vec4 panelFrame;
        attribute vec3 panelGrid;
        varying vec2 cell;
        varying vec3 grid;
        uniform float time,lifetime,cutoff;
        varying vec2 st;
        varying vec3 data;
        varying vec3 worldPoint;
        varying vec3 facing;
        void main(){
          float age=max(0.,time-record.y);
          if(record.y<cutoff){
            gl_Position=vec4(2.,2.,2.,1.);
            return;
          }
          vec3 point=position;
          float k=record.x>=12.?.3+.7*smoothstep(.04,1.75,age):1.;
          point.xy*=k;
          if(record.w>.5)point.y*=.54+.46*smoothstep(.03,1.15,age);
          worldPoint=(instanceMatrix*vec4(point,1.)).xyz;
          facing=mat3(instanceMatrix)*normal;
          grid=panelGrid;
          vec2 plane=abs(facing.x)>.5?worldPoint.zy:abs(facing.y)>.5?worldPoint.xz:worldPoint.xy;
          cell=(plane-panelFrame.xy)*panelFrame.zw;
          vec4 mv=viewMatrix*vec4(worldPoint,1.);
          gl_Position=projectionMatrix*mv;
          st=(vec2(mod(record.x,4.),3.-floor(record.x/4.))+uv)/4.;
          data=vec3(record.x,age,record.z);
        }`,
      fragmentShader:`
        uniform sampler2D stamps;
        uniform sampler2D support;
        varying vec2 cell;
        varying vec3 grid;
        uniform float enabled,lifetime;
        varying vec2 st;
        varying vec3 data;
        varying vec3 worldPoint;
        varying vec3 facing;
        void main(){
          vec2 uv=st;
          // Uneven edges and a shared reflection across overlapping pools.
          vec2 q=worldPoint.xz+worldPoint.yy*vec2(.73,.22);
          vec3 a=fract(vec3(floor(q*282.).xyx)*.1031);
          a+=dot(a,a.yzx+33.33);
          float grain=fract((a.x+a.y)*a.z)-.5;
          float d=sin(q.x*59.+sin(23.*q.y))*sin(q.y*48.-q.x*22.);
          if(data.x>=4.)uv+=vec2(.00067*grain+.0016*d,.0014*grain+.0012*d);
          vec4 spot=texture2D(stamps,uv);
          if(spot.a<.02)discard;
          if(grid.x>0.){
            vec2 ij=floor(cell);
            if(any(lessThan(ij,vec2(0.)))||any(greaterThanEqual(ij,grid.xy)))discard;
            int addr=int(grid.z+ij.y*grid.x+ij.x+.5);
            if(texelFetch(support,ivec2(addr%512,addr/512),0).r==0.)discard;
          }
          if(data.x>=4.){
            spot.a*=enabled;
            float fresh=1.-smoothstep(1.,24.,data.y);
            vec3 normal1=normalize(facing+vec3(d,.03,d+grain)*.031);
            vec3 eye=normalize(cameraPosition-worldPoint);
            float reflectivity=pow(1.-clamp(dot(eye,normal1),0.,1.),4.);
            vec3 reflected=reflect(-eye,normal1);
            float lum=pow(max(0.,dot(reflected,normalize(vec3(.919,.462,.397)))),84.);
            vec3 sky=vec3(.11,.164,.25)*(.19+.81*smoothstep(-.1,.42,reflected.y));
            float deep=step(11.9,data.x);
            spot.rgb*=(.56+.58*fresh)*(1.+grain*.33+.13*d)*(1.-deep*.27);
            spot.rgb+=(vec3(1.,.51,.24)*lum*.71+sky*(.045+.66*reflectivity))*(.36+.64*deep)*fresh;
            spot.a*=.88+.09*deep;
          }
          if(lifetime>0.)spot.a*=1.-smoothstep(lifetime-min(7.,.18*lifetime),lifetime,data.y);
          gl_FragColor=vec4(spot.rgb*data.z,spot.a*.94);
          #include <colorspace_fragment>
        }`
    })
    const mesh=this.mesh=new T.InstancedMesh(geometry,material,capacity)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled=false;mesh.renderOrder=3;mesh.count=0
    this.rings=budgets.map(n=>({slots:new Uint16Array(n),cursor:0}))
    scene.add(mesh);this.reset()
  }
  reset(){
    this.uniforms.time.value=0
    this.uniforms.cutoff.value=-1
    this.empty()
  }
  empty(){
    this.next=0;this.mesh.count=0
    for(const ring of this.rings)ring.cursor=0
  }
  syncPanels(map){
    const texture=this.uniforms.support
    if(map!==this.map){
      texture.value?.dispose()
      texture.value=null
      this.map=map
      this.panels=new Map()
      if(!map)return
      let n=0
      for(const p of map.panels){
        this.panels.set(p,{start:n,changed:-1,removed:0})
        n+=p.cells.length
      }
      const rows=Math.max(1,Math.ceil(n/512))
      texture.value=new T.DataTexture(new Uint8Array(rows*512),512,rows,T.RedFormat)
    }else if(!map||this.revision===map.revision)return
    this.revision=map.revision
    const data=texture.value.image.data
    for(const [p,slot] of this.panels){
      if(slot.changed===p.changed)continue
      // Replaced boards must not inherit stains from the previous boards.
      if(slot.removed>p.removed||slot.changed>=0&&slot.steel!==p.reinforced){
        for(let i=0;i<this.mesh.count;i++){
          if(this.grid.getX(i)===0||this.grid.getZ(i)!==slot.start)continue
          this.fields.setY(i,-1e8)
          this.fields.addUpdateRange(4*i+1,1)
          this.fields.needsUpdate=true
        }
      }
      data.set(p.cells,slot.start)
      slot.changed=p.changed;slot.removed=p.removed;slot.steel=p.reinforced
      texture.value.needsUpdate=true
    }
  }
  update(g,dt){
    if(this.round!==g.round||g.cleanFx){this.reset();this.round=g.round}
    this.syncPanels(g.mode==='siege'?g.map:null)
    const duration=g.graphics?.markLife??90
    // A monotonically advancing cutoff prevents expired decals from
    // reappearing when the user raises the lifetime or selects infinity.
    const {time,lifetime,cutoff}=this.uniforms
    time.value+=dt
    lifetime.value=Number.isFinite(duration)?duration:-1
    cutoff.value=Math.max(cutoff.value,time.value-duration)
    if(this.next&&(!duration||this.lastBorn<cutoff.value))this.empty()
    this.uniforms.enabled.value=g.gore===false?0:1
  }
  add(g,pos,n,id,size,ratio=1){
    if(g.graphics?.markLife===0)return
    // The physical hole itself represents the bullet mark. For blood keep
    // the full footprint and clip it against the surviving wood per pixel.
    const panel=g.mode==='siege'&&panelsAt(g.map,pos).find(p=>
      Math.abs(pos.x-p.x)<=p.w*.5+.013&&Math.abs(pos.z-p.z)<=p.d*.5+.013&&
      pos.y>=p.low-.013&&pos.y<=p.h+.013)
    if(panel&&(id<4||panel.removed===panel.cells.length||!(Math.abs(n['n'+panel.axis])>.5)))return
    const ring=this.rings[id<4?0:id>=12||size>=.52?1:2]
    const k=ring.cursor++%ring.slots.length
    if(ring.cursor<=ring.slots.length)ring.slots[k]=this.mesh.count++
    const i=ring.slots[k]
    this.lastBorn=this.uniforms.time.value
    this.next++
    normal.set(n.nx,n.ny,n.nz).normalize()
    // Limit decals near corners so a mark does not bridge across a doorway.
    if(panel){
      this.syncPanels(g.map)
      const p=panel,x=p.axis==='x',y=p.axis==='y'
      this.grid.setXYZ(i,p.cols,p.rows,this.panels.get(p).start)
      this.coords.setXYZW(i,x?p.z-p.d/2:p.x-p.w/2,y?p.z-p.d/2:p.low,p.cols/(x?p.d:p.w),p.rows/(y?p.d:p.h-p.low))
    }else this.grid.setXYZ(i,0,0,0)
    if(!panel&&(pos.y>.01||g.mode==='siege')){
      for(const b of g.map?.br?g.nearby(pos.x,pos.z):g.mode==='siege'?closeBoxes(g,pos.x,pos.z):g.surfaces){
        if(pos.x<b.x0-.002||pos.x>b.x1+.002||pos.z<b.z0-.002||pos.z>b.z1+.002||pos.y>b.h+.002||pos.y<(b.low||0)-.002)continue
        const edge=Math.min(normal.x?10:Math.min(b.x1-pos.x,pos.x-b.x0),
          normal.z?10:Math.min(b.z1-pos.z,pos.z-b.z0),normal.y?10:Math.min(b.h-pos.y,pos.y-(b.low||0)))
        size=Math.min(size,Math.max(.018,edge*2.35))
        break
      }
    }
    pose.position.copy(pos)
    this.surface?.project(pose.position,normal)
    // The woven rugs are 8 mm above the slab.
    pose.position.addScaledVector(normal,g.mode==='siege'&&normal.y>.9?.011:.0035)
    pose.quaternion.setFromUnitVectors(forward,normal)
    const trickle=id>=4&&id<12&&Math.abs(normal.y)<.22&&size>.29
    if(id>=4&&id<12)id=(trickle?8:4)+(id%4)
    if(!trickle)pose.rotateZ(random()*tau)
    else ratio=1.11
    pose.scale.set(size,size*ratio,1)
    pose.updateMatrix()
    this.mesh.setMatrixAt(i,pose.matrix)
    this.fields.setXYZW(i,id,this.uniforms.time.value,.78+random()*.43,trickle?1:0)
    // Only upload contiguous runs that changed. Several hundred droplets
    // from the same spray generally occupy a single run.
    for(const attr of [this.fields,this.mesh.instanceMatrix,this.grid,this.coords]){
      const last=attr.updateRanges.at(-1)
      const start=i*attr.itemSize
      if(last&&last.start+last.count===start)last.count+=attr.itemSize
      else attr.addUpdateRange(start,attr.itemSize)
      attr.needsUpdate=true
    }
  }
}

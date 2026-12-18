import {closeBoxes,floorBelow} from './fx-contact.js'
// Articulated breakaway meshes. Nothing in this module changes the simulation,
// damage or hit volumes. All state belongs to one actor and one life.
import * as T from './lib/three.module.min.js'
// The island map stores absolute heights. The height ceiling keeps a roof
// from catching an impact that happened on a lower floor of the same block.
export function groundY(g,p,ceiling=p.y+.08){
  if(g.mode==='siege'&&g.spatial)return floorBelow(g,p.x,p.z,ceiling)
  if(g.mode!=='br')return 0
  return g.ground?.(p.x,p.z,ceiling)??g.map?.ground?.(p.x,p.z)??0
}
const V=T.Vector3,Q=T.Quaternion
const {cos,sin,PI,min,max,abs,random}=Math
const TAU=2*PI,signed=()=>2*random()-1
const up=new V(0,1,0),front=new V(0,0,-1),left=new V(-1,0,0),right=new V(1,0,0)
const deep=[.047,.001,.002],blood=[.245,.004,.006],tissue=[.42,.022,.021]
const membrane=[.43,.107,.068],bone=[.736,.538,.31],marrow=[.385,.098,.047]
const strips=[deep,blood,tissue,blood,membrane,blood,tissue]
const norm=new Q(),axis=new V(),offset=new V(),temp=new V(),lever=new V(),force=new V(),torque=new V()

// Each wound is one draw including the torn cuff, contracting muscle bundles,
// marrow cavity, broken bone and frayed ends.
function tissueGeometry(thorax=false,twin=false){
  const pos=[],rgb=[],idx=[]
  function band(steps,levels){
    const first=pos.length/3
    for(let i=0;i<levels.length;i++){
      const level=levels[i]
      for(let j=0;j<steps;j++){
        const a=TAU*j/steps
        const [x,y,z,c]=level(a,j)
        const tint=.865+.144*sin(j*77.47+i*3.1)
        pos.push(x,y,z);rgb.push(c[0]*tint,c[1]*tint,c[2]*tint)
        if(!i)continue
        const v=first+(i-1)*steps+j,w=first+(i-1)*steps+(j+1)%steps
        idx.push(v,w,v+steps,w,w+steps,v+steps)
      }
    }
  }
  if(thorax){
    // A continuous uneven funnel. Its open centre lets the environment show
    // through the gap. Several snapped ribs project from the upper margin.
    const rows=[[1.07,-.114,deep],[1.13,-.177,deep],[1.08,-.2,blood],[.94,-.194,tissue],
      [.83,-.166,blood],[.77,-.134,membrane],[.73,-.082,blood],[.79,-.062,tissue],
      [.69,-.036,deep],[.77,.018,blood],[.81,.056,tissue],[.78,.082,blood],
      [.82,.113,membrane],[.85,.146,blood],[.94,.163,tissue],[1.05,.172,blood],[1.14,.137,deep],[1.07,.083,deep]]
    band(59,rows.map(([r,z,c],n)=>(a,j)=>{
      const pleat=.043*sin(8*a+.32*n)+.062*cos(a*17-n*.21)+.031*sin(26*a+n*1.72)+.055*cos(3*a+n*.12)
      const strain=.011*cos(6*a+n*.4)+.007*sin(17*a-n*3.1)
      return [cos(a)*.13*(r+pleat),sin(a)*.14*(r+pleat),z+strain,c]
    }))
    // Shredded webbing and exposed laminate. Alternating flaps of very
    // different widths break up the silhouette along both lips.
    const lining=[.038,.021,.012],cloth=[.111,.079,.049]
    for(const s of [-1,1])for(let i=0;i<27;i++){
      const a=i/27*TAU
      const w=.026+.075*(.5+.5*cos(i*71.37))
      const pull=.009+.039*(.5+.5*cos(i*11.74+s*5))
      const anchor=s<0?.162:.141
      const rows=[[1.236,anchor-.013,deep],[1.121,anchor+.008,lining],
         [1.052,anchor+pull*.83,i%4?cloth:marrow],[.969,anchor+pull,lining]]
      band(6,rows.map(([r,z,c],n)=>(t,j)=>{
        const angle=a+w*cos(t)+.029*sin(n+i)
        const rad=r+.029*cos(i*61+j*22+n*2)
        return [.132*rad*cos(angle),.144*rad*sin(angle),s*(z+.009*sin(t)+.012*sin(j*6.92+i*3.1)),c]
      }))
    }
    // Threadlike strands and larger uneven bundles along the cavity wall.
    for(let i=0;i<19;i++){
      const a=i*2.39996323
      const w=.0036+.006*(.5+.5*cos(i*13.53))
      const spread=.29+.43*sin(i*10.15)
      const z=-.178+.035*sin(29*i)
      band(6,[0,.25,.5,.75,1].map((u,n)=>(t,j)=>{
        const angle=a+spread*u
        const rad=(.131-(.039+.016*sin(i*3.46))*sin(PI*u))+.009*cos(3*a)
        const bend=sin(u*PI)*.016
        return [rad*cos(angle)+w*cos(t),rad*sin(angle)-bend+w*sin(t),z+.12*u+.003*cos(t*3),strips[(i+n)%7]]
      }))
    }
    for(const s of [-1,1])for(let i=0;i<4;i++){
      const y=.094-i*.039
      const x=.119-y*.3
      const reach=.049+.02*sin(i*45.22+s*2)
      const profile=[[0,1,blood],[.31,1,membrane],[.64,.95,bone],[.99,.87,bone],[1,.59,marrow],[.84,.12,blood]]
      band(11,profile.map(([u,r,c])=>(a,j)=>[
        s*(x-reach*u+sin(j*3.8)*.009*u*u),y+.011*cos(a)*r-.022*u,
        -.066-.072*u+.008*sin(a)*r,c]))
    }
    for(let i=0;i<8;i++){
      const y=(i-4)*.034
      band(9,[[0,.96,marrow],[.23,1,bone],[.73,.91,membrane],[.86,1,bone],[1,.83,blood]].map(([u,r,c])=>
        a=>[.013+.018*r*cos(a)+.002*sin(i*3),y+u*.034,.083+.015*r*sin(a),c]))
    }
  }else{
    const rows=[[.015,-.71,deep],[.83,-.46,deep],[1.01,-.16,deep],[.97,.29,blood],[.94,.68,tissue],
      [.84,.79,membrane],[.76,.65,blood],[.58,.74,tissue],[.42,.64,blood],[.27,.52,deep],[0,.43,blood]]
    band(29,rows.map(([r,y,col],i)=>(a,j)=>{
      const rad=r*(1+.127*sin(a*7+i*.37)+.067*cos(a*11-i*.41))
      return [rad*sin(a),y+.19*sin(11*a+i*.88)+.089*cos(a*5),rad*cos(a),col]
    }))
    for(let i=0;i<11;i++){
      const t=TAU*i/11,k=.45+.21*cos(8*t)
      const l=.84+.62*sin(i*31.229)+.35*cos(i*12.23)
      band(7,[[.13,.14],[.54,.21],[.72,.124],[1,.03]].map(([y,r],n)=>
        (a,j)=>[(k-.13*y)*sin(t)+r*sin(a),.25+y*l+.08*sin(j*2.7),k*cos(t)+r*cos(a),strips[(i+n)%7]]))
    }
    for(const s of twin?[-1,1]:[0]){
      const hump=1.96+s*.28
      const profile=[[.04,.26,deep],[.58,.23,blood],[.9,.205,marrow],[1.27,.185,bone],
        [hump,.181,bone],[hump,.106,marrow],[1.34,.097,blood],[1.23,.006,deep]]
      band(14,profile.map(([y,w,c],i)=>(a,j)=>{
        const rag=(i===4||i===5)?.25*sin(2.64*j+1.11*s)+.118*cos(7*j):0
        const r=w*(twin?.7:1)
        return [s*.225+sin(a)*r+.041*y,y+rag,cos(a)*r+.068*y,c]
      }))
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geo.setIndex(idx);geo.computeVertexNormals()
  return geo
}

function tornMaterial(large=false){
  const mat=new T.MeshStandardMaterial({vertexColors:true,metalness:0,roughness:.31,side:T.DoubleSide})
  mat.defines={CUT_SCALE:large?'6.5':'1.0'}
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 cutLocal;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n cutLocal=position;')
    shader.fragmentShader='varying vec3 cutLocal;\n'+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        vec3 u=cutLocal*CUT_SCALE;
        vec3 h=fract(floor(u*193.)*vec3(.103,.109,.097));
        h+=dot(h,h.yzx+33.33);
        float grain=fract((h.x+h.y)*h.z);
        float fiber=.5+.5*sin(u.x*74.+u.z*54.+sin(u.y*13.+u.z*14.)*2.9+cos(u.z*11.+u.x*34.)+grain);
        float slimy=.5+.5*cos(u.z*55.+sin(13.*u.x+u.y*14.)*4.);
        float pulp=smoothstep(.03,.31,diffuseColor.g);
        float marbling=.37+.61*fiber+.19*sin(135.*u.y+12.*u.x);
        diffuseColor.rgb*=mix(marbling,.89+.1*fiber,pulp)*(.64+.36*grain+.24*slimy);
        roughnessFactor=.229+.134*fiber+.14*pulp+.072*grain;
      `)
      .replace('#include <opaque_fragment>',`
        float fres=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
        outgoingLight+=vec3(.11,.145,.2)*(.16+.51*fres)*smoothstep(-.1,.8,normal.y);
        #include <opaque_fragment>
      `)
  }
  return mat
}

// The glTF has a group number packed into its wear stream. Build the alternative
// index lists once and keep the original position, shading and UV buffers.
function partition(source,head,own){
  const {index,attributes}=source,meta=attributes._paint,p=attributes.position
  const sets=Array.from({length:head?7:5},()=>[])
  for(let i=0;i<index.count;i+=3){
    const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2)
    let id=(meta.getY(a)>>1)&7
    if(head&&!id){
      const x=(p.getX(a)+p.getX(b)+p.getX(c))/3
      const y=(p.getY(a)+p.getY(b)+p.getY(c))/3
      const z=(p.getZ(a)+p.getZ(b)+p.getZ(c))/3
      if(y>.137-.096*z+.011*cos(77*x))id=x>.008*sin(z*121)?5:6
    }
    sets[id].push(a,b,c)
  }
  return sets.map(indices=>{
    if(!indices.length)return null
    const geo=own(new T.BufferGeometry())
    for(const key in attributes)geo.setAttribute(key,attributes[key])
    geo.setIndex(indices)
    return geo
  })
}

// Contact points approximate the convex skin of each flying part, including
// the foot and protruding joints. Samples use the pose at the instant of impact.
const directions=[]
for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++)if(x||y||z)directions.push(new V(x,y,z).normalize())
// Keep immutable local-space probes for each shared shape. Each separation
// still transforms the probes using that particular joint's live pose.
const hullProbes=new WeakMap()
function probes(geometry){
  const saved=hullProbes.get(geometry)
  if(saved)return saved
  const {index,attributes}=geometry
  const stride=max(1,Math.floor(index.count/280)),unique=new Set()
  for(let i=0;i<index.count;i+=stride)unique.add(index.getX(i))
  const points=Array.from(unique,k=>new V().fromBufferAttribute(attributes.position,k))
  hullProbes.set(geometry,points)
  return points
}
function hull(pivot){
  const samples=directions.map(()=>new V()),maxima=directions.map(()=>-Infinity)
  const inverse=pivot.matrixWorld.clone().invert()
  const transform=new T.Matrix4()
  pivot.traverseVisible(mesh=>{
    if(!mesh.geometry)return
    transform.multiplyMatrices(inverse,mesh.matrixWorld)
    for(const point of probes(mesh.geometry)){
      temp.copy(point).applyMatrix4(transform)
      // Opposite support planes share one dot product.
      for(let j=0,k=directions.length-1;j<k;j++,k--){
        const d=temp.dot(directions[j])
        if(d>maxima[j]){samples[j].copy(temp);maxima[j]=d}
        if(-d>maxima[k]){samples[k].copy(temp);maxima[k]=-d}
      }
    }
  })
  return samples
}

function impulse(f,n,q,bounce){
  const {velocity,spin,inertia}=f
  temp.crossVectors(spin,q).add(velocity)
  const inward=temp.dot(n)
  if(inward>=0)return
  const response=1+lever.crossVectors(q,n).lengthSq()*inertia
  const normal=-(1+bounce)*inward/response
  temp.addScaledVector(n,-inward)
  const friction=min(.55*normal,temp.length()/(1+q.lengthSq()*inertia))
  force.copy(n).multiplyScalar(normal).addScaledVector(temp.normalize(),-friction)
  velocity.add(force)
  spin.addScaledVector(torque.crossVectors(q,force),inertia)
}

function integrate(g,f,dt){
  const {velocity,spin,pivot,samples,radius,extent}=f
  const here=pivot.position
  f.age+=dt
  // Some joints hold briefly before the distal section peels away.
  // Distribute the stored impulse over several physics steps.
  if(f.release){
    const t=min(1,max(0,(f.age-f.release.start)/.055))
    const u=t*t*(3-2*t)
    velocity.addScaledVector(f.release.linear,u-f.release.prev)
    spin.addScaledVector(f.release.angular,u-f.release.prev)
    f.release.prev=u
    if(t===1)f.release=null
  }
  velocity.y-=9.81*dt
  here.addScaledVector(velocity,dt)
  const speed=spin.length()
  if(speed>.001)pivot.quaternion.premultiply(norm.setFromAxisAngle(axis.copy(spin).normalize(),speed*dt))
  const surface=g.mode==='br'?g.map?.ground:null
  const terrain=.001+(g.mode==='siege'?(g.map.minY??0):surface?max(0,surface(here.x,here.z)):0)
  let ground=terrain
  // Use the same padded cells as the movement solver, avoiding a
  // scan of the entire city for every falling object and physics substep.
  const obstacles=g.mode==='siege'&&g.spatial?closeBoxes(g,here.x,here.z):g.nearby?g.nearby(here.x,here.z):g.grid?g.grid.get(Math.floor(here.x/6)*1024+Math.floor(here.z/6)):g.rects
  for(const b of obstacles||emptyCell){
    if(here.y>b.h+extent || here.y+extent<(b.low||0))continue
    if(here.x<b.x0-radius || here.x>b.x1+radius || here.z<b.z0-radius || here.z>b.z1+radius)continue
    if(here.y>b.h+.018){ground=max(ground,b.h);continue}
    const x=here.x-min(b.x1,max(b.x0,here.x)),z=here.z-min(b.z1,max(b.z0,here.z))
    const d=Math.hypot(x,z)
    if(d>.00001 && d<radius){
      axis.set(x/d,0,z/d)
      here.addScaledVector(axis,radius-d)
      impulse(f,axis,tempArm.copy(axis).multiplyScalar(-radius),.34)
      spin.multiplyScalar(.87)
    }
  }
  // Keep the entire convex support hull above the inclined ground plane.
  // The broad phase also avoids sampling four heights per airborne piece.
  if(here.y>ground+extent*1.52)return
  const normal=surfaceNormal.copy(up)
  if(surface&&ground===terrain&&terrain>.001){
    const {x,z}=here
    normal.set(surface(x-.113,z)-surface(x+.113,z),.226,
        surface(x,z-.113)-surface(x,z+.113)).normalize()
    normal.y=max(.61,normal.y)
    normal.normalize()
  }
  let bottom=Infinity
  axis.copy(normal).applyQuaternion(norm.copy(pivot.quaternion).invert())
  for(const sample of samples){
    const h=sample.dot(axis)
    if(h<bottom){bottom=h;offset.copy(sample)}
  }
  if((here.y-ground)*normal.y+bottom>0)return
  here.y=ground-bottom/normal.y
  offset.applyQuaternion(pivot.quaternion)
  if(!f.landed){
    f.landed=true
    if(g.gore!==false)g.events.push({type:'fragment',id:f.owner.id,zone:f.zone,segment:f.segment,
        x:here.x+offset.x,y:here.y+offset.y,z:here.z+offset.z,speed:abs(velocity.dot(normal))})
  }
  impulse(f,normal,offset,velocity.dot(normal)<-.9?.24:.03)
  const settle=f.age>.9?.88:.969
  velocity.x*=settle
  velocity.z*=settle
  spin.multiplyScalar(settle)
  f.rest=f.age>3.7 || f.age>.8 && velocity.lengthSq()<.012 && spin.lengthSq()<.065
}
const tempArm=new V(),surfaceNormal=new V(),emptyCell=[]

export function fractureSystem(pieces,models,own){
  const cut=own(tissueGeometry()),pair=own(tissueGeometry(false,true))
  const cavity=own(tissueGeometry(true)),material=own(tornMaterial()),lining=own(tornMaterial(true))
  const fragments=[],pending=[]
  const cache=new Map()
  function split(source,head=false){
    if(!cache.has(source))cache.set(source,partition(source,head,own))
    return cache.get(source)
  }
  // The first elimination must not partition GLB triangles on a live frame.
  // These four partitions and their probes are reused across rounds.
  for(const [shape,head] of [[models.Body,false],[models.FarBody,false],[models.Head,true],[models.Raider,true]]){
    if(shape)for(const geo of split(shape,head))if(geo)probes(geo)
  }
  for(const geo of [cut,pair,models.Thigh,models.Shin,models.Boot,models.Sleeve,models.Forearm,models.Hand])probes(geo)
  function patch(parent,x,y,z,w,h,d,direction,twin=false){
    const mesh=new T.Mesh(twin?pair:cut,material)
    mesh.position.set(x,y,z)
    mesh.scale.set(w,h,d)
    mesh.quaternion.setFromUnitVectors(up,direction)
    parent.add(mesh)
    return mesh
  }
  function wound(parent,x,y,z,w,h,d){
    if(w<h)return patch(parent,x,y,z,h,w*1.28,d,x>0?right:left)
    return patch(parent,x,y,z,w,h*1.32,d,y<0?new V(0,-1,0):up)
  }
  function torso(body){
    const mesh=new T.Mesh(cavity,lining)
    body.add(mesh)
    mesh.position.y=.215
    mesh.visible=false
    return mesh
  }
  function source(owner,zone,node,detached=false){
    pending.push({type:'tear',target:owner.id,zone,node,detached})
  }

  // Give the new rigid body a local centre of mass while retaining the
  // world pose, scale and handedness of the animated mesh.
  function detach(g,r,zone,shooter,extra=false){
    if(g.graphics?.fragmentLife===0)return
    const owner=r.actor,side=zone[0]==='l'?-1:1,head=zone==='head',leg=zone.endsWith('l')
    const d=new V(owner.x-(shooter?.x??owner.x),0,owner.z-(shooter?.z??owner.z)).normalize()
    if(r.hitVector)d.copy(r.hitVector).normalize()
    const hit=zone==='body'||head?1.26:extra?1.07:.96
    const blast=r.sourceWeapon===9
    const shock=blast?1.79:r.sourceWeapon===4?1.31:r.sourceWeapon===8?1.24:r.sourceWeapon===2?1.12:.84
    const direct=r.sourceWeapon===2||r.sourceWeapon===8
    const tangent=new V(d.z,0,-d.x)
    const spread=blast?2.36:r.sourceWeapon===4?1.46:direct?.41:.86
    const impulse=r.hitVector?.lengthSq()>.1?r.hitVector:d
    const node=r.limbs[zone]||r.body
    node.updateWorldMatrix(true,true)
    function fly(from,segment,center,radius,kick,geometry=null,withFoot=false){
      const shape=from.clone(false)
      if(geometry)shape.geometry=geometry
      if(withFoot)shape.add(from.children[0].clone(false))
      shape.visible=true
      const pivot=new T.Group()
      pieces.add(pivot)
      pivot.position.set(...center).applyMatrix4(from.matrixWorld)
      pivot.add(shape)
      // The reference pose can contain nonuniform scale and shear from IK.
      // Keep the full linear map instead of decomposing it twice.
      shape.matrix.copy(from.matrixWorld)
      shape.matrix.elements[12]-=pivot.position.x
      shape.matrix.elements[13]-=pivot.position.y
      shape.matrix.elements[14]-=pivot.position.z
      shape.matrix.decompose(shape.position,shape.quaternion,shape.scale)
      shape.matrixAutoUpdate=false
      const velocity=new V(...kick).applyAxisAngle(up,owner.yaw)
      const tissue=segment!=='armor'&&segment!=='helmet'&&segment!=='radio'
      velocity.multiplyScalar((.89+.31*random())*(direct?.77:1))
      velocity.addScaledVector(impulse,hit*(direct?3.5:1.75)+.71*signed())
      velocity.addScaledVector(tangent,spread*signed())
      velocity.y=max(.38,velocity.y+.47*signed()+(blast?1.17:0))
      velocity.multiplyScalar(shock*(tissue?1:.86))
      if(r.momentum)velocity.addScaledVector(r.momentum,2.1)
      // Impulse through the offset from the part's centre of mass determines
      // the initial tumble. Grazing and central hits therefore spin differently.
      const torque=new V().copy(pivot.position).sub(r.hitPoint||pivot.position).cross(impulse)
      const spin=new V(signed(),signed(),signed()).multiplyScalar(.49).add(torque.clampLength(0,1.3))
      spin.normalize().multiplyScalar((4+random()*7+(.085/radius)*2.1)*shock)
      const part={owner,zone,segment,pivot,lifetime:owner.lost,velocity,spin,radius,age:0,rest:false,
        secondary:extra||head||zone==='body'}
      fragments.push(part)
      return shape
    }
    function cap(parent,x,y,z,w,h,d,n=up,twin=false,emit=true){
      const mesh=patch(parent,x,y,z,w,h,d,n,twin)
      if(emit)source(owner,zone,mesh,true)
      return mesh
    }
    const start=fragments.length
    if(head){
      const parts=split(r.helmet?models.Head:models.Raider,true)
      const jaw=fly(node,'jaw',[0,.071,-.059],.072,[side*.76,1.87,-1.47],parts[0])
      cap(jaw,0,.142,-.043,.093,.028,.102)
      cap(jaw,0,-.025,-.023,.068,.026,.067,new V(0,-1,0),false,false)
      for(const s of [-1,1]){
        const temple=fly(node,'skull',[s*.045,.217,-.028],.065,[s*1.83,2.4+s*.83,.67],parts[s>0?5:6])
        cap(temple,s*.014,.21,-.031,.076,.022,.093,s>0?left:right)
        patch(temple,s*.042,.155,-.031,.043,.018,.089,new V(0,-1,0))
        fly(node,'radio',[s*.105,.163,-.017],.039,[s*3.14,1.96-s*.47,-1.42],parts[s>0?4:3])
      }
      fly(node,'goggles',[0,.174,-.14],.043,[1.15,3.54,-2.62],parts[1])
      fly(node,'helmet',[0,.251,-.027],.107,[-1.16,4.23,1.61],parts[2])
    }else if(zone==='body'){
      const parts=split(models.Body)
      if(!r.island||r.vest>=2)for(let i=1;i<=3;i++){
        const s=i-2
        fly(node,'armor',[s*.091,.313,-.19],.048,[s*2.9,1.79+.61*s,-2.35+signed()],parts[i])
      }
      if(r.pack)fly(node,'armor',[-.017,.336,.198],.124,[-1.41,1.55,2.01],parts[4])
    }else{
      const lower=node.children[0]
      if(extra)source(owner,zone,r.stumps[zone])
      if(leg){
        const thigh=fly(node,'thigh',[-.012,-.18,.002],.095,[side*1.27,1.92,.93])
        cap(thigh,0,-.398,-.019,.074,.035,.086,new V(0,-1,0))
        cap(thigh,-.032,.04,.006,.094,.037,.113,up,false,extra)
        const shin=fly(lower,'shin',[.005,-.186,.003],.087,[side*2.53,1.04,-1.12],null,true)
        cap(shin,0,.039,.001,.079,.031,.083,up,true)
      }else{
        const upper=fly(node,'shoulder',[0,-.126,0],.073,[side*1.11,1.48,-.77])
        cap(upper,0,-.314,0,.058,.031,.065,new V(0,-1,0))
        cap(upper,0,.057,.003,.067,.034,.069,up,false,extra)
        const forearm=fly(lower,'forearm',[0,-.103,0],.057,[side*2.21,2.25,.68])
        cap(forearm,0,.034,.004,.061,.027,.063,up,true)
        cap(forearm,0,-.254,0,.047,.021,.044,new V(0,-1,0),true)
        const hand=fly(lower.children[0],'wrist',[0,-.045,-.012],.041,[side*2.89,1.56,-2.17])
        cap(hand,0,.008,0,.04,.018,.038,up,true)
      }
    }
    // A close blast separates all pieces at once. For a direct hit, the
    // part closest to the strike leads, with the others following the same
    // trajectory and then releasing at the knee, elbow or wrist.
    if(!blast&&!head&&zone!=='body'&&random()<(direct?.68:.88)){
      const chain=fragments.slice(start)
      let lead=chain[0]
      for(const f of chain)if(f.pivot.position.distanceToSquared(r.hitPoint)<lead.pivot.position.distanceToSquared(r.hitPoint))lead=f
      const delay=.031+random()*(direct?.056:.104)
      for(const f of chain){
        if(f===lead)continue
        const angular=f.spin.clone().sub(lead.spin).multiplyScalar(.76)
        const linear=f.velocity.clone().sub(lead.velocity).multiplyScalar(.85)
        f.release={start:delay+(f.segment==='wrist'?.028:0),angular,linear,prev:0}
        f.velocity.sub(linear)
        f.spin.sub(angular)
      }
    }
    for(let i=start;i<fragments.length;i++){
      const part=fragments[i]
      part.pivot.updateWorldMatrix(true,true)
      part.samples=hull(part.pivot)
      const extent=Math.sqrt(max(...part.samples.map(v=>v.lengthSq())))
      part.extent=extent
      part.inertia=2.1/max(.001,extent*extent)
    }
  }
  function animateFragments(g,dt){
    const duration=g.graphics?.fragmentLife??20
    pieces.visible=g.gore!==false
    // Reuse is bounded even on a very long deathmatch with no timer.
    // A limb is independent of the new body created by a respawn.
    const excess=fragments.length-256
    for(let i=fragments.length-1;i>=0;i--){
      const f=fragments[i],a=f.owner
      f.totalAge=(f.totalAge||0)+dt
      const reset=g.cleanFx&&a.lost!==f.lifetime
      if(f.totalAge>=duration||i<excess||reset||g.actors[a.id]!==a||!pieces.visible){
        f.pivot.removeFromParent()
        fragments.splice(i,1)
        continue
      }
      if(g.mode==='br'){
        const distance=(f.pivot.position.x-g.view.x)**2+(f.pivot.position.z-g.view.z)**2
        f.pivot.visible=distance<115*115
      }
      const fade=min(1,(duration-f.totalAge)/min(1,.22*duration))
      if(fade<1||f.pivot.scale.x<1)f.pivot.scale.setScalar(max(.001,fade))
      if(f.rest)continue
      const steps=max(1,Math.ceil(dt*120))
      for(let k=0;k<steps&&!f.rest;k++)integrate(g,f,dt/steps)
    }
    // Sample after the physics step so an effect bound by worldToLocal
    // starts exactly at the torn surface, also at low frame rates.
    for(const event of pending){
      event.node.updateWorldMatrix(true,false)
      const p=temp.setFromMatrixPosition(event.node.matrixWorld)
      const n=axis.copy(up).transformDirection(event.node.matrixWorld)
      Object.assign(event,{x:p.x,y:p.y,z:p.z,dx:n.x,dy:n.y,dz:n.z})
      g.events.push(event)
    }
    pending.length=0
  }
  function bodyShape(name,opened){
    return opened?split(models[name])[0]:models[name]
  }
  return {fragments,animateFragments,wound,detach,torso,bodyShape}
}

import * as T from './lib/three.module.min.js'

const up=new T.Vector3(0,1,0)
const dark=0x1c2528,carbon=0x10181b,shell=0x465355,nickel=0x969990,brass=0xe69131
const cyan=0x38eeff,amber=0xff923c,red=0xff351c
const tau=2*Math.PI
const clamp=x=>Math.max(0,Math.min(1,x))

// Render all equipment, including raised components, in a few shared
// batches. Local Y is the mounting normal for floors, ceilings and walls.
export function deviceView(scene){
  const root=new T.Group()
  root.name='Radio station · field devices'
  scene.add(root)
  const unit=new T.Object3D(),frame=new T.Object3D(),tint=new T.Color(),normal=new T.Vector3()
  const batches=[]
  function batch(name,geometry,material,max,order=0){
    const mesh=new T.InstancedMesh(geometry,material,max)
    mesh.name=name;mesh.renderOrder=order
    mesh.frustumCulled=false;mesh.count=0
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.setColorAt(0,tint)
    mesh.instanceColor.setUsage(T.DynamicDrawUsage)
    mesh.receiveShadow=true
    root.add(mesh);batches.push(mesh)
    return (x,y,z,w,h,d,color,angle=0,pitch=0,roll=0,gain=1)=>{
      if(mesh.count>=max)return
      unit.position.set(x,y,z);unit.scale.set(w,h,d)
      unit.rotation.set(pitch,angle,roll,'YXZ');unit.updateMatrix()
      unit.matrix.premultiply(frame.matrix)
      mesh.setMatrixAt(mesh.count,unit.matrix)
      mesh.setColorAt(mesh.count++,tint.setHex(color).multiplyScalar(gain))
    }
  }
  const housing=()=>new T.MeshStandardMaterial({roughness:.59,metalness:.22})
  const box=batch('Field electronics',new T.BoxGeometry(),housing(),800)
  const disc=batch('Field optics',new T.CylinderGeometry(.5,.5,1,16),housing(),330)
  const led=batch('Indicator lamps',new T.BoxGeometry(),new T.MeshBasicMaterial(),990)
  const ring=batch('Detector response',new T.TorusGeometry(1,.008,4,60),new T.MeshBasicMaterial({
    blending:T.AdditiveBlending,transparent:true,opacity:.47,depthWrite:false}),50,810)
  const locate=batch('Signal return',new T.PlaneGeometry(),new T.ShaderMaterial({
    depthWrite:false,depthTest:false,transparent:true,
    vertexShader:`varying vec2 p;varying vec3 ink;
      void main(){
        p=uv*2.-1.;ink=instanceColor;
        vec4 o=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
        gl_Position=projectionMatrix*o;
        gl_Position.xy+=p*vec2(projectionMatrix[0][0]/projectionMatrix[1][1],1.)*.027*gl_Position.w;
      }`,
    fragmentShader:`varying vec2 p;varying vec3 ink;
      void main(){
        float r=abs(p.x)+abs(p.y);
        float outside=1.-smoothstep(.82,.98,r);
        float edge=smoothstep(.39,.57,r)*(1.-smoothstep(.65,.79,r));
        float dotmark=1.-smoothstep(.10,.21,length(p));
        gl_FragColor=vec4(mix(vec3(.005,.007,.009),ink,edge+dotmark),outside*max(.47,max(dotmark,edge)));
        #include <colorspace_fragment>
      }`
  }),25,972)
  const cloud=batch('Breach dust',new T.PlaneGeometry(),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`varying vec2 p;varying float opacity;varying vec3 shade;
      void main(){
        p=uv*2.-1.;
        vec4 o=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
        shade=instanceColor;
        opacity=instanceMatrix[2][2]*smoothstep(.22,.8,-o.z);
        o.xy+=position.xy*instanceMatrix[0][0];
        gl_Position=projectionMatrix*o;
      }`,
    fragmentShader:`varying vec2 p;varying float opacity;varying vec3 shade;
      void main(){
        float w=sin(5.*p.y+sin(11.*p.x))*.13+sin(8.*p.x+sin(22.*p.y))*.08;
        float d=1.-smoothstep(.03,1.,length(p)+w);
        gl_FragColor=vec4(shade,d*opacity);
        #include <colorspace_fragment>
      }`
  }),180,826)
  const flashes=[],shards=[],seen=new WeakSet()
  let round
  function reset(g){
    frame.position.set(0,0,0);frame.quaternion.identity();frame.updateMatrix()
    if(round!==g.devices){
      round=g.devices
      flashes.length=shards.length=0
    }
  }

  // Trace a heated seam on both faces of the armour. A defender on the
  // reverse side can read the incoming cut and move without a HUD warning.
  function seam(d,t){
    const p=d.panel,across=p.axis==='x',flat=p.axis==='y'
    const span=across?p.d:p.w
    const depth=(across?p.w:flat?p.h-p.low:p.d)*.5+.019
    const delta=across?d.at.z-p.z:d.at.x-p.x
    const center=flat?0:Math.max(1.1-span*.5,Math.min(span*.5-1.1,delta))
    const phase=clamp((1-t)*1.12-.09)
    if(!phase)return
    frame.position.set(p.x,p.low,p.z)
    if(flat)frame.position.set(p.x,p.y,p.z-p.d/2)
    frame.rotation.set(flat?Math.PI/2:0,across?-Math.PI/2:0,0)
    frame.updateMatrix()
    const x=flat?span*.434:1.11,top=flat?p.d*.93:2.67,bottom=flat?p.d*.07:.035
    for(const side of [-1,1]){
      let u=center,v=top
      for(let j=0;j<18;j++){
        const portion=phase*18-j
        if(portion<=0)break
        const next=j+Math.min(1,portion)
        let a,b
        if(flat){
          a=center+side*x*Math.min(1,next/5,(18-next)/5)
          b=top-(top-bottom)*clamp((next-5)/8)
        }else{
          a=center+side*x*Math.sin(Math.min(1,next/9)*Math.PI/2)
          b=next<=9?1.56+x*Math.cos(next*Math.PI/18):1.56-(1.56-bottom)*(next-9)/9
        }
        const run=Math.hypot(a-u,b-v),angle=Math.atan2(b-v,a-u),heat=Math.exp(-portion*.31)
        for(const face of [-1,1]){
          led((a+u)*.5,(b+v)*.5,depth*face,run+.009,.019+.014*heat,.013,
            portion<1.8?0xffdc73:0xff4711,0,0,angle,.55+6.9*heat)
          if(portion<=1.02)for(let i=1;i<=5;i++){
            const f=(i*.271+phase*(7+i))%1
            led(a+Math.sin(i*9)*f*.15,b+f*(.24-i*.062)-f*f*.192,face*(depth+f*.31),
              .009,.073*(1-f),.009,amber,0,face*.84,i*.73,5)
          }
        }
        u=a;v=b
      }
    }
  }
  function prop(d,g){
    const now=g.clock,age=now-d.placed
    const team=d.owner.team===g.view.team,off=d.until>now||d.paused
    const light=off?0x474843:team?cyan:red
    const pulse=off?.42:1.6+1.1*Math.cos(5*age)
    frame.position.copy(d.at)
    frame.quaternion.setFromUnitVectors(up,normal.copy(d.normal))
    frame.updateMatrix()
    if(d.kind==='charge'){
      const t=clamp((d.detonateAt-now)/1.75)
      const stripe=d.hard?brass:0xa5bda8
      box(0,.028,0,.38,.05,.37,dark)
      box(0,.069,0,.345,.05,.34,shell)
      for(const s of [-1,1]){
        box(.136*s,.084,0,.064,.056,.33,stripe)
        box(.136*s,.113,0,.038,.004,.208,carbon)
        for(const i of [-1,1]){
          box(s*.174,.053,i*.13,.026,.096,.038,nickel)
          disc(s*.134,.115,i*.137,.021,.007,.021,carbon)
        }
      }
      box(0,.098,0,.16,.029,.296,carbon)
      for(let j=0;j<7;j++)led(0,.114,.095-j*.032,.11,.009,.017,
        off?amber:j<t*7?red:0x511e16,0,0,0,1.05+Math.sin(35*age)*.31)
      if(!off){
        const fire=1-clamp(t*3)
        led(0,.119,.134,.039,.007,.018,amber,0,0,0,1.3+fire*3)
        if(d.hard)for(const s of [-1,1]){
          led(s*.198,.019,.134-.268*t,.024,.024,.032,amber,0,0,0,5)
          for(let n=0;n<4;n++){
            const f=(age*(4+n)+n*.112)%1
            led(s*(.19+f*.09),.015+f*.158,.134-.268*t+Math.sin(n*2.6)*f*.094,.005,.04*(1-f),.005,
              n%2?0xffd874:0xff7009,0,Math.sin(n)*.46,-.66*s,3)
          }
        }
      }
      if(d.hard&&!off&&d.panel?.reinforced)seam(d,t)
      return
    }
    if(d.kind==='jammer'){
      box(0,.063,0,.38,.107,.27,dark)
      box(0,.117,0,.342,.039,.244,shell)
      box(0,.142,.038,.111,.02,.081,carbon)
      led(0,.154,.038,.086,.005,.052,light,0,0,0,pulse)
      for(const s of [-1,1]){
        box(.155*s,.138,0,.025,.018,.26,0x77755f)
        for(const f of [-1,1]){
          disc(.163*s,.133,.093*f,.036,.047,.036,nickel)
          disc(.163*s,.22,.093*f,.014,.161,.014,carbon)
          led(.163*s,.297,.093*f,.015,.009,.015,light,0,0,0,pulse)
        }
        for(let j=0;j<5;j++)box(.097*s,.14,.033*j-.067,.046,.008,.018,carbon)
      }
    }else if(d.kind==='sensor'){
      disc(0,.034,0,.241,.061,.241,dark)
      disc(0,.069,0,.203,.014,.203,nickel)
      disc(0,.102,0,.171,.074,.171,carbon)
      disc(0,.16,0,.131,.049,.131,shell)
      disc(0,.189,0,.144,.018,.144,dark)
      const spin=off?0:age*2.6
      led(Math.sin(spin)*.069,.15,Math.cos(spin)*.069,.067,.032,.013,light,spin,0,0,pulse)
      for(let j=0;j<4;j++){
        const q=j*tau/4
        led(.089*Math.sin(q),.078,.089*Math.cos(q),.038,.008,.019,light,q,0,0,pulse)
      }
    }else{
      disc(0,.029,0,.295,.048,.295,carbon)
      disc(0,.056,0,.256,.032,.256,shell)
      disc(0,.078,0,.168,.019,.168,dark)
      for(let j=0;j<6;j++){
        const q=j*tau/6,x=Math.sin(q),z=Math.cos(q)
        box(.126*x,.055,.126*z,.055,.045,.069,nickel,q)
        box(.123*x,.079,.123*z,.041,.009,.019,brass,q)
        led(.066*x,.088,.066*z,.032,.004,.013,light,q,0,0,pulse*.64)
      }
      disc(0,.088,0,.061,.01,.061,carbon)
    }
    if(team&&!off&&age<1){
      const r=(.33+age)*.71
      ring(0,.027,0,r,r,1,cyan,0,Math.PI/2,0,1-age)
    }
    if(!team&&off&&g.clock<d.until-7.6)locate(0,.24,0,1,1,1,cyan)
  }
  function event(e,g){
    const {kind}=e
    if(seen.has(e))return
    seen.add(e)
    if(['emp','scan','ping','zap','reinforce','break','thermal','breach'].includes(kind)){
      flashes.push({e,t:g.clock})
    }
    const breach=kind==='thermal'||kind==='breach'
    if(!breach&&kind!=='zap'&&kind!=='break'&&kind!=='reinforce')return
    const metal=kind!=='breach'
    const work=e.type==='install'
    const scale=breach?1:work?.18:.48
    const count=breach?74:work?7:16
    const dust=g.graphics?.particleLife!==0
    const chunks=g.graphics?.fragmentLife!==0
    const v=new T.Vector3()
    for(let j=0;j<count;j++){
      const ash=j%5===0&&breach
      const spark=!ash&&(metal?j%3:!(j%4))
      if(ash&&!dust||!spark&&!ash&&!chunks)continue
      const speed=scale*(ash?2.4:spark?11:6.7)
      const pitch=Math.random()*tau,y=Math.random()*1.62-.66
      const r=Math.sqrt(1-y*y),f=(.36+Math.random()*.64)*speed
      v.set(Math.sin(pitch)*r*f,y*f+1.7,Math.cos(pitch)*r*f)
      const width=work?.003:spark?.006:ash?.5+Math.random()*.36:.028+Math.random()*.062
      const height=work?.026:spark?.045+Math.random()*.104:ash?width:width*(1.22+Math.random()*1.7)
      const ink=spark?(metal?0xffb752:0xff7736):metal?(j%2?0x818986:0x424941):(j%2?0x885c39:0xd5ab74)
      const lift=breach?.7:.11
      const x=e.x+v.x*lift*.1,y0=e.y+v.y*lift*.096,z=e.z+v.z*lift*.1
      const floor=g.ground(x,z,y0+.05)
      const ttl=ash?1.18:spark?.27:.82
      shards.push({x,y:y0,z,vx:v.x,vy:v.y,vz:v.z,width,height,ink,t:g.clock,floor,ttl,spark,ash})
    }
    if(shards.length>540)shards.splice(0,shards.length-540)
  }

  function animate(g){
    for(let j=flashes.length-1;j>=0;j--){
      const {e,t}=flashes[j],{kind,x,y,z}=e,dt=g.clock-t
      if(dt>1.16){flashes.splice(j,1);continue}
      if(kind==='emp'||kind==='scan'||kind==='ping'){
        const r=.17+dt*(kind==='emp'?10:kind==='scan'?13:6.5)
        const color=kind==='emp'?0x528fff:kind==='scan'?cyan:amber
        const fade=clamp(1-dt)
        if(fade){
          for(const d of [1,1.064])ring(x,y,z,r*d,r*d,1,color,0,Math.PI/2,0,fade)
        }
      }else if(dt<.151&&['thermal','breach','zap'].includes(kind)){
        const size=kind==='zap'?.83:2.26
        cloud(x,y,z,size,size,(1-dt/.151)*.87,kind==='zap'?cyan:0xffb85d,0,0,0,5)
      }
    }
    for(let j=shards.length-1;j>=0;j--){
      const q=shards[j],age=g.clock-q.t
      if(age>=q.ttl){shards.splice(j,1);continue}
      const life=1-age/q.ttl
      const u=q.ash?(1-Math.exp(-age*3))*.33:age
      const x=q.x+q.vx*u,y=q.y+q.vy*u-(q.ash?0:6.1*u*u),z=q.z+q.vz*u
      if(y<q.floor-.04&&!q.ash){shards.splice(j,1);continue}
      if(q.ash){
        const size=q.width*(.5+age*1.94)
        cloud(x,y,z,size,size,life*.48,0xc8b8a2)
      }else if(q.spark){
        led(x,y,z,q.width,q.width,q.height*life,q.ink,Math.atan2(q.vx,q.vz),-Math.atan2(q.vy-12*u,Math.hypot(q.vx,q.vz)),0,3*life)
      }else{
        box(x,y,z,q.width*life,q.height*life,q.width*life*.27,q.ink,q.vx*u,q.vz*u*3,q.vy*u*2.3)
      }
    }
  }
  // Bridge the last few centimetres from the gloved hand to its real
  // mounting surface. Electronics stay dark until the job commits.
  function handoff(g,job){
    if(!job||job.kind==='reinforce'||job.kind==='emp'||job.kind==='scan')return
    const t=clamp((g.clock-job.start)/job.duration)
    if(t<.84)return
    const f=(1-t)/.16,p=job.point,n=job.normal
    const at={x:p.x+n.x*f*f*.153,y:p.y+n.y*f*f*.153,z:p.z+n.z*f*f*.153}
    prop({at,normal:n,kind:job.panel>=0?'charge':job.kind,placed:g.clock,until:g.clock+1,
      owner:{team:-1},paused:true,hard:job.kind==='thermal',detonateAt:g.clock+1.75},g)
  }
  return {
    update(dt,camera,g){
      for(const b of batches)b.count=0
      for(const d of g.devices||[])prop(d,g)
      for(const a of g.actors)handoff(g,a.install)
      reset(g)
      for(const e of g.events)if(e.type==='device'||e.type==='install'&&e.action==='driver')event(e,g)
      animate(g)
      for(const a of g.actors){
        if(a.team===g.view.team||!a.alive||a.markedUntil<=g.clock||!a.lastSpot)continue
        const p=a.lastSpot
        locate(p.x,p.y+.24,p.z,1,1,1,0xff6c23,0,0,0,1.54)
      }
      for(const b of batches){
        b.visible=b.count>0
        if(b.visible)b.instanceMatrix.needsUpdate=b.instanceColor.needsUpdate=true
      }
    },
    dispose(){
      root.removeFromParent()
      for(const b of batches){
        b.dispose();b.geometry.dispose();b.material.dispose()
      }
    }
  }
}

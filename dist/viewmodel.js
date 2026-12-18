import {eye as shotOrigin} from './lean.js'
// First-person rig. Local distances are metres, times in seconds.
import * as T from './lib/three.module.min.js'
import {hingeBarrels,serviceGrip,cartridgePose} from './duplet.js'
import {gunMaterial,setGripShadows} from './arsenal.js'
import {optics} from './optics.js'
import {Carry,corner} from './carry-motion.js'
import {installationTool} from './device-tools.js'

const {sin,cos,min,max,PI,exp}=Math
const clamp=(x,lo=0,hi=1)=>max(lo,min(hi,x))
const lerp=(a,b,t)=>a+(b-a)*t
const damp=(a,b,f,dt)=>b+(a-b)*exp(-f*dt)
function ease(t,a,b){
  const u=clamp((t-a)/(b-a))
  return u*u*(3-2*u)
}
const span=(t,a,b,c,d)=>ease(t,a,b)-ease(t,c,d)
const bump=(t,a,b)=>sin(PI*clamp((t-a)/(b-a)))**2
const smoothHeel=phase=>Math.pow(.5+.5*cos(phase*2+.62),4)
const V=T.Vector3, Q=T.Quaternion

// Weapon offsets represent the same attachment points as the authored meshes.
const reachByModel=[.246,.61,.85,.83,.735,.602,.287,.327,.802,.903,.711]
const tuning=[
  {hip:[.144,.155,.48],sight:.121,eye:.378,draw:.163,kick:.149,travel:.051,settle:23},
  {hip:[.171,.211,.49],sight:.151,eye:.354,draw:.212,kick:.073,travel:.041,settle:29},
  {hip:[.178,.234,.51],sight:.17,eye:.296,draw:.248,kick:.153,travel:.082,settle:16},
  {hip:[.181,.244,.53],sight:.163,eye:.241,draw:.323,kick:.103,travel:.052,settle:24},
  {hip:[.173,.178,.422],sight:.094,eye:.351,draw:.245,kick:.225,travel:.079,settle:15},
  {hip:[.171,.203,.423],sight:.13,eye:.36,draw:.235,kick:.103,travel:.046,settle:25},
  {hip:[.136,.152,.449],sight:.101,eye:.318,draw:.191,kick:.245,travel:.056,settle:17},
  {hip:[.163,.226,.464],sight:.151,eye:.29,draw:.205,kick:.05,travel:.033,settle:32},
  {hip:[.181,.213,.482],sight:.148,eye:.255,draw:.259,kick:.174,travel:.078,settle:15},
  {hip:[.243,.245,.502],sight:.212,eye:.301,draw:.343,kick:.122,travel:.067,settle:17},
  {hip:[.165,.184,.444],sight:.089,eye:.361,draw:.239,kick:.268,travel:.09,settle:16}
]

// The three moving pointers are part of the one-piece glove mesh. Tag
// their vertices once using the dimensions and colours from art/arsenal.py.
// Never touch the stencil UVs or the clock markings under the hands.
const dialHeights=[0,0,.009,.0097,.0105]
const dialOrigin=new V(-.10167634,-.05018934,.18139657)
const dialNormal=new V(-.03050162,.87364692,.48560448).normalize()
function identifyHands(geometry){
  if(!geometry||geometry.userData.dial)return
  const p=new V(),{position,color,_paint}=geometry.attributes
  for(let i=0;i<position.count;i++){
    const red=Math.round(color.getX(i)*255)
    const hand=red===204?2:red===192?3:red===213?4:0
    if(!hand||_paint.getX(i)===7)continue
    p.fromBufferAttribute(position,i).sub(dialOrigin)
    if(p.lengthSq()>.024*.024)continue
    const h=p.dot(dialNormal)
    if(Math.abs(h-dialHeights[hand])<.00044)_paint.setY(i,hand)
  }
  geometry.userData.dial=true
}

// Skin the sleeve independently of the grip. During mag changes and bolt throws
// the palm follows its contact point while the elbow stays beside the torso.
function arm(side,own){
  const mat=own(gunMaterial())
  const wrist=new V(side*.062,-.064,.079)
  const axis=new V(), bend=new T.Matrix3(), elbow=new V()
  const original=mat.onBeforeCompile
  const dial=new V()
  mat.customProgramCacheKey=()=> 'bw-hand-v5'
  mat.onBeforeCompile=(shader,renderer)=>{
    original.call(mat,shader,renderer)
    Object.assign(shader.uniforms,{wrist:{value:wrist},axis:{value:axis},bend:{value:bend},elbow:{value:elbow}})
    Object.assign(shader.uniforms,{dial:{value:dial},dialNormal:{value:dialNormal},dialOrigin:{value:dialOrigin}})
    shader.vertexShader=`
      uniform vec3 wrist,axis,elbow,dial,dialNormal,dialOrigin;
      uniform mat3 bend;
      vec3 spinPointer(vec3 v,float angle){
        float c=cos(angle),s=sin(angle);
        return c*v+s*cross(dialNormal,v)+(1.-c)*dot(dialNormal,v)*dialNormal;
      }
    `+shader.vertexShader
      .replace('#include <beginnormal_vertex>',`
        #include <beginnormal_vertex>
        bool pointer=wrist.x<0.&&_paint.x!=7.&&_paint.y>=2.;
        float spin=pointer?(_paint.y==2.?dial.x:(_paint.y==3.?dial.y:dial.z)):0.;
        if(pointer)objectNormal=spinPointer(objectNormal,spin);
        float sleeve=smoothstep(-.018,.031,dot(position-wrist,axis));
        objectNormal=normalize(mix(objectNormal,bend*objectNormal,sleeve));
      `)
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        // Curl the grasping fingers around the tapered pistol grip. The
        // independent index finger is attached to the trigger instead.
        if(wrist.x>0.){
          float fingertip=1.-smoothstep(.015,.058,position.x);
          fingertip*=(1.-smoothstep(-.046,.003,position.z));
          transformed.z+=fingertip*(.029-.085*position.y);
        }
        if(pointer)transformed=dialOrigin+spinPointer(transformed-dialOrigin,spin);
        transformed=mix(transformed,wrist+bend*(transformed-wrist),sleeve);
        // Keep the glove and watch rigid, then route the loose fabric
        // towards the elbow even when reaching beyond the ready pose.
        float clothReach=smoothstep(.15,.43,dot(position-wrist,axis));
        transformed+=elbow*clothReach*clothReach;

      `)
  }
  const inv=new Q(), delta=new Q(), rest=new Q(), aim=new V(), offset=new V(), rotation=new T.Matrix4()
  function pose(root,mesh,long,reach){
    axis.set(side*(long?.163:.089),-.178,long?.31:.252).normalize()
    // Work in unmirrored coordinates. The entire hierarchy mirrors for a left-only grip.
    offset.copy(wrist).applyQuaternion(mesh.quaternion).add(mesh.position)
      .applyQuaternion(root.quaternion).add(root.position)
    aim.set(side*(long?.265:.305),-.49-.06*reach,-.115).sub(offset)
    inv.multiplyQuaternions(root.quaternion,mesh.quaternion).invert()
    aim.applyQuaternion(inv)
    elbow.copy(aim)
    aim.normalize()
    delta.setFromUnitVectors(axis,aim)
    // Keep an anatomical bend limit. The rest of the movement comes from the shoulder.
    if(delta.w<.836)delta.slerp(rest,1-.58/Math.acos(delta.w))
    bend.setFromMatrix4(rotation.makeRotationFromQuaternion(delta))
    elbow.addScaledVector(aim,.04).addScaledVector(offset.copy(axis).applyQuaternion(delta),-.421)
    elbow.clampLength(0,.82)
  }
  return {mat,pose,dial}
}

// Small shared tools for the observation and barricade poses. Bake trim
// into one mesh, so a team on cameras costs one extra draw per viewer.
export function poseTool(own,tablet){
  const positions=[],colors=[],normals=[]
  const color=new T.Color(),p=new V(),m=new T.Matrix4(),n=new T.Matrix3()
  function part(geo,hex,x,y,z,angle=0){
    m.makeRotationX(angle).setPosition(x,y,z)
    n.setFromMatrix4(m)
    color.setHex(hex)
    const {position,normal}=geo.attributes
    for(let j=0;j<geo.index.count;j++){
      const i=geo.index.getX(j)
      p.fromBufferAttribute(position,i).applyMatrix4(m)
      positions.push(p.x,p.y,p.z)
      p.fromBufferAttribute(normal,i).applyMatrix3(n)
      normals.push(p.x,p.y,p.z)
      colors.push(color.r,color.g,color.b)
    }
    geo.dispose()
  }
  const box=(color,x,y,z,w,h,d,angle)=>part(new T.BoxGeometry(w,h,d),color,x,y,z,angle)
  const disc=(color,x,y,z,r,len)=>part(new T.CylinderGeometry(r,r,len,12),color,x,y,z,Math.PI*.5)
  const black=0x191d21,rubber=0x30343a,alloy=0xa9b2ad,dark=0x535e64,paint=0xff9c32
  if(tablet){
    box(black,0,0,0,.255,.15,.021)
    box(dark,0,0,-.012,.182,.096,.008)
    box(0x228fa0,0,0,.011,.22,.124,.002)
    for(const s of [-1,1]){
      box(rubber,s*.125,0,0,.021,.16,.028)
      box(dark,s*.11,0,-.019,.021,.117,.018)
      for(const y of [-.048,.048]){
        box(black,s*.124,y,-.018,.031,.018,.018)
        disc(alloy,s*.119,y,-.029,.003,.004)
      }
      box(paint,s*.096,.073,0,.036,.008,.013)
    }
    for(const z of [-.018,.014])for(let i=0;i<5;i++)box(z<0?black:0x45d5d9,.044,i*.014-.028,z,.067,.005,.002)
    disc(black,-.053,0,.013,.04,.002)
    disc(0x30cfd5,-.053,0,.015,.036,.002)
    disc(black,-.053,0,.017,.034,.002)
    for(let i=0;i<4;i++)box(i===0?0xff841b:0x39545b,-.063+i*.012,.011*Math.cos(i*3),.019,.005,.005,.002)
    box(paint,-.052,0,-.018,.032,.029,.005)
    box(black,-.052,0,-.021,.015,.014,.002)
  }else{
    // Rubber grip, spring nail magazine, pressure body and steel contact shoe.
    box(black,0,-.004,.003,.038,.128,.042,-.14)
    box(rubber,0,-.06,.013,.063,.035,.078)
    for(let i=0;i<4;i++)box(dark,0,-.068+.004*i,-.027,.051,.001,.003)
    box(paint,0,-.053,.049,.041,.009,.016)
    box(black,0,.089,-.043,.078,.094,.134)
    box(rubber,0,.09,.034,.069,.075,.032)
    box(dark,0,.135,-.047,.067,.006,.113)
    for(let i=0;i<12;i++)box(black,0,.138,-.095+i*.008,.049,.003,.004)
    box(paint,0,.139,.017,.031,.005,.011)
    box(black,0,.126,.031,.046,.018,.031)
    box(dark,0,.131,.047,.038,.003,.004)
    box(paint,0,.087,.051,.061,.063,.006)
    for(let i=0;i<4;i++)box(black,0,.072+i*.009,.055,.049,.004,.003)
    for(const x of [-.026,.026])for(const y of [.061,.113]){
      disc(dark,x,y,.055,.0026,.002)
      box(black,x,y,.056,.0038,.00065,.001)
    }
    for(const s of [-1,1]){
      box(paint,s*.037,.092,-.046,.009,.069,.114)
      box(rubber,s*.042,.083,-.045,.004,.039,.083)
      for(const y of [.06,.122])for(const z of [-.092,-.006])box(alloy,s*.043,y,z,.005,.005,.005)
      box(black,s*.034,.137,-.056,.008,.014,.087)
      for(let i=0;i<7;i++)box(dark,s*.044,.083,-.074+.009*i,.001,.024,.004,.18)
      box(paint,s*.044,.082,-.068,.001,.016,.005,.18)
    }
    box(black,0,.011,-.076,.03,.029,.136,-.83)
    box(dark,0,.013,-.081,.034,.017,.15,-.83)
    for(let i=0;i<11;i++)box(alloy,0,-.028+i*.0075,-.035-i*.0067,.035,.002,.003,-.83)
    disc(rubber,0,.083,-.124,.034,.049)
    disc(dark,0,.083,-.151,.025,.022)
    disc(alloy,0,.083,-.174,.011,.031)
    disc(black,0,.083,-.189,.014,.01)
    box(alloy,0,.094,-.188,.025,.008,.022)
  }
  const geometry=own(new T.BufferGeometry())
  for(const [name,stream] of [['position',positions],['normal',normals],['color',colors]])
    geometry.setAttribute(name,new T.Float32BufferAttribute(stream,3))
  return new T.Mesh(geometry,own(new T.MeshStandardMaterial({vertexColors:true,metalness:.32,roughness:.53})))
}

export function createViewmodel({camera,weaponScene,weaponCamera,own,models,flareGeo,flareMats,flash,pulse,flashLight}){
  const vm=new T.Group()
  const gear=new Map()
  let lastTool,raiseWeapon=0
  const liftBar=new T.Mesh(own(new T.BoxGeometry(.55,.055,.059)),own(new T.MeshStandardMaterial({
    color:0x657579,roughness:.39,metalness:.63
  })))
  liftBar.visible=false
  weaponScene.add(liftBar)
  const nailer=poseTool(own,false);nailer.visible=false;weaponScene.add(nailer)
  weaponScene.add(vm)
  const updateOptic=optics(vm,own)
  const finish=own(gunMaterial())
  function piece(name,parent=vm,mat=finish){
    if(!models[name])return null
    const mesh=new T.Mesh(models[name],mat)
    mesh.name=name
    parent.add(mesh)
    return mesh
  }
  const gun=piece('Gun1'), slide=piece('Slide'), bolt=piece('Bolt')
  const mag=piece('Magazine'), sidearmMag=piece('PistolMag')
  const topRounds=[piece('TopRound0',sidearmMag),piece('TopRound1',mag),piece('TopRound2',mag)]
  identifyHands(models.Left)
  identifyHands(models.Brace)
  const strong=arm(1,own), support=arm(-1,own)
  const right=piece('Right',vm,strong.mat), left=piece('Left',vm,support.mat)
  const trigger=piece('TriggerFinger',right), fingers=piece('SupportFingers',left)
  // A two-handed pistol grip omits the outer glove's index. Mirror the
  // trigger finger and curl all four tips back towards the palm when free.
  const tucked=piece('TriggerFinger',left)
  tucked.scale.x=-1
  tucked.position.set(-.002,-.007,.002)
  const fist=own(models.Palm.clone())
  tucked.geometry=own(tucked.geometry.clone())
  for(const [shape,side] of [[fist,1],[tucked.geometry,-1]]){
    const p=shape.attributes.position
    for(let j=0;j<p.count;j++){
      const x=p.getX(j)*side,z=p.getZ(j)
      const tip=ease(-z,.01,.056)*ease(x,-.057,.008)
      p.setXYZ(j,(x-.023*tip)*side,p.getY(j)-.002*tip,z+.031*tip)
    }
  }
  // One continuous braided safety line, anchored to the gloved palm in
  // eye space. Only the weave scrolls under the hand as the belay feeds.
  const feed={value:0}
  const cord=own(new T.MeshStandardMaterial({roughness:.92}))
  cord.onBeforeCompile=shader=>{
    shader.uniforms.feed=feed
    shader.vertexShader='varying vec2 coil;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\ncoil=uv;')
    shader.fragmentShader='varying vec2 coil;uniform float feed;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float t=coil.y*1.48+feed;
      float twill=coil.x*11.+t*93.;
      float weave=sin(twill*6.2831853);
      float accent=smoothstep(.74,.84,sin((coil.x*4.-t*39.)*6.28));
      diffuseColor.rgb=mix(vec3(.043,.044,.041),vec3(.44,.22,.026),accent)*(.82+.17*weave);
      diffuseColor.rgb*=.51+.49*smoothstep(.13,.42,abs(fract(coil.x*2.+t*22.)-.5));
    `)
  }
  const line=new T.Mesh(own(new T.CylinderGeometry(.009,.009,1.48,14,1,true)),cord)
  weaponScene.add(line)
  line.visible=false
  const triggerPivot=new V(.047,.023,-.01), fingerPivot=new V(-.057,-.027,0)
  function hinge(mesh,pivot){
    mesh.position.copy(pivot).applyQuaternion(mesh.quaternion).negate().add(pivot)
  }
  const carrier=own(gunMaterial())
  carrier.transparent=true
  carrier.opacity=.46
  carrier.depthWrite=false
  const cover=piece('Cover'),box=piece('AmmoBox'),belt=piece('Belt'),pkBolt=piece('PKBolt')
  const barrels=piece('Breech10'),latch=piece('Latch10')
  const pair=[piece('Shell',barrels),piece('Shell',barrels)]
  const pump=piece('Pump'),shell=piece('Shell'),akBolt=piece('AKBolt')
  const akRounds=piece('TopRound5',mag)
  const drum=piece('Cylinder'),hammer=piece('Hammer'),six=piece('SpeedSix',drum)
  const top=piece('PDWMag')
  piece('PDWGlass',top,carrier)
  const cartridges=piece('PDWRounds',top),pdwBolt=piece('PDWBolt')
  const karBolt=piece('KarBolt'),karRound=piece('KarRound'),karLoad=piece('KarLoad')
  const rocket=piece('Rocket'),striker=piece('RPGHammer')
  const lens=vm.children.find(mesh=>mesh.material?.uniforms===vm.userData.lens)
  const pivot=new V()
  const burst=flash(vm,flareGeo,flareMats,true)
  const shells=own(new T.InstancedMesh(models.Brass,finish,8))
  shells.frustumCulled=false
  shells.instanceMatrix.setUsage(T.DynamicDrawUsage)
  shells.count=0
  weaponScene.add(shells)
  const brass=Array.from({length:8},()=>({age:1,velocity:new V(),mesh:new T.Object3D()}))
  function animateBrass(dt,eject,i){
    shells.count=0
    shells.geometry=i===4||i===10?models.Shell:models.Brass
    for(const c of brass){
      const o=c.mesh
      if(eject&&c.age>.52){
        const side=eject===2?-1:1
        eject--
        c.age=0
        o.position.set(i?.046:.033,i?.058:.079,i===2?-.009:-.066)
          .multiply(vm.scale).applyQuaternion(vm.quaternion).add(vm.position)
        o.quaternion.copy(vm.quaternion)
        o.scale.set(1,1,[.58,1,1.22,1.3,1,1,1,.75,1.42,1,1][i])
        c.velocity.set(1.71+Math.random()*.61,1.23+Math.random()*.45,.45+Math.random()*.43)
          .multiply(vm.scale).applyQuaternion(vm.quaternion)
        if(i===2)c.velocity.multiplyScalar(.83)
        if(i===8){
          o.position.set(.03,.068,-.025).applyMatrix4(vm.matrix)
          c.velocity.set(1.02+Math.random()*.32,1.31,.6).multiply(vm.scale).applyQuaternion(vm.quaternion)
        }
        if(i===7){
          c.velocity.set(.22,-1.7,-.59).applyQuaternion(vm.quaternion)
          o.position.set(.001,-.059,.12).applyMatrix4(vm.matrix)
        }
        if(i===10){
          o.position.set(side*.016,.058,-.097).applyMatrix4(barrels.matrix).applyMatrix4(vm.matrix)
          o.quaternion.multiply(barrels.quaternion)
          c.velocity.set(side*.67-.22,.38,1.38).applyQuaternion(barrels.quaternion)
            .multiply(vm.scale).applyQuaternion(vm.quaternion)
        }
        c.spin=20+Math.random()*19
      }
      if(c.age>.52)continue
      const t=c.age===0?min(.009,dt):dt
      c.age+=t
      o.position.addScaledVector(c.velocity,t)
      o.position.y-=4.905*t*t
      c.velocity.y-=9.81*t
      o.rotateY(c.spin*t)
      o.rotateX(-17*t)
      o.updateMatrix()
      shells.setMatrixAt(shells.count++,o.matrix)
    }
    shells.visible=shells.count>0
    if(shells.visible)shells.instanceMatrix.needsUpdate=true
  }

  const reachRotation=new Q(), palmRotation=new Q(), plantEuler=new T.Euler()
  const braceAxis=new V(-.055,-.042,-.018)
  let running=0,armSwing=0,braking=0,rollCarry=0,air=0,vaulted=false,wasAir=false,fallSpeed=0,landTime=1,impact=0
  let current=null,currentLife=null,currentGun=-1,swapAge=1,stow=false
  let cylinderReleased=false,pairReleased=false,pumpLoad=0
  const balance=new Carry()
  let lastYaw=0,lastPitch=0,bob=0,strafe=0,run=0
  let shotAge=1,direction=0,boltCase=false,deploy=0,look=0,inspect=4
  let sprint=0,nearWall=0,lastHP=100,hurtAge=1,hurtSide=1,wound=0,hurtArm=false
  let checkAt=0,checking=0,firstDraw=false
  const magCenter=new V(), center=new V()
  const shift=new V(), gripPoint=new V(), eye=new V(), probe=new V()
  function firstPerson(a,r,dt,aim,g){
    const equipped=tuning[a.weapon]&&(!a.bag?.slots||a.bag.slots.includes(a.weapon))
    vm.visible=!!equipped&&a.alive&&!a.flight&&!a.vehicle&&!(a.lost.la&&a.lost.ra)
    nailer.visible=line.visible=liftBar.visible=false
    if(lastTool)lastTool.visible=false
    if(!vm.visible){
      current=null
      shells.visible=false
      burst.visible=false
      burst.userData.shot.x=1
      flashLight.intensity=0
      return
    }
    const shot=r.fire===1
    const oneHand=a.lost.la||a.lost.ra
    const fresh=a!==current||a.lost!==currentLife
    if(fresh){
      for(const c of brass)c.age=1
      current=a
      currentLife=a.lost
      cylinderReleased=pairReleased=false
      pumpLoad=0
      lastYaw=a.yaw
      lastPitch=a.pitch
      shotAge=1
      swapAge=0
      currentGun=a.weapon
      balance.reset()
      bob=strafe=run=deploy=look=0
      sprint=nearWall=wound=checking=running=armSwing=braking=rollCarry=air=fallSpeed=0
      vaulted=wasAir=false
      landTime=1
      lastHP=a.hp
      hurtAge=1
      firstDraw=g?.phase==='buy'&&g.player===a
      stow=boltCase=false
    }
    // Hide the cut between meshes below the frame. Trigger input always wins.
    if(a.weapon!==currentGun&&!stow){
      swapAge=0
      stow=true
      firstDraw=false
      a.inspectAt=a.checkAt=null
    }
    swapAge+=dt
    if(stow&&(swapAge>=.072||shot||oneHand||a.reload>0)){
      swapAge=shot?.3:max(0,swapAge-.072)
      currentGun=a.weapon
      for(const c of brass)c.age=1
      stow=false
      shotAge=1
      boltCase=false
    }
    const i=currentGun, cfg=tuning[i], pistol=i===0||i===6, heavy=i===2
    gun.geometry=models['Gun'+i]
    left.geometry=pistol?models.Palm:models.Left
    left.visible=!oneHand
    mag.visible=i===1||heavy||i===5
    mag.geometry=i===5&&models.AKMag?models.AKMag:heavy&&models.MagazineHeavy ? models.MagazineHeavy : models.Magazine
    if(sidearmMag)sidearmMag.visible=i===0
    if(bolt)bolt.visible=i===1||heavy
    slide.visible=i===0
    cover.visible=box.visible=belt.visible=pkBolt.visible=i===3
    barrels.visible=latch.visible=i===10
    pump.visible=i===4
    shell.visible=false
    akBolt.visible=i===5
    drum.visible=hammer.visible=i===6
    top.visible=pdwBolt.visible=i===7
    karBolt.visible=i===8
    karRound.visible=karLoad.visible=false
    striker.visible=i===9
    rocket.visible=i===9&&a.ammo>0
    right.rotation.set(0,0,0)
    if(lens&&lens.parent!==(i===3?cover:vm))(i===3?cover:vm).add(lens)
    const swap=stow?ease(swapAge,0,.072):1-ease(swapAge,0,cfg.draw)
    const catchGrip=stow?0:bump(swapAge,cfg.draw*.75,cfg.draw+.08)
    if(shot){
      shotAge=0
      direction=a.recoil?.impulse || (Math.random()*2-1)
      boltCase=heavy||i===4||i===8
    }else shotAge+=dt
    const t=shotAge
    // A pump cycle is one insertion. Hold the gun rolled between rounds
    // and blend the support arm straight back to the forearm on interruption.
    const action=a.reload>0?clamp(1-a.reload/a.reloadTime):0
    const reload=i===4||i===10?0:action
    pumpLoad=i===4?damp(pumpLoad,a.reload>0?1:0,shot?52:a.reload?22:29,dt):0
    if(i!==10||action<.2)pairReleased=false
    let spent=0
    if(i!==6||reload<.18)cylinderReleased=false
    if(a.reload>0||shot||a.progress>0||aim>.12||stow||r.flinch>.2)a.inspectAt=a.checkAt=null
    if(a.inspectAt!=null)inspect=r.clock-a.inspectAt
    const examine=a.inspectAt==null?0:span(inspect,0,.46,2.38,2.8)
    look=damp(look,examine,examine?26:21,dt)
    if(shot)look=0
    // Let the muzzle lead the inspection, then roll the receiver towards the
    // eye. The weight of the longer rifles delays the second movement.
    const weight=heavy?.095:pistol?-.067:0
    const rollTime=inspect-weight
    const turn=lerp(.94,.44,ease(rollTime,1.14,1.72))*look
    const bank=lerp(-.61,.74,ease(rollTime,1.04,1.66))*look
    const study=look*(bump(rollTime,.32,1.16)-bump(rollTime,1.57,2.52))
    const transfer=look*bump(rollTime,1.05,1.73)
    // A check only manipulates the existing magazine, without exchanging it.
    // Hold the feed lips to the light, then reseat and tug the baseplate.
    const active=a.checkAt!=null && !oneHand && !a.reload
    if(active)checkAt=r.clock-a.checkAt
    checking=active?1:damp(checking,0,34,dt)
    if(shot||oneHand||a.reload)checking=0
    const check=span(checkAt,0,.33,1.36,1.65)*checking
    const pull=span(checkAt,.33,.62,1.055,1.249)*checking
    const peek=span(checkAt,.465,.731,.972,1.145)*checking
    const glance=bump(checkAt,.652,1.077)*checking
    // At round start the off hand chambers the first cartridge. A purchase
    // or an inspection interrupts it, leaving the equipped magazine intact.
    if(shot||a.checkAt!=null||a.inspectAt!=null||r.clock>.9)firstDraw=false
    const chambering=firstDraw?span(r.clock,.201,.418,.662,.855):0
    const initialRack=firstDraw?span(r.clock,.427,.56,.594,.637):0
    const reach=max(span(i===10?action:reload,0,.18,.835,1),check,pumpLoad)
    const grip=max(span(reload,.008,.163,.645,.755),span(checkAt,.045,.30,1.39,1.62)*checking)
    const strip=max(span(reload,.16,.319,.481,.646),pull)
    const offscreen=span(reload,.248,.386,.455,.58)
    const insert=max(bump(reload,.607,.706),bump(checkAt,1.193,1.302)*checking)
    const tug=max(bump(reload,.147,.283),bump(checkAt,.31,.52)*checking,bump(checkAt,1.29,1.421)*checking*.6)
    const freshMag=span(reload,.396,.565,.571,.651)
    const charging=max(span(reload,.651,.752,.865,.971),chambering)
    const chamber=max(span(reload,.755,.818,.823,.859),initialRack)
    const cycle=heavy&&!a.reload?span(t,.074,.23,.5,.677)*(1-check):0
    const manual=heavy&&!a.reload?span(t,.231,.326,.398,.495)*(1-check):0
    const handle=max(cycle,charging)
    const rack=max(chamber,manual)
    const seat=max(insert,bump(reload,.835,.903),heavy?bump(t,.467,.548):0,
      firstDraw?bump(r.clock,.615,.701):0)
    // With only one hand the pistol is braced at the belt to feed the magazine.
    const brace=oneHand?span(reload,.058,.17,.673,.839):0
    deploy=damp(deploy,a.progress>0?1:0,17,dt)

    const aspect=camera.aspect
    const portrait=clamp((1.2-aspect)/.7)
    const progress=a.vault?.progress??-1
    const vault=span(progress,0,.224,.71,.998)
    const bracing=oneHand?0:span(progress,.016,.202,.609,.902)
    const job=a.install
    const stage=job?clamp((g.clock-job.start)/job.duration):0
    const fixing=job?.kind==='reinforce'
    const toolLift=job?ease(stage,0,fixing?.071:.175):0
    const hold=toolLift*(1-ease(stage,fixing?.899:.8,1))
    // Never pop directly from a tool pose to an aimed weapon. Retract the
    // hands first, then let the sling return the receiver into the frame.
    if(fresh)raiseWeapon=0
    if(job)raiseWeapon=toolLift
    else raiseWeapon=max(0,raiseWeapon-dt*5.2)
    const installing=max(toolLift,ease(raiseWeapon,0,1))
    const operate=oneHand||job||g.mode==='siege'?0:r.tool||0
    const ads=ease(aim,.01,.992)*(1-installing)*(1-operate)*(1-reach)*(1-deploy)*(1-swap)*(1-vault)
    const hip=1-ads
    const fov=53+portrait*(15+check*9)-ads*6+look*2
    if(weaponCamera.aspect!==aspect || weaponCamera.fov!==fov){
      weaponCamera.aspect=aspect
      weaponCamera.fov=fov
      weaponCamera.updateProjectionMatrix()
    }
    updateOptic(i,ads)
    const dx=Math.atan2(sin(a.yaw-lastYaw),cos(a.yaw-lastYaw))
    const dy=a.pitch-lastPitch
    lastYaw=a.yaw
    lastPitch=a.pitch
    const load=i===9||i===3?1:i===2||i===8||i===4||i===10?.75:i===5?.55:0
    bob=damp(bob,min(1,a.speed/4.7),a.speed?8:10,dt)
    balance.update(dt,dx,dy,(r.side||0)*bob,(r.forward||0)*bob,load)
    strafe=balance.side.x
    run=balance.forward.x
    const swayX=balance.yaw.x*(.0066+.0016*load)
    const swayY=-balance.pitch.x*(.0072+.0013*load)
    const hand=a.lost.ra?-1:1
    const motion=hip*(1-reach*.8)*(1-look*.8)*(1-installing)
    // Probe down the barrel. Tuck it against the chest as walls enter reach,
    // then allow fire and aiming to take precedence over the cosmetic pose.
    const freePose=hip*(1-look)*(1-reach)*(1-deploy)*(1-swap)
    const ready=freePose*ease(t,.13,.43)
    const length=cfg.hip[2]+reachByModel[i]
    let blocked=0
    balance.corner=0
    if(g?.wall && ready>.01){
      const {x,y,z}=shotOrigin(a)
      eye.set(x,y-.02,z)
      const horizontal=cos(a.pitch)*length
      probe.set(x-sin(a.yaw)*horizontal,y-.06+sin(a.pitch)*length,z-cos(a.yaw)*horizontal)
      const contact=g.wall(eye,probe,1)
      if(contact)blocked=1-ease(contact.time,.44,1)
      if(g.mode==='siege'&&!a.rope&&blocked<.5&&Math.abs(a.pitch)<.93)
        balance.corner=corner(g,eye,probe,sin(a.yaw),cos(a.yaw))
    }
    nearWall=damp(nearWall,blocked,blocked?16:21,dt)
    const tuck=nearWall*ready*(1-vault)
    sprint=damp(sprint,a.stance?0:ease(a.speed,3.2,4.55)*ease(run,.13,.78),a.speed>3?9:16,dt)
    const airborne=!!a.airborne
    if((!airborne&&wasAir)||(!a.vault&&vaulted)){
      landTime=0
      impact=vaulted?.72:clamp(fallSpeed/5.4,.42,1.4)
    }else landTime+=dt
    if(airborne)fallSpeed=max(0,-(a.vy||0))
    wasAir=airborne
    vaulted=!!a.vault
    const impactDip=bump(landTime,0,.146)
    const recovery=bump(landTime,.083,.301)
    const land=impact*(impactDip-.73*recovery+.14*bump(landTime,.233,.42))*hip
    air=damp(air,airborne?1:0,airborne?16:21,dt)
    const racing=!!(a.sprint||a.sprinting)&&!a.vault&&!airborne
    running=damp(running,racing?ease(a.speed,2.31,6.51):0,racing?10:16,dt)
    braking=damp(braking,r.launch||0,12,dt)
    rollCarry=damp(rollCarry,clamp((r.rotary||0)*.22,-1,1),9,dt)
    const jump=air*ready
    const riseSpeed=clamp((a.vy||0)/5.43,-1,1)*jump
    const rush=running*ready*(1-vault)*(1-tuck)
    const jog=sprint*ready*(1-tuck)*(1-vault)*(1-air)*(1-.23*rush)
    const vaultPush=ease(progress,.136,.626)*vault
    const build=r.build||0
    const palmOpen=bracing>.27||operate>.29||build>.3||hold>.19
    if(palmOpen)left.geometry=models.Brace
    if(a.hp<lastHP){
      hurtAge=0
      const zone=r.zone||''
      hurtSide=zone[0]==='l'?-1:zone[0]==='r'?1:(r.hitSide||1)
      wound=clamp(.24+(lastHP-a.hp)*.014)
      hurtArm=zone==='la'||zone==='ra'
    }else hurtAge+=dt
    lastHP=a.hp
    const shock=wound*(exp(-hurtAge*13)-.24*bump(hurtAge,.069,.29))
    const stumble=shock*freePose*(hurtArm?1.24:1)
    const regrip=stow||shot?0:span(swapAge,0,cfg.draw*.39,cfg.draw*.55,cfg.draw+.015)*hip
    const travel=motion*bob*(1-air*.87)*(1-vault)*(1-.62*running)
    const gait=balance.walk(dt,a.speed,a.sprinting,load)
    const weightShift=clamp(g.graphics?.cameraMotion??1,0,1.25)
    const short=pistol||i===1||i===7
    armSwing=damp(armSwing,cos(gait-.15),17-6*load,dt)
    const stomp=cos(2*gait-.49)*weightShift
    const foot=armSwing*travel*weightShift
    const stride=rush*armSwing*weightShift
    const drive=-rush*stomp
    const lift=(-.48*stomp+.14*sin(2*gait)*weightShift)*travel
    const plant=bump((1+gait/PI)%1,.71,.98)*jog*weightShift
    const recoilLag=braking*ready*(1-vault)*(1-air)
    const offAxis=rollCarry*travel
    const advance=sin(gait-.37)*rush*weightShift
    const carry=(short?1:0)*rush
    const arc=armSwing*carry*weightShift
    const sweep=sin(gait-.46)*carry*weightShift
    const mass=(1-.41*load)
    const tilt=(cos(gait-.28)-.178*sin(3*gait))*mass*rush*weightShift
    const driftX=clamp(swayX,-.033,.033)*motion*weightShift
    const driftY=clamp(swayY,-.028,.028)*motion*weightShift
    // Hold the butt against the shoulder and turn the muzzle through a
    // separate, smaller arc. Both gloves inherit the receiver transform.
    const freedom=ready*weightShift*(1-vault)*(1-air)*(1-installing)*(1-operate)
    const doorway=balance.slice.x*freedom*(1-tuck)*(1-.47*bob)
    const driveShift=clamp(balance.forward.v*.21,-1,1)*freedom
    const shiftSide=clamp(balance.side.v*.20,-1,1)*freedom
    const stock=-.58*driftX+.021*shiftSide+.023*doorway
    const heel=.56*smoothHeel(gait)*travel*weightShift
    const shoulder=ads*hip*4*(1-swap)*(1-look)*(1-reach)*weightShift
    const breathe=(sin(r.clock*1.74)*.0021+sin(r.clock*3.48+.38)*.00057)*motion
    // Stock travels rearward first. Muzzle rises, passes through the rest angle,
    // then recovers. More mass and the slower bolt action extend settling time.
    const recoil=exp(-cfg.settle*t)
    const strain=ease(a.recoil?.n||0,1,9)*(1-ease(t,.11,.44))
    const rise=(.71+cfg.settle*t*1.44)*recoil*(1+.19*strain)-.086*bump(t,.068,.208)
    const follow=(a.heat||0)*motion*(i===1?.018:.005)
    const x=(cfg.hip[0]-.054*portrait)*hip+driftX+.014*foot-.017*strafe*motion
      +.008*direction*recoil*hip-.061*reach-.048*look+.038*swap
      -.029*offscreen-.012*charging-.013*tug+.016*freshMag+.081*brace-.016*study
      +((i===7?.058:.027)+portrait*(pistol?.021:.073))*peek+.023*tuck+jog*(.022+.018*sin(gait+.22))+.024*stumble*hurtSide
      -.064*chambering-(i===4?.114:0)*check-(i===8?.128:i===9?.086:i===10?.046:0)*reach
      +.032*rush+.017*stride+.010*advance+.018*offAxis-.019*recoilLag
      +.051*carry-.026*arc+.013*jump+.013*land+.072*vault+.027*vaultPush
    const y=-cfg.hip[1]*hip-cfg.sight*ads+.008*lift+driftY+breathe
      +(.013*rise+.008*catchGrip-.017*cycle+.004*seat)*hip-.302*swap-.20*deploy+.091*reach+.106*look
      -.013*run*motion-.014*tug+.016*freshMag+.012*insert-.216*brace-.017*transfer+.01*study
      +.04*check-.012*peek-.06*(i===8?reach:0)+.009*glance-.032*tuck-.036*jog-.009*plant-.029*stumble+.092*chambering
      +.034*rush+.011*drive-.024*recoilLag-.017*tilt
      -.024*carry+.034*arc-.014*sweep-.014*jump-.029*riseSpeed-.045*land-.044*vault+.029*vaultPush
    const z=-lerp(cfg.hip[2],cfg.eye,ads)-portrait*.078*hip
      +cfg.travel*recoil*(1-.58*ads)+.009*lift-.019*run*motion
      -.04*reach-.055*look+.056*swap+.024*deploy+.021*rack*hip-.017*offscreen+.008*freshMag
      +.032*study-.025*transfer
      -.099*(i===7?reach:0)+.041*tuck+.021*jog+.026*stumble+.013*catchGrip+.011*strain*hip-.029*check
      +.025*rush+.028*advance+.043*recoilLag
      +.042*carry-.044*arc+.027*jump+.022*land+.044*vault
    const pitch=cfg.kick*rise*(1-.59*ads)+follow-.007*hip+.42*driftY+.013*lift
      +(i===9?-.035:i===8?.103:i===10?.132:.204)*reach-.155*look-.62*swap-.69*deploy+.032*seat-.055*cycle
      +.025*catchGrip-.018*r.flinch-.041*tug+.063*offscreen-.061*charging-.18*brace
      +.047*study+.082*transfer
      -.091*check+.034*glance-.29*tuck-.129*jog-.027*plant-.087*stumble+.134*chambering
      -.037*rush+.016*drive+.043*advance-.068*recoilLag
      +(pistol?.518:.673)*carry+.092*arc-.039*sweep+.082*jump-.126*riseSpeed-.101*land+.534*vault-.119*vaultPush
    const yaw=hand*((pistol?.091:i===4||i===5||i===10?.172:i===9?.207:.125)*hip+.66*driftX+.014*foot
      +.017*direction*recoil+(i===8?-.64:i===9?.183:i===10?.194:.31)*reach+turn+.093*swap-.036*cycle+.04*tug+.075*offscreen-.045*charging
      +(i===4?-.914:.103)*check+.325*tuck+jog*(.196+.043*foot)-.041*stumble*hurtSide+.242*chambering
      +.357*rush+.086*tilt+.047*advance+.056*offAxis
      -(pistol?.474:.621)*carry-.064*sweep+.061*jump+.035*land-.184*vault+.055*vaultPush)
    const roll=hand*(-.056*hip-.84*driftX+.018*foot-.089*strafe*motion
      -.023*run*motion-(oneHand?.47:i===8?-.64:i===9?.34:i===7?-.515:i===4&&check>.01?-.41:i===10?-.36:i===3?.28:pistol?.61:.79)*reach+bank+.155*swap
      -.153*cycle+.035*seat+.052*r.flinch+.017*direction*rise
      -.054*tug+.097*offscreen-.094*freshMag+.151*charging+.053*rack+.21*brace
      -.061*study-.092*check-.093*glance-.24*tuck+jog*(.246+.052*foot)
      +.13*shock*hurtSide+.075*catchGrip*hip+.039*strain*direction-.528*chambering
      -.414*rush+.089*tilt+.051*drive-.142*offAxis
      +.5*carry+.103*arc+.091*sweep-.119*jump-.068*riseSpeed+.082*land-.565*vault+.102*vaultPush)
    vm.scale.x=hand
    // Let weight settle onto the elbows and return to a stable sight picture.
    // The support arm is solved independently for rappelling and interaction.
    const slip=(r.transfer||0)*freePose*weightShift
    const prone=(r.prone||0)*freePose
    const crawl=prone*clamp((r.pace||0)*1.55)*weightShift
    const hang=(r.climb||0)*freePose
    const hoist=hang*(r.friction||0)*weightShift
    const push=sin(r.crawl||0)
    const rock=cos(r.crawl||0)
    const utility=operate*freePose
    vm.rotation.set(pitch-.042*driveShift-.012*heel-.026*shoulder-.163*slip-.034*crawl*rock-.074*hoist+.026*prone-.317*utility,
      yaw+.68*stock+hand*(.068*slip+.044*push*crawl+.072*hang-.144*utility),
      roll+.115*doorway-.091*shiftSide-.041*shoulder+hand*(-.148*slip-.051*prone+.084*push*crawl+.167*hang+.097*hoist*rock-.379*utility),'YXZ')
    // Pivot around the eye relief when aligned; this keeps the illuminated
    // reticle on the same line as the simulation ray while taking a step.
    const lensZ=heavy?.136:i===8?.130:i===3?.104:i===7?-.087:pistol?.05:.016
    center.set(0,cfg.sight,lensZ).applyQuaternion(vm.quaternion)
    vm.position.set(hand*x-center.x*ads,y+(cfg.sight-center.y)*ads,z+(lensZ-center.z)*ads)
    vm.position.x+=stock*.6-.009*shoulder+hand*(.013*crawl*push+.019*slip+.021*hang+.072*utility)
    vm.position.y+=-.010*heel-.011*driveShift+.006*shoulder-.022*slip+.009*prone-.022*crawl+.009*crawl*rock-.028*hang-.029*hoist*push-.104*utility
    vm.position.z+=.024*driveShift+.012*shoulder+.02*Math.abs(doorway)+.016*slip-.027*prone+.033*crawl*push+.038*hang+.018*hoist*rock+.064*utility
    if(a.lean){
      vm.rotateZ(-.133*a.lean*hip)
      vm.position.x+=.014*a.lean*hip
    }
    vm.position.y-=.94*max(build,installing)
    vm.updateMatrix()
    // Match the projected aperture as recoil changes eye relief. This also
    // prevents the supporting hand from intruding into a magnified view.
    const aperture=heavy||i===3||i===8?ease(ads,.918,.998)*(heavy?.04288:i===8?.03296:.03394)/max(.09,-vm.position.z-center.z):0
    finish.userData.aperture.value=aperture
    strong.mat.userData.aperture.value=support.mat.userData.aperture.value=aperture

    // Magazines and controls use the receiver's local coordinates. The palm
    // tracks the lower end until the new magazine locks into the well.
    const magazine=pistol?sidearmMag:mag
    const lean=offscreen*lerp(-.16,.18,ease(reload,.384,.454))
    if(magazine){
      magCenter.set(0,pistol?-.118:heavy?-.095:-.149,pistol?.047:heavy?-.156:-.175)
      magazine.rotation.set(.16*offscreen+.78*peek+.14*glance,lean*.47-.39*peek,lean-.16*peek,'YXZ')
      hinge(magazine,magCenter)
      magazine.position.x-=offscreen*.087+(pistol?.153:heavy?.207:i===5?.155:.198)*peek
      magazine.position.y-=(pistol?.148:heavy?.18:.218)*strip+.221*offscreen-(heavy?.013:.046)*peek
      magazine.position.z+=(pistol?.034:heavy?-.016:-.049)*strip+.055*offscreen-.048*peek
      if(portrait>0){
        magazine.position.x+=(pistol?.035:.055)*peek*portrait
        magazine.position.y+=(pistol?.021:.042)*peek*portrait
      }
      gripPoint.set(0,pistol?-.118:heavy?-.082:-.124,pistol?.07:heavy?-.155:-.165)
      shift.copy(gripPoint).applyQuaternion(magazine.quaternion).add(magazine.position).sub(gripPoint)
    }
    for(let n=0;n<topRounds.length;n++)if(topRounds[n])
      topRounds[n].visible=i===n && strip>.08 && (a.ammo>0 || reload>.42)
    akRounds.visible=i===5 && strip>.08 && (a.ammo>0 || reload>.42)
    const slideStroke=max(chamber,1-ease(t,0,.065),pistol&&a.ammo===0&&(!a.reload||reload<.826)?1:0)
    slide.position.z=.044*slideStroke
    if(bolt)bolt.position.z=.065*(heavy?rack:max(rack,1-ease(t,.002,.048)))
    right.position.set(-.003,pistol?-.039:-.043,.011)
    if(trigger){
      const squeeze=1-ease(t,.013,.095)
      trigger.rotation.set(.066*squeeze,.24*squeeze-.31*max(look,reach),.09*reach)
      hinge(trigger,triggerPivot)
    }
    const free=grip*(1-grip)*4
    const out=handle*(1-handle)*4
    if(pistol){
      left.position.set(
        lerp(-.012,-.008+shift.x,grip)-free*.059-handle*.042-out*.067-regrip*.064+.025*peek,
        lerp(-.058,-.118+shift.y,grip)+handle*.12+out*.013-free*.032-regrip*.092+.02*peek,
        lerp(.02,.07+shift.z,grip)+handle*(-.012+chamber*.044)-.012*peek)
      left.rotation.set(grip*-.12+.041*handle+.52*peek,.09*free-.28*peek,grip*.19-handle*.32+lean-.16*peek)
    }else{
      const base=heavy?-.328:-.286
      left.position.set(
        lerp(-.007,-.012+shift.x,grip)-.052*free-.09*handle-.052*out-.007*look,
        lerp(.009,(heavy?-.082:-.124)+shift.y,grip)-.028*free+.05*handle-.012*out,
        lerp(base,(heavy?-.155:-.165)+shift.z,grip)+(-.055-base+rack*.065)*handle+.012*look
        +.096*regrip+.019*jog+.052*tuck+(hurtArm?.034*stumble:0))
      left.rotation.set(-1.16*grip-.26*handle+.028*look+.78*peek,-.15*free+lean*.47-.39*peek,
        .085*grip+.29*handle+.035*look+lean-.16*peek)
    }
    // Each mechanism has a different operation. Keep the gun in receiver
    // space while the free hand follows the latch, carrier or bolt.
    if(i===3){
      const coverOpen=max(span(reload,.041,.14,.692,.766),pull*.49)
      cover.rotation.x=-1.05*coverOpen
      hinge(cover,pivot.set(0,.068,-.267))
      const unlock=span(reload,.143,.225,.584,.65)
      const unhook=span(reload,.205,.28,.523,.577)
      const low=span(reload,.257,.361,.443,.557)
      box.rotation.set(.16*low,.25*low,-.27*low)
      hinge(box,pivot.set(0,-.093,-.159))
      box.position.x-=.113*low
      box.position.y-=.162*unhook+.25*low
      box.position.z+=.088*low
      belt.visible=a.ammo>0||reload>.42
      const linked=reload>.42?10:clamp(a.ammo??10,0,10)
      belt.geometry.setDrawRange(0,linked*belt.geometry.index.count/10)
      belt.rotation.set(.16*low,.25*low,-.57*unlock)
      hinge(belt,pivot.set(.078,-.027,-.164))
      belt.position.add(box.position)
      belt.position.x+=.026*unlock
      belt.position.y-=.065*unlock
      const slide=max(span(reload,.842,.878,.885,.915),initialRack,1-ease(t,0,.066))
      pkBolt.position.z=.087*slide
      const touch=max(span(reload,.001,.04,.119,.201),span(reload,.644,.698,.759,.809),check)
      const grab=span(reload,.14,.209,.548,.636)
      const feed=max(span(reload,.132,.157,.171,.22),span(reload,.554,.611,.64,.682))
      const cock=max(span(reload,.77,.838,.915,.988),chambering)
      left.position.set(-.008-.042*regrip,.006,-.382+.041*regrip+.03*tuck)
      if(touch){
        gripPoint.set(-.061,.082,-.103).applyQuaternion(cover.quaternion).add(cover.position)
        left.position.lerp(gripPoint,touch)
      }
      left.position.lerp(gripPoint.set(-.049,-.129,-.165).add(box.position),grab)
      left.position.lerp(gripPoint.set(.033,.064-.032*unlock,-.141),feed)
      left.position.lerp(gripPoint.set(-.067,.03,-.125+pkBolt.position.z),cock)
      left.position.x-=.099*max(grab*(1-grab),touch*(1-touch),cock*(1-cock))*4
      left.rotation.set(-1.04*grab-.34*touch+.17*feed,.3*grab,.86*touch-.61*feed+.38*cock)
    }
    if(i===4){
      const rack=max(span(t,.128,.267,.296,.452),initialRack,.63*pull)
      pump.position.z=.095*rack
      const loading=pumpLoad,u=action
      const lift=span(u,.026,.419,.642,.991)
      const push=ease(u,.203,.692)
      shell.visible=u>.055&&u<.676
      shell.position.set(-.074*(1-lift),-.151+.131*lift+.031*push,-.052-.109*push)
      shell.rotation.set(.34*(1-push),.3*(1-push),.4*u)
      if(pull>.13&&a.ammo>0){
        shell.visible=true
        shell.position.set(.022,.058,-.178+.024*pull)
        shell.rotation.set(0,0,0)
      }
      left.position.set(-.008,.014,-.375+pump.position.z+.069*regrip+.04*tuck)
      left.position.lerp(gripPoint.set(-.091+.072*lift,-.164+.113*lift,-.037-.098*push),loading)
      left.rotation.set(-.3*loading-.04*rack,.48*loading*(1-lift),-.64*loading)
      right.position.set(-.005,-.022,.023)
    }
    if(i===10){
      // The thumb moves the top lever before the barrels drop. Support
      // the forend until the action opens, then reach down for the pair.
      const inspect=max(pull,.38*initialRack)
      const tilt=hingeBarrels(barrels,action,inspect)
      const release=max(span(action,.03,.104,.192,.249),span(action,.802,.862,.89,.936),.36*inspect)
      latch.rotation.y=.59*release
      hinge(latch,pivot.set(0,.079,-.052))
      barrels.updateMatrix()
      if(action>=.24&&!pairReleased){
        pairReleased=true
        if(action<.37)spent=clamp(2-a.ammo,0,2)
      }
      for(let j=0;j<2;j++)cartridgePose(pair[j],j*2-1,a,action,inspect)
      const take=serviceGrip(action)
      const low=1-ease(action,.365,.545)
      const seat=ease(action,.543,.672)
      const snap=bump(action,.871,.94)
      left.position.set(-.01,.024,-.344+.054*regrip+.033*tuck)
      gripPoint.set(-.023-.143*low,.061-.167*low,-.017+.064*low-.063*seat)
      left.position.lerp(gripPoint,take)
      left.position.x-=.068*take*(1-take)*4
      left.position.applyQuaternion(barrels.quaternion).add(barrels.position)
      left.rotation.set(-.725*tilt+.55*take,.06*take-.40*take*low,-.47*take)
      right.position.set(-.004,-.02+.01*release,.023-.008*snap)
      right.rotation.set(.095*release,.139*release,.052*release)
      vm.rotateX(.052*snap-.032*bump(action,.119,.236))
      vm.updateMatrix()
    }
    if(i===5){
      const rock=span(reload,.147,.219,.58,.665)
      mag.rotation.x+=.2*rock
      mag.position.z+=.022*rock
      mag.position.y-=.009*rock
      akBolt.position.z=.086*max(rack,1-ease(t,.002,.058))
      left.position.z-=.016*(1-grip)+.02*grip
      left.position.y+=.013*(1-grip)
      left.rotation.x+=.32*grip
      left.position.x+=.16*handle
      left.position.y+=.074*handle+.122*out
      left.position.z-=.059*handle
      left.rotation.z-=1.1*handle
    }
    if(i===6){
      const swing=max(span(reload,.07,.155,.71,.805),pull)
      const eject=span(reload,.19,.276,.48,.578)
      const exchange=span(reload,.258,.36,.423,.544)
      const charge=span(reload,.493,.564,.581,.669)
      const rotation=PI/3*((6-(a.ammo??6))-(1-ease(t,0,.059)))
      drum.rotation.set(.05*swing,-.176*swing,rotation)
      hinge(drum,pivot.set(0,.047,-.074))
      drum.position.x=-.072*swing+drum.position.x
      drum.position.y-=.026*swing
      // Release all six cases together, then let each one tumble freely.
      if(reload>=.27&&!cylinderReleased){
        cylinderReleased=true
        if(reload<.39){
          for(let n=0;n<6;n++){
            const item=brass[n],angle=n*PI/3
            item.age=0
            item.spin=11+4*n
            item.mesh.position.set(.019*sin(angle),.047+.019*cos(angle),-.004)
              .applyQuaternion(drum.quaternion).add(drum.position).applyMatrix4(vm.matrix)
            item.mesh.quaternion.copy(vm.quaternion).multiply(drum.quaternion)
            item.mesh.scale.set(1,1,1.14)
            item.velocity.set(-.31+.47*sin(angle),-.18+.32*cos(angle),.52+.049*n)
              .multiply(vm.scale).applyQuaternion(vm.quaternion)
          }
        }
      }
      six.position.set(0,0,.071*eject+.19*exchange+.057*charge)
      six.visible=reload<.27||reload>.45
      const rounds=six.geometry.index.count
      if(a.checkAt!=null&&pull>.05)six.geometry.setDrawRange(0,rounds*clamp(a.ammo/6))
      else six.geometry.setDrawRange(0,rounds)
      hammer.rotation.x=.58*max(span(t,.075,.132,.183,.246),initialRack)
      hinge(hammer,pivot.set(0,.045,.009))
      const handOver=max(span(reload,.012,.123,.761,.91),check)
      const receive=max(span(reload,.131,.206,.268,.365),span(reload,.409,.518,.685,.741))
      left.position.set(-.009,-.058,.009)
      left.position.lerp(gripPoint.set(-.082-.037*swing,.004,-.046),handOver)
      left.position.lerp(gripPoint.set(-.091-.102*exchange,.014-.16*exchange,.021+six.position.z*.59),receive)
      left.rotation.set(.53*handOver-.41*receive,-.35*handOver,.28*receive)
    }
    if(i===7){
      const lift=span(reload,.143,.236,.524,.644)
      const release=span(reload,.221,.313,.461,.539)
      const low=span(reload,.264,.337,.452,.529)
      const taking=max(span(reload,.01,.133,.646,.729),check)
      const retract=max(rack,1-ease(t,0,.034))
      pdwBolt.position.z=.054*retract
      top.rotation.set(-.476*lift+.32*release-.28*peek,-.51*release+.32*peek,.2*lift+.58*peek)
      hinge(top,pivot.set(0,.085,-.191))
      top.position.z+=.108*lift+.092*release+.036*pull
      top.position.y+=.035*lift-.231*low+.032*pull
      top.position.x-=.169*release+.143*peek
      const n=reload>.417?50:clamp(a.ammo,0,50)
      cartridges.geometry.setDrawRange(0,Math.ceil(n/2)*cartridges.geometry.index.count/25)
      right.position.set(-.013,-.024,-.072)
      left.position.set(-.009,-.035,-.155+.046*regrip+.018*tuck)
      gripPoint.set(-.028,.105,-.069).applyQuaternion(top.quaternion).add(top.position)
      left.position.lerp(gripPoint,taking)
      left.position.lerp(gripPoint.set(-.061,.039,-.205+pdwBolt.position.z),handle)
      left.position.x-=.091*(free+out)
      left.rotation.set(-.136-.29*taking,.32*peek-.31*release,.21+.84*taking+.23*handle)
    }

    if(i===8){
      // A turn-bolt has three phases. Pivot the spherical knob around the
      // bore before translating it, then do the reverse as the breech closes.
      const operating=reload>0||check>0
      const operate=operating?0:span(t,.047,.14,.713,.843)
      const open=max(operating?0:span(t,.12,.231,.59,.72),span(reload,.035,.08,.898,.945),
        span(checkAt,.223,.384,1.205,1.387)*checking,chambering)
      const drawBolt=max(operating?0:span(t,.231,.385,.466,.59),span(reload,.08,.14,.83,.898),
        pull*.88,initialRack)
      const count=clamp(min(5-(a.ammo??0),a.reserve??5),1,5)
      const rounds=clamp((reload-.17)/.645)*count
      const u=rounds%1
      karBolt.rotation.z=1.265*open
      hinge(karBolt,pivot.set(0,.068,.003))
      karBolt.position.z+=.105*drawBolt
      karRound.visible=drawBolt>.62&&(a.ammo>0||rounds>.68)
      const pinch=span(u,.066,.542,.711,.991)
      const seat=ease(u,.382,.646)
      const load=span(reload,.128,.203,.79,.852)
      karLoad.visible=reload>.17&&reload<.815&&u<.63
      karLoad.position.set(.147-.075*pinch-.059*seat,.048+.086*pinch-.067*seat,-.064-.047*pinch)
      karLoad.rotation.set(.08+.21*(1-pinch),-.59*(1-pinch),-.12)
      const clutch=max(operate,check,span(reload,.003,.037,.939,.99),chambering)
      right.position.set(-.004,-.024,.018)
      gripPoint.set(.059,.021,.025).applyQuaternion(karBolt.quaternion).add(karBolt.position)
      gripPoint.x+=.018*check
      gripPoint.y-=.012+.021*check
      gripPoint.z+=.019
      right.position.lerp(gripPoint,clutch)
      right.position.x+=.035*clutch*(1-clutch)*4
      right.position.lerp(gripPoint.set(.119-.060*pinch,.034+.061*pinch,-.017-.067*pinch),load)
      right.rotation.set(.17*clutch-.56*load,.24*clutch-.23*load,.4*open-.91*load)
      if(trigger)trigger.rotation.y+=.23*clutch
      left.position.set(-.005,.037,-.347+.058*regrip+.03*tuck)
      left.rotation.set(.07*clutch,.015*look,.025*look)
    }
    if(i===9){
      const take=span(reload,.06,.212,.779,.948)
      const lift=a.reload?ease(reload,.136,.395):1
      const align=a.reload?ease(reload,.29,.538):1
      const seat=a.reload?ease(reload,.546,.803):1
      const lock=span(reload,.817,.884,.922,.98)
      const under=1-lift
      rocket.visible=!a.reload?(a.ammo>0&&t>.08):reload>.137
      rocket.rotation.set(-.184*(1-align),1.08*(1-align),.22*lock+.22*pull,'YXZ')
      hinge(rocket,pivot.set(0,.071,-.145))
      rocket.position.x-=.206*(1-align)+.033*under
      rocket.position.y+=.114*(1-align)-.581*under
      rocket.position.z+=.31*under-.414*(1-seat)
      striker.rotation.x=-.67*max(1-ease(t,0,.123),lock)
      hinge(striker,pivot.set(0,.019,.035))
      left.position.set(-.008,-.028,-.178+.035*regrip)
      gripPoint.set(-.034,.065,-.246-.286*seat).applyQuaternion(rocket.quaternion).add(rocket.position)
      left.position.lerp(gripPoint,take)
      left.position.z-=.167*pull
      left.rotation.set(-.96+.981*take+.59*pull+.77*look,1.02*(1-align)*take,-.07-.14*take)
      right.position.set(-.004,-.04,.003)
    }

    // During a full sprint, the free glove leaves compact weapons
    // and follows the opposite foot. Swing it in eye space so movement of
    // the receiver cannot drag the wrist back through the player's chest.
    const anchor=oneHand||operate>.05?0:hang*ease(t,.23,.51)
    const swingGrip=oneHand?0:ease(carry,.045,.93)*(1-bracing)
    tucked.visible=swingGrip>.45&&!palmOpen
    if(swingGrip>0){
      if(tucked.visible)left.geometry=fist
      reachRotation.copy(vm.quaternion).invert()
      gripPoint.set(-.194+.042*sin(gait-.71)-.036*strafe,
        -.243-.113*armSwing+.019*stomp,-.414+.149*armSwing-.044*sin(gait-.04))
      gripPoint.sub(vm.position).applyQuaternion(reachRotation)
      left.position.lerp(gripPoint,swingGrip)
      left.position.y-=swingGrip*(1-swingGrip)*.364
      plantEuler.set(.29-.23*armSwing,.59+.21*armSwing,-.71-.19*sin(gait))
      palmRotation.setFromEuler(plantEuler).premultiply(reachRotation)
      left.quaternion.slerp(palmRotation,swingGrip)
    }

    if(!oneHand&&(hang>.001||operate>.001)){
      const scan=r.deviceKind==='scan'||r.deviceKind==='emp'
      const touch=ease(r.engage||0,.128,.56)
      const weight=clamp(operate+hang*ease(t,.23,.51))
      reachRotation.copy(vm.quaternion).invert()
      if(operate>.001){
        gripPoint.set(-.184+.089*touch,-.371+(scan?.299:.263)*touch,
          -.213-(scan?.141:.371)*touch)
        plantEuler.set(.64-.831*touch,-.27+.39*touch,.388-.368*touch)
      }else{
        gripPoint.set(-.171+.018*hoist*rock,-.198+.112*hoist*push,-.421+.039*hoist*rock)
        plantEuler.set(.203-.19*hoist*rock,.58,-.49)
      }
      gripPoint.sub(vm.position).applyQuaternion(reachRotation)
      left.position.lerp(gripPoint,weight)
      palmRotation.setFromEuler(plantEuler).premultiply(reachRotation)
      left.quaternion.slerp(palmRotation,weight)
    }

    if(anchor>.45){
      left.geometry=fist
      tucked.visible=line.visible=true
      const rotation=hand*(.127+.04*hoist*rock)
      line.rotation.set(-.177+.02*push,0,rotation)
      feed.value=a.y||0
      line.position.set(-.043,.03,-.017).applyQuaternion(left.quaternion).add(left.position)
      line.position.applyMatrix4(vm.matrix)
      line.scale.x=line.scale.z=ease(anchor,.45,.85)
    }
    if(bracing>0){
      // During traversal the palm plants independently of the weapon.
      // Keep that point in eye space as the gun clears the obstacle.
      const crest=clamp(((a.vault.peak??1.2)-(a.vault.y??0)-.51)/1.39)
      const advance=ease(progress,.194,.694)
      reachRotation.copy(vm.quaternion).invert()
      gripPoint.set(-.092-.064*advance,-.085+.059*crest-.083*advance,
                    -.581+.199*advance)
      gripPoint.sub(vm.position).applyQuaternion(reachRotation)
      left.position.lerp(gripPoint,bracing)
      left.position.y-=bracing*(1-bracing)*.28
      plantEuler.set(.159-.59*advance,-.224+.098*advance,.046)
      palmRotation.setFromEuler(plantEuler).premultiply(reachRotation)
      left.quaternion.slerp(palmRotation,bracing)
    }
    if(build>.001){
      const tap=r.tap,level=r.tier
      reachRotation.copy(vm.quaternion).invert()
      const tilt=.094*level+.061*sin(r.work*19)
      if(!oneHand){
        gripPoint.set(-.094-.091*tap,-.114+.074*level,-.561+.033*level)
        left.position.lerp(gripPoint.sub(vm.position).applyQuaternion(reachRotation),build)
        plantEuler.set(.443-.313*tap,.056,tilt)
        left.quaternion.slerp(palmRotation.setFromEuler(plantEuler).premultiply(reachRotation),build)
      }
      nailer.visible=build>.33
      nailer.scale.x=hand
      nailer.rotation.set(.054-.123*tap+.091*level,.23*hand,-.063*hand,'YXZ')
      nailer.position.set(hand*(.093+.029*tap),-.202+.078*level+.032*tap-.56*(1-build),-.313-.108*tap)
      gripPoint.copy(nailer.position)
      gripPoint.x*=hand
      right.position.lerp(gripPoint.sub(vm.position).applyQuaternion(reachRotation),build)
      right.quaternion.slerp(palmRotation.copy(nailer.quaternion).premultiply(reachRotation),build)
    }
    if(job&&hold>.001){
      const kind=job.kind
      if(!gear.has(kind)){
        const item=installationTool(own,kind)
        gear.set(kind,item)
        weaponScene.add(item)
      }
      const item=lastTool=gear.get(kind)
      item.visible=hold>.18
      const s=stage,rest=1-hold
      const touch=span(s,.29,.61,.78,.98)
      const high=kind==='scan'||kind==='emp'
      const floor=kind==='sensor'||kind==='trap'||kind==='jammer'
      const place=high||fixing?0:ease(s,.42,.83)
      const press=high?bump(s,.416,.786):0
      const push=high?0:bump(s,.594,.807)
      const shake=sin(41*s)*.005*touch
      reachRotation.copy(vm.quaternion).invert()
      const mirror=a.lost.ra?-1:1
      // Solve relative to the unmirrored weapon origin. A left-handed
      // operator already reflects this entire hierarchy on the X axis.
      reachRotation.y*=mirror
      reachRotation.z*=mirror
      const grab=ease(hold,.07,.31)
      const actorPoint=(mesh,x,y,z,pitch,yaw,roll)=>{
        gripPoint.set(x-mirror*vm.position.x,y-vm.position.y,z-vm.position.z).applyQuaternion(reachRotation)
        mesh.position.lerp(gripPoint,grab)
        plantEuler.set(pitch,yaw,roll,'YXZ')
        mesh.quaternion.slerp(palmRotation.setFromEuler(plantEuler).premultiply(reachRotation),grab)
      }
      tucked.visible=false
      line.visible=false
      if(fixing){
        const bracket=job.normal.y!==0
        const reach=bracket?.065:0
        const sweep=ease(s,.051,.165)
        const brace=span(s,.025,.077,.139,.194)
        // Raise the first strip with both hands. Brace the growing plate
        // with the support hand, moving the drive bit to each socket.
        const tap1=bump(s,.19,.272),tap2=bump(s,.47,.552),tap3=bump(s,.766,.85)
        const impact=tap1+tap2+tap3
        const line=ease(s,.275,.441)-ease(s,.565,.738)
        const release=ease(s,.13,.205)
        const x=.112-.164*line+.036*impact
        const y=-.128+.154*ease(s,.26,.823)-reach-.27*(1-release)+.014*impact
        const z=-.379-.147*impact-.07*line+.048*bump(s,.308,.421)
        const jitter=sin(g.clock*125)*impact
        const slide=-.328+sweep*.429
        liftBar.visible=brace>.18
        liftBar.position.set(0,slide,-.557+.168*(1-brace))
        liftBar.rotation.set(.26*(1-sweep),.04*sin(s*28),.052*cos(s*38))
        item.visible=release>.24&&hold>.22
        item.position.set(x*mirror,y-.28*rest+.003*jitter,z)
        item.rotation.set(.088+.096*impact+.012*jitter,(.169-.28*line)*mirror,(-.059+.061*line+.015*jitter)*mirror,'YXZ')
        actorPoint(right,lerp(.137,x,release),lerp(slide-.022,y-.073-.28*rest,release),lerp(-.536,z+.023,release),
          lerp(.88,.136,release),.07,.153*brace-.088)
        if(!oneHand)actorPoint(left,-.189+.041*line,lerp(slide-.014,y+.018-.32*rest,release),
          -.558-.038*impact+.023*line,.42-.21*release,.128,.04-.26*brace)
      }else{
        // The electronics face the operator during arming. Deployment then
        // carries the unit down to the floor or forward against the panel.
        const x=(high?-.013:.027)+.019*shake-.046*place
        const y=(high?-.053:floor?-.119:-.087)-rest*.24-(floor?.11:.018)*place+.022*push
        const z=(high?-.418:floor?-.457:-.476)-place*.166-.026*touch+.014*push
        const pitch=high?-.188+.055*press:floor?.427-.38*place:-.104+.109*place
        const yaw=(high?.09:-.214)*(1-place)
        const roll=(high?-.084:-.133)*(1-place)+shake
        item.position.set(x*mirror,y,z)
        item.rotation.set(pitch,yaw*mirror,roll*mirror,'YXZ')
        item.visible=hold>.27&&(high||s<.84)
        const w=high?.106:kind==='jammer'?.134:kind==='sensor'?.086:floor?.106:.127
        const tap=high?press:push*.24
        actorPoint(right,x+w-.046*tap,y-.015+.022*tap,z+.022+.028*tap,
          pitch-.135,.186+.068*tap,-.37+.226*tap)
        if(!oneHand)actorPoint(left,x-w+.012,y+.014-.027*touch,z+.027-.031*push,
          pitch+.121,.293-.15*place,.393-.18*touch)
      }
      item.scale.x=mirror
    }
    if(fingers){
      fingers.geometry=palmOpen?models.BraceFingers:models.SupportFingers
      fingers.visible=!pistol&&!tucked.visible||palmOpen
      if(palmOpen){
        fingers.rotation.set(-.48+.65*bracing-.27*vaultPush+.524*operate+.558*build+.49*hold,0,0)
        hinge(fingers,braceAxis)
      }else{
        fingers.rotation.set(0,0,-.49*max(free,out,regrip)-.12*look-.045*strip-.18*stumble)
        hinge(fingers,fingerPivot)
      }
    }
    // Sub-second sweep follows simulation time, so pausing also stops the
    // mechanical watch. All clients start with the dial at 10:10.
    const clock=((g.elapsed||0)+36600)%43200
    support.dial.set(1.3-clock*(PI/21600),-.51-clock%3600*(PI/1800),-1.85-clock%60*(PI/30))
    setGripShadows(vm,left,right,reachByModel[i])
    strong.pose(vm,right,false,0)
    support.pose(vm,left,!pistol&&!tucked.visible||palmOpen,offscreen)
    pulse(burst,r.fire,i,dt,ads,camera,a.ammo)
    const eject=boltCase&&t>=(i===4?.256:i===8?.35:.335)
    if(eject)boltCase=false
    animateBrass(dt,i===10?spent:Number((shot&&!heavy&&i!==4&&i!==6&&i!==8&&i!==9)||eject),i)
    if(g.graphics?.fragmentLife===0)shells.visible=false
    flashLight.position.copy(burst.position).applyMatrix4(vm.matrix)
    flashLight.position.z+=.08
    flashLight.intensity=burst.userData.light??r.fire*.34
  }
  return {firstPerson,lens:vm.userData.lens}
}

import * as T from './lib/three.module.min.js'

const dark=0x1a2329,rubber=0x12191e,brass=0xe09232,aluminium=0x778a8e,white=0xcbd4cf,ivory=0xf1e2c6
const pi=Math.PI,half=pi/2

// The axle, motor pods and observer turret share the same local frame.
// Only the lens currently supplying the player's picture is culled.
export function reconView3D(scene){
  const group=new T.Group(),part=new T.Object3D(),frame=new T.Object3D(),tint=new T.Color()
  group.name='Reconnaissance'
  scene.add(group)
  const batches=[]
  function batch(geometry,material,count){
    const mesh=new T.InstancedMesh(geometry,material,count)
    mesh.frustumCulled=false;mesh.count=0
    mesh.receiveShadow=mesh.castShadow=!material.isMeshBasicMaterial
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.setColorAt(0,tint);mesh.instanceColor.setUsage(T.DynamicDrawUsage)
    batches.push(mesh);group.add(mesh)
    return (x,y,z,w,h,l,ink,rx=0,ry=0,rz=0,power=1)=>{
      if(mesh.count>=count)return
      part.position.set(x,y,z);part.rotation.set(rx,ry,rz,'YXZ')
      part.scale.set(w,h,l);part.updateMatrix()
      mesh.setMatrixAt(mesh.count,part.matrix.premultiply(frame.matrix))
      mesh.setColorAt(mesh.count++,tint.setHex(ink).multiplyScalar(power))
    }
  }
  const box=batch(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.65,metalness:.18}),560)
  const tube=batch(new T.CylinderGeometry(.5,.5,1,16),new T.MeshStandardMaterial({roughness:.46,metalness:.31}),740)
  const diode=batch(new T.CylinderGeometry(.5,.5,1,12),new T.MeshBasicMaterial(),160)
  function lens(size,depth,lamp,power){
    tube(0,0,-depth,size,.042,size,dark,half)
    tube(0,0,-depth-.019,size*.87,.029,size*.87,aluminium,half)
    tube(0,0,-depth-.034,size*.73,.013,size*.73,0x13202a,half)
    diode(0,0,-depth-.041,size*.51,.004,size*.51,0x163748,half)
    diode(-size*.113,size*.124,-depth-.044,size*.143,.004,size*.143,0x71cfe1,half)
    diode(size*.62,size*.33,-depth-.02,size*.194,.008,size*.194,lamp,half,0,0,power)
  }
  function at(d,pitch=0,yaw=d.yaw){
    frame.position.set(d.x,d.y,d.z)
    frame.rotation.set(pitch,yaw,0,'YXZ')
    frame.scale.setScalar(d.kind==='drone'?.5:1)
    frame.updateMatrix()
  }
  function drone(d,lamp,power){
    at(d)
    box(0,-.028,0,.236,.089,.212,dark)
    box(0,.023,.017,.203,.031,.174,aluminium)
    box(0,.043,.025,.172,.018,.144,rubber)
    tube(0,0,0,.066,.334,.066,aluminium,0,0,half)
    for(let i=-2;i<=2;i++)box(.023*i,.054,.068,.013,.008,.047,dark)
    for(const s of [-1,1]){
      const x=s*.152
      tube(x,0,0,.231,.072,.231,rubber,0,0,half)
      tube(x+s*.034,0,0,.172,.016,.172,aluminium,0,0,half)
      tube(x+s*.041,0,0,.153,.017,.153,dark,0,0,half)
      tube(x+s*.049,0,0,.058,.012,.058,brass,0,0,half)
      for(let i=0;i<16;i++){
        const a=d.spin+i*pi/8,y=Math.cos(a),z=Math.sin(a)
        box(x,.118*y,.118*z,.071,.017,.021,0x252d31,a,s*.218)
        if(!(i%2))tube(x+s*.052,.056*y,.056*z,.015,.007,.015,aluminium,0,0,half)
      }
      box(.101*s,-.021,-.103,.023,.077,.023,brass)
      box(.073*s,-.018,.109,.035,.012,.008,brass)
      diode(.072*s,.015,.111,.017,.012,.017,lamp,half,0,0,power)
    }
    at(d,d.pitch)
    box(0,.021,-.061,.152,.112,.097,dark)
    box(0,.082,-.061,.165,.014,.113,brass)
    lens(.089,.116,lamp,power)
  }
  function security(d,lamp,power){
    at(d,0,0)
    if(d.mount==='ceiling'){
      tube(0,.399,0,.247,.053,.247,white)
      tube(0,.354,0,.154,.056,.154,dark)
      tube(0,.266,0,.078,.172,.078,aluminium)
    }else{
      const dir=d.mount==='north'?1:-1
      box(0,.258,.444*dir,.234,.31,.055,white)
      box(0,.276,.221*dir,.115,.103,.514,aluminium)
      box(0,.176,.362*dir,.081,.154,.068,dark,dir*.56)
      tube(0,.208,0,.08,.074,.08,dark)
    }
    tube(0,.187,0,.246,.038,.246,white)
    if(!d.alive){
      box(0,.131,0,.076,.123,.059,dark,.47)
      return
    }
    at(d)
    tube(0,.154,0,.204,.031,.204,dark)
    box(0,.128,0,.34,.048,.077,white)
    for(const s of [-1,1]){
      box(.155*s,.057,0,.037,.168,.073,ivory)
      tube(.164*s,0,0,.092,.046,.092,dark,0,0,half)
      tube(.179*s,0,0,.055,.023,.055,aluminium,0,0,half)
    }
    at(d,d.pitch)
    box(0,0,.021,.239,.185,.254,white)
    box(0,0,-.105,.221,.162,.043,dark)
    box(0,.098,-.033,.252,.024,.341,ivory)
    box(0,-.081,-.034,.232,.018,.22,aluminium)
    box(0,0,.154,.142,.112,.018,dark)
    for(let i=-2;i<=2;i++)box(.024*i,0,.166,.014,.09,.009,aluminium)
    lens(.135,.137,lamp,power)
  }
  return {
    update(dt,camera,g){
      for(const mesh of batches)mesh.count=0
      for(const d of g.recon||[]){
        if(d.id===g.view.reconId&&d.alive)continue
        const flash=d.light>g.clock
        const color=d.jammed?0x353638:flash?0xffd036:d.active?(d.team===g.view.team?0x49e6ff:0xff2c12):0x853315
        const power=d.jammed?.6:flash?9:d.active?3.9+1.5*Math.sin(7*g.clock):1.45
        if(d.kind==='camera')security(d,color,power)
        else if(d.alive)drone(d,color,power)
      }
      for(const mesh of batches){
        mesh.visible=mesh.count>0
        if(mesh.visible)mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true
      }
    },
    dispose(){
      group.removeFromParent()
      for(const mesh of batches){
        mesh.dispose();mesh.geometry.dispose();mesh.material.dispose()
      }
    }
  }
}

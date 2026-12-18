import * as T from './lib/three.module.min.js'

// One draw call per tool. Geometry is shared between the local camera and
// third person operators belonging to a single scene's resource owner.
const resources=new WeakMap()
const half=Math.PI*.5
export function installationTool(own,kind){
  if(!resources.has(own))resources.set(own,new Map())
  const cache=resources.get(own)
  if(cache.has(kind))return cache.get(kind).clone()
  const xyz=[],rgb=[],normals=[],indices=[]
  const frame=new T.Object3D(),tint=new T.Color(),v=new T.Vector3(),n=new T.Matrix3()
  const cube=new T.BoxGeometry(),cyl=new T.CylinderGeometry(.5,.5,1,14)
  function part(shape,c,x,y,z,w,h,d,rx=0,ry=0,rz=0){
    frame.position.set(x,y,z);frame.scale.set(w,h,d);frame.rotation.set(rx,ry,rz,'YXZ')
    frame.updateMatrix();n.getNormalMatrix(frame.matrix)
    tint.setHex(c)
    const at=xyz.length/3,{position,normal}=shape.attributes
    for(let i=0;i<position.count;i++){
      v.fromBufferAttribute(position,i).applyMatrix4(frame.matrix)
      xyz.push(v.x,v.y,v.z)
      v.fromBufferAttribute(normal,i).applyNormalMatrix(n)
      normals.push(v.x,v.y,v.z);rgb.push(tint.r,tint.g,tint.b)
    }
    for(const j of shape.index.array)indices.push(at+j)
  }
  const box=(...args)=>part(cube,...args)
  const tube=(c,x,y,z,r,h,rx=0)=>part(cyl,c,x,y,z,r,h,r,rx)
  const disk=(c,x,y,z,r,h)=>tube(c,x,y,z,r,h,half)
  const iron=0x384852,black=0x111820,caseCol=0x576467,steel=0xadb7b7,brass=0xe99829,white=0xe0dac4,cyan=0x4dfaff
  const screw=(x,y,z)=>{disk(steel,x,y,z,.007,.002);box(black,x,y,z+.0015,.005,.001,.001)}
  if(kind==='reinforce'){
    box(black,0,-.069,.025,.042,.138,.046,-.13)
    box(brass,0,-.069,.025,.045,.113,.028,-.13)
    box(iron,0,-.139,.03,.075,.04,.112)
    box(black,0,-.159,.03,.077,.013,.109)
    box(brass,0,-.132,.086,.049,.011,.006)
    box(brass,0,-.022,-.003,.026,.023,.028,-.26)
    disk(iron,0,0,.003,.095,.148)
    disk(brass,0,0,.034,.098,.065)
    disk(black,0,0,.077,.101,.022)
    disk(iron,0,0,.09,.079,.01)
    disk(steel,0,0,-.074,.074,.036)
    disk(black,0,0,-.103,.061,.047)
    disk(steel,0,0,-.141,.023,.041)
    disk(iron,0,0,-.183,.011,.055)
    for(let i=-3;i<=3;i++)box(black,0,.007*i,.096,.051-Math.abs(i)*.004,.004,.003)
    for(const s of [-1,1])for(const t of [-1,1])screw(s*.027,.025*t,.096)
    for(let i=0;i<12;i++){
      const phi=i*Math.PI/6
      box(iron,.031*Math.sin(phi),.031*Math.cos(phi),-.108,.007,.009,.031,0,0,-phi)
    }
    box(black,0,.044,-.006,.038,.018,.053)
    box(cyan,0,.048,.021,.02,.004,.003)
  }else if(kind==='thermal'||kind==='breach'){
    const paint=kind==='thermal'?brass:0x93a982
    box(iron,0,0,0,.27,.266,.054)
    box(black,0,0,.028,.248,.241,.016)
    box(caseCol,0,0,.052,.125,.23,.058)
    for(const s of [-1,1]){
      box(paint,s*.101,0,.039,.048,.24,.049)
      box(black,s*.101,0,.065,.021,.164,.004)
      for(const t of [-1,1]){
        box(steel,s*.126,t*.095,.041,.029,.042,.016)
        screw(s*.101,t*.104,.064)
        screw(s*.048,t*.104,.082)
      }
    }
    box(black,0,.011,.084,.084,.15,.011)
    for(let i=0;i<7;i++)box(i<5?0xff6233:iron,0,.061-i*.016,.091,.062,.009,.003)
    box(black,0,-.081,.084,.074,.024,.01)
    box(paint,0,-.082,.091,.064,.014,.005)
    for(let i=0;i<16;i++)box(i%3?iron:black,-.026+i*.0034,-.082,.094,.0014,.011,.001)
    disk(cyan,0,.102,.084,.011,.006)
  }else if(kind==='trap'||kind==='sensor'){
    const trap=kind==='trap'
    const r=trap?.234:.19
    tube(black,0,-.026,0,r,.049)
    tube(caseCol,0,.005,0,r*.93,.021)
    tube(iron,0,.021,0,r*.74,.027)
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,x=Math.sin(a)*r*.434,z=Math.cos(a)*r*.434
      box(steel,x,.021,z,.037,.03,.046,0,a)
      box(brass,x,.038,z,.029,.004,.016,0,a)
      tube(black,x,.042,z,.007,.003)
    }
    if(trap){
      tube(black,0,.038,0,.137,.022)
      tube(steel,0,.05,0,.088,.009)
      tube(black,0,.056,0,.066,.009)
      tube(0xc82c24,0,.061,0,.029,.004)
    }else{
      tube(black,0,.054,0,.117,.074)
      tube(steel,0,.095,0,.095,.026)
      tube(iron,0,.108,0,.107,.009)
      disk(caseCol,0,.063,.051,.056,.031)
      disk(0x0b243c,0,.063,.069,.041,.014)
      disk(cyan,-.006,.068,.076,.009,.002)
    }
  }else if(kind==='jammer'){
    box(black,0,-.018,0,.28,.084,.207)
    box(iron,0,.024,0,.267,.044,.192)
    for(const s of [-1,1]){
      box(caseCol,s*.108,.031,0,.019,.061,.207)
      for(let j=0;j<6;j++)box(black,s*.077,.047,.019*j-.044,.033,.008,.009)
      for(const q of [-1,1]){
        tube(steel,s*.121,.057,q*.069,.024,.036)
        tube(black,s*.121,.137,q*.069,.012,.132)
        tube(brass,s*.121,.202,q*.069,.014,.021)
      }
    }
    box(black,0,.051,0,.092,.017,.072)
    box(cyan,0,.061,0,.064,.005,.037)
    for(let i=0;i<7;i++)box(iron,.008*i-.024,.064,0,.004,.001,.012+.009*Math.cos(i*2))
    for(let i=0;i<10;i++)box(iron,.016*i-.072,-.011,.104,.007,.028,.004)
  }else{
    const radar=kind==='scan'
    box(iron,0,0,0,.203,.128,.036)
    box(black,0,.003,.019,.171,.105,.009)
    for(const s of [-1,1]){
      box(black,s*.096,0,0,.024,.144,.049)
      for(const q of [-1,1])screw(.095*s,.059*q,.026)
      tube(steel,s*.071,.071,0,.018,.031)
      tube(black,s*.071,.109,0,.009,.067)
    }
    disk(radar?cyan:brass,-.029,.005,.025,.084,.006)
    disk(0x13232d,-.029,.005,.029,.079,.006)
    for(let i=-1;i<=1;i++){
      box(radar?cyan:brass,-.029,.005+.017*i,.033,.045,.0017,.001)
      if(radar)box(cyan,-.029+.017*i,.005,.033,.0017,.045,.001)
    }
    disk(radar?0xff5b33:brass,-.021,.015,.036,.009,.002)
    for(let i=0;i<6;i++)box(i<4?cyan:iron,.047,.033-.009*i,.025,.042,.005,.003)
    disk(iron,.047,-.031,.03,.026,.015);disk(brass,.047,-.031,.038,.018,.004)
    box(white,0,.061,.021,.05,.005,.003)
  }
  cube.dispose();cyl.dispose()
  const geo=own(new T.BufferGeometry())
  for(const [name,data] of [['position',xyz],['normal',normals],['color',rgb]])geo.setAttribute(name,new T.Float32BufferAttribute(data,3))
  geo.setIndex(indices)
  const tool=new T.Mesh(geo,own(new T.MeshStandardMaterial({vertexColors:true,roughness:.52,metalness:.27})))
  tool.name='Toolkit · '+kind
  cache.set(kind,tool.clone())
  return tool
}

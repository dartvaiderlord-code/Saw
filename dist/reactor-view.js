// Блок 07 · turbine hall. Geometry is merged in world space so the blood
// projector, camera shadow pass and reflection pass see the same triangles.
import * as T from './lib/three.module.min.js'
import {lightField,reflectionPass} from './port.js'
import {radiance} from './bastion-light.js'
import {edgeDistances,reliefGLSL} from './material-finish.js'
import {BALANCE} from './balance.js'

const PI=Math.PI,TAU=2*PI,sin=Math.sin,cos=Math.cos
const ink=0x202c33,graphite=0x36434b,silver=0xabb9ba,white=0xe0dec9,brass=0xf0ac2e,
  cyan=0x2887a3,vermillion=0xc44620,night=0x0c1a21
const heat=new T.Color(4.5,1.53,.39),arc=new T.Color(.48,2.1,3.8),day=new T.Color(2.2,2.98,3.9)
const boxShape=new T.BoxGeometry(),poleShapes=new Map(),up=new T.Vector3(0,1,0)
const vec=new T.Vector3(),normal=new T.Vector3(),rotate=new T.Quaternion(),tint=new T.Color()
const getTube=n=>{
  if(!poleShapes.has(n))poleShapes.set(n,new T.CylinderGeometry(1,1,1,Math.abs(n),1,n<0))
  return poleShapes.get(n)
}

class Batch{
  p=[];n=[];c=[];uv=[];i=[];boxes=[]
  shape(g,x,y,z,w,h,d,color,quat,tile){
    const {position:p,normal:n,uv}=g.attributes,offset=this.p.length/3,ix=g.index.array
    if(g===boxShape)this.boxes.push(offset,w,h,d)
    tint.set(color)
    for(let i=0;i<p.count;i++){
      vec.set(p.getX(i)*w,p.getY(i)*h,p.getZ(i)*d).applyQuaternion(quat)
      normal.set(n.getX(i)/w,n.getY(i)/h,n.getZ(i)/d).normalize().applyQuaternion(quat)
      this.p.push(x+vec.x,y+vec.y,z+vec.z)
      this.c.push(tint.r,tint.g,tint.b)
      this.n.push(normal.x,normal.y,normal.z)
      if(g.type==='PlaneGeometry'&&!tile){
        this.uv.push(uv.getX(i),uv.getY(i))
      }else if(tile){
        this.uv.push((tile%4+.006+uv.getX(i)*.988)/4,1-(Math.floor(tile/4)+.994-uv.getY(i)*.988)/8)
      }else if(g===boxShape){
        const sw=Math.abs(n.getX(i))>.5?d:w,sh=Math.abs(n.getY(i))>.5?d:h
        this.uv.push(uv.getX(i)*sw+x*.36,uv.getY(i)*sh+z*.41)
      }else this.uv.push(uv.getX(i)*w*TAU,uv.getY(i)*h)
    }
    for(let i=0;i<ix.length;i++)this.i.push(ix[i]+offset)
  }
  box(x,y,z,w,h,d,c,a=0){
    this.shape(boxShape,x,y,z,w,h,d,c,rotate.setFromAxisAngle(up,a))
  }
  line(x,y,z,X,Y,Z,r,c,n=8){
    vec.set(X-x,Y-y,Z-z)
    const len=vec.length()
    if(len<.0001)return
    rotate.setFromUnitVectors(up,vec.normalize())
    this.shape(getTube(n),(X+x)/2,(Y+y)/2,(Z+z)/2,r,len,r,c,rotate)
  }
  hose(points,r,c,segments=16){
    let prev=points[0]
    const path=new T.CatmullRomCurve3(points.map(q=>new T.Vector3(...q)))
    for(let i=1;i<=segments;i++){
      const q=path.getPoint(i/segments).toArray()
      this.line(...prev,...q,r,c,-6)
      prev=q
    }
  }
  post(x,y,z,r,h,c,n=16){this.line(x,y-h/2,z,x,y+h/2,z,r,c,n)}
  finish(group,mat,cast=true,receive=true){
    const g=new T.BufferGeometry()
    for(const [name,data,size] of [['position',this.p,3],['normal',this.n,3],['color',this.c,3],['uv',this.uv,2]]){
      g.setAttribute(name,new T.Float32BufferAttribute(data,size));data.length=0
    }
    g.setIndex(this.i);this.i.length=0
    if(mat.userData.bevel)edgeDistances(g,this.boxes)
    this.boxes.length=0
    const mesh=new T.Mesh(g,mat)
    mesh.castShadow=cast;mesh.receiveShadow=receive
    group.add(mesh)
    return mesh
  }
}
function canvas(w,h){
  const c=document.createElement('canvas')
  c.width=w;c.height=h
  return c.getContext('2d')
}
function atlas(batch){
  const c=canvas(2048,2048),tiles=new Map(),plane=new T.PlaneGeometry()
  const texture=new T.CanvasTexture(c.canvas)
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4
  function sign(x,y,z,a,w,h,text,base='#12232d',accent='#ffc451'){
    const key=text+base
    if(!tiles.has(key)){
      const id=tiles.size+1
      if(id>=32)throw Error('Reactor atlas overflow')
      tiles.set(key,id)
      c.save();c.translate((id%4)*512,Math.floor(id/4)*256)
      c.beginPath();c.rect(0,0,512,256);c.clip()
      c.fillStyle=base;c.fillRect(0,0,512,256)
      c.fillStyle=accent;c.fillRect(0,0,512,13);c.fillRect(19,38,51,9)
      c.font='bold 22px Mono, monospace';c.fillText('БЛОК 07    /    R–'+(100+id),85,52)
      c.fillStyle='#fffae7';c.font='bold 120px Cond, sans-serif'
      c.textAlign='center';c.fillText(text,256,181,450)
      c.fillStyle=accent
      for(let j=0;j<20;j++)c.fillRect(18+24*j,218,14,13)
      // Small, separately authored stickers have the same atlas and wear
      // shader as the large navigation signs. All type is local.
      if(text==='ВНИМАНИЕ'){
        c.fillStyle='#ffcb34';c.fillRect(0,0,512,256)
        c.fillStyle='#1d211e';c.fillRect(9,8,494,240)
        c.fillStyle='#ffcd4c';c.beginPath();c.moveTo(117,31);c.lineTo(15,220);c.lineTo(221,220);c.fill()
        c.fillStyle='#1c2429';c.beginPath()
        for(const [x,y] of [[137,66],[88,145],[114,140],[101,205],[152,114],[119,122]])c.lineTo(x,y)
        c.fill();c.fillStyle='#ffdc5a';c.font='bold 45px Cond, sans-serif'
        c.fillText('ОПАСНО',354,88,228);c.fillText('6 кВ',355,164,215)
        c.fillRect(238,187,223,13)
      }
      if(text==='СЕРИЯ'){
        c.fillStyle='#f1eddd';c.fillRect(0,0,512,256)
        c.fillStyle='#262928';c.textAlign='left';c.font='bold 46px Mono, monospace'
        c.fillText('БВ 0703 • 24',26,55,449)
        for(let i=29;i<453;){
          const w=2+(i*3%7)
          c.fillRect(i,72,w,95);i+=w+2+i%4
        }
        c.font='bold 27px Mono, monospace';c.fillText('004 298   /   831001-7   ↑ ↑',27,211,452)
      }
      if(text==='ПАНЕЛЬ'){
        c.fillStyle='#0b1c21';c.fillRect(0,0,512,256)
        c.strokeStyle='#357a81';c.lineWidth=2
        for(let i=0;i<22;i++)c.strokeRect(i*24,0,24,256)
        for(let i=0;i<11;i++)c.strokeRect(0,i*24,512,24)
        c.font='bold 41px Mono, monospace';c.fillStyle='#92f3d9'
        c.fillText('0.78 MPa',174,57);c.fillText('143°',425,57)
        c.beginPath();c.strokeStyle='#88dbb5';c.lineWidth=5
        for(let i=0;i<482;i+=3)c.lineTo(15+i,133+37*sin(i*.071)+9*sin(i*.037)+3*cos(i))
        c.stroke()
        for(let j=0;j<7;j++){
          c.fillStyle=j===1?'#e96123':'#438989';c.fillRect(16+j*69,198,58,27)
        }
      }
      if(text==='ПОЛОСЫ'){
        c.fillStyle='#fac647';c.fillRect(0,0,512,256)
        c.fillStyle='#131b1c'
        for(let i=-1;i<5;i++){
          const x=i*112
          c.beginPath();c.moveTo(x,0);c.lineTo(x+54,0);c.lineTo(x+132,256);c.lineTo(x+78,256);c.fill()
        }
      }
      c.restore()
    }
    batch.shape(plane,x,y,z,w,h,1,white,rotate.setFromAxisAngle(up,a),tiles.get(key))
  }
  return {texture,sign}
}

// Independent microdetail and broad streaks avoid the tiled look up close.
// The same 3D grid illuminates walls, pavement and character equipment.
function surface(kind,t,field,shared){
  const floor=kind==='floor',metal=kind==='metal',decal=kind==='label'
  const mat=new T.MeshStandardMaterial({vertexColors:true,metalness:metal?.39:.043,
    roughness:metal?.43:floor?.39:.86,map:decal?t.labels:null,
    normalMap:decal?null:t['flaked-n'],normalScale:new T.Vector2(metal?.37:.69,metal?.37:.69)})
  const bevel=mat.userData.bevel=metal||kind==='concrete'
  mat.customProgramCacheKey=()=> 'hall-'+kind
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{dirt:{value:t.grime},scaleMap:{value:t.patina},
      finishMap:{value:t[metal?'br-rusty_metal_sheet':'br-concrete']},
      lampGrid:{value:field},paint:{value:t.paint},reflected:shared.image,
      floorVP:shared.projection,power:shared.fade})
    if(bevel){
      s.vertexShader='attribute vec4 edgeMM; varying vec4 edgeMeters;\n'+s.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\nedgeMeters=edgeMM*65.535;')
      s.fragmentShader='varying vec4 edgeMeters;\n'+reliefGLSL+s.fragmentShader.replace(
        '#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        float reach=1.-smoothstep(6.,24.,length(vViewPosition));
        float corner=min(min(edgeMeters.x,edgeMeters.y),min(edgeMeters.z,edgeMeters.w));
        float radius=min(${metal?'.015':'.024'},.2*min(edgeMeters.x+edgeMeters.y,edgeMeters.z+edgeMeters.w));
        float rim=clamp(1.-corner/max(.001,radius),0.,1.);
        float lip=.67*rim*rim*radius;
        float buff=rim*reach*(1.-smoothstep(1.,4.,fwidth(corner)/max(.001,radius)));
        normal=normalize(mix(normal,coatNormal(-vViewPosition,normal,.002*fine+.001*wear-lip),reach));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.46,.444,.381),buff*(.16+.38*wear));
        roughnessFactor=max(.18,roughnessFactor-.15*buff);`)
    }
    s.vertexShader='varying vec3 hallP,hallN; varying vec2 meters;\n'+s.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nhallP=position;hallN=normal;meters=uv;')
    s.fragmentShader=`
      varying vec3 hallP,hallN;
      varying vec2 meters;
      uniform sampler2D dirt,scaleMap,finishMap,paint,reflected;
      uniform highp sampler3D lampGrid;
      uniform mat4 floorVP;
      uniform float power;
    `+s.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec3 P=hallP,N=normalize(hallN);
      vec2 st=${floor?'P.xz':'meters'};
      float fine=texture2D(dirt,st*.83).g;
      float wear=texture2D(scaleMap,(P.xz+P.yy*vec2(.073,.94)+P.xx*vec2(.0,.32))*.29).g;
      float broad=texture2D(dirt,st*.145+vec2(.2,.15)).g;
      float grain=texture2D(finishMap,st*.27).g;
      ${floor?`
        vec4 ink=texture2D(paint,vec2(P.x,-P.z)/64.+.5);
        diffuseColor.rgb=mix(diffuseColor.rgb,ink.rgb,ink.a*smoothstep(.22,.48,wear+.24*fine));
        vec2 seam=abs(fract((st+vec2(1.2,.7))/3.2)-.5);
        float joint=min(seam.x,seam.y);
        diffuseColor.rgb*=mix(.47,1.,smoothstep(.0,.003,joint+fwidth(joint)*.24));
      ` : ''}
      float patina=clamp(.24+.67*fine+.85*grain+.54*wear+.31*broad-.354,.31,1.4);
      float weather=texture2D(scaleMap,(P.xz+P.yy*vec2(.014,.24)+vec2(P.z,.0))*vec2(1.09,.21)).g;
      float oxide=(1.-smoothstep(.18,.433,wear*.42+fine*.24+weather*.34));
      float oil=1.-smoothstep(.19,.57,broad*.61+wear*.39);
      float rising=(1.-smoothstep(.015,.23+1.01*oil,P.y))*(1.-abs(N.y));
      float grit=smoothstep(.53,.71,fine*.63+wear*.37);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.27,.227,.177),rising*.85);
      diffuseColor.rgb*=mix(.71,1.18,weather);
      diffuseColor.rgb*=mix(1.,.51,oil*oxide);
      diffuseColor.rgb+=vec3(.057,.045,.032)*grit;

      ${metal?`
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.177,.065,.028),oxide*.43);
        diffuseColor.rgb*=mix(.52,1.19,smoothstep(.25,.68,grain));
        float skid=1.-smoothstep(.003,.084,min(abs(fract(st.x+.01)-.5),abs(fract(st.y)-.5)));
        diffuseColor.rgb+=skid*oxide*.077;
      `:''}
      diffuseColor.rgb*=patina*mix(.63,1.,smoothstep(.0,.58,P.y)+abs(N.y)*(1.-smoothstep(.0,.58,P.y)));
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor+(fine-.44)*.3+oxide*.31+(grain-.49)*.31,.2,.96);
    `).replace('#include <opaque_fragment>',`
      vec3 coord=(P+vec3(40.,4.,32.)+.22*N)*vec3(1./80.,1./16.,1./64.);
      vec4 f=texture(lampGrid,coord);
      float low=1.-smoothstep(10.,11.5,P.y),occlusion=mix(1.,f.a,low);
      vec3 V=normalize(cameraPosition-P);
      vec3 R=reflect(-V,N);
      float edge=pow(1.-clamp(dot(N,V),0.,1.),3.);
      vec3 r=texture(lampGrid,coord+R*vec3(.018,.087,.018)).rgb;
      outgoingLight=(outgoingLight+diffuseColor.rgb*(vec3(.032,.045,.061)+2.32*f.rgb*f.rgb*low))*occlusion;
      float sky=smoothstep(.17,.95,R.y);
      outgoingLight+=(.044+.29*edge)*(r*r*low+sky*vec3(.18,.26,.33))*${metal?'1.':'.28'};
      ${floor?`
        if(power>.01){
          vec4 projected=floorVP*vec4(P,1.);
          vec2 pos=projected.xy/projected.w*.5+.5;
          float wet=smoothstep(.46,.625,broad+fine*.097+grain*.052);
          pos+=vec2(fine-.51,grain-.45)*.014;
          vec3 echo=textureLod(reflected,pos,mix(3.9,1.43,wet)).rgb;
          float fade=smoothstep(0.,.04,min(min(pos.x,pos.y),min(1.-pos.x,1.-pos.y)));
          outgoingLight=mix(outgoingLight,echo*(.78+.21*wear),fade*power*(.043+.15*wet+edge*(.12+wet*.38)));
        }
      `:''}
      #include <opaque_fragment>`)
  }
  return mat
}

function floorPaint(map){
  const c=canvas(2048,2048)
  c.translate(1024,1024);c.scale(32,32)
  c.strokeStyle='#e7ae4b';c.lineWidth=.105
  for(const b of map.blocks){
    if(b.kind==='shell'||b.kind==='sill')continue
    c.strokeRect(b.x-b.w*.5-.34,b.z-b.d*.5-.34,b.w+.68,b.d+.68)
  }
  for(const r of [3.69,3.87,4.14]){
    c.beginPath();c.arc(0,0,r,0,TAU);c.stroke()
  }
  c.fillStyle='#ffc452'
  for(let i=0;i<58;i++){
    c.rotate(TAU/58);c.fillRect(-.11,4.32,.22,.52)
  }
  c.setLineDash([1.54,.56]);c.strokeStyle='#dedfd5'
  for(const [x,z,X,Z] of [[-11.2,14.4,-11.2,6.1],[12.68,16,12.68,5.5],[1,11,1,18],[1.38,-17,1.38,-4.42],[-14,-12.56,-24,-12.56],[20.16,-21.5,20.16,-15.66],[-18.52,-2,-18.52,10.6],[-15,25.72,24,25.72]]){
    c.beginPath();c.moveTo(x,z);c.lineTo(X,Z);c.stroke()
  }
  c.font='bold 1.63px Cond, sans-serif';c.textAlign='center';c.fillStyle='#d2d6c6'
  for(const [x,z,txt] of [[-.4,9.72,'07'],[18,1.3,'В  →'],[-18.12,-6.8,'А'],[-2,-13,'07']])c.fillText(txt,x,z)
  // Forklift marks follow common turn radii. Dark oil residue around
  // switch cabinets and dust at the foot of the concrete barriers.
  c.setLineDash([])
  let seed=3814
  const rand=()=>((seed=seed*16807%2147483647)/2147483647)
  for(const [x,z,r,a] of [[-5,-.4,6.9,1.67],[12,14,7.3,1.6],[2,-10,5.4,1.01],[-19.8,20.5,4.6,-1.7],[19.1,-13,4.81,3.8]]){
    for(const d of [0,1.23]){
      for(let j=0;j<13;j++){
        c.strokeStyle='rgba(28,27,25,.073)';c.lineWidth=.024+.046*rand()
        c.beginPath();c.arc(x,z,r+d+.21*rand(),a+.36*rand(),a+1.84-.35*rand());c.stroke()
      }
    }
  }
  for(const {x,z,w,d,kind} of map.blocks){
    if(kind==='shell')continue
    for(let i=0;i<9;i++){
      const a=i*.042
      c.lineWidth=.097
      c.strokeStyle='rgba(17,17,14,'+(.34/(1+i*.7))+')'
      c.strokeRect(x-w*.5-a,z-d*.5-a,w+2*a,d+2*a)
    }
    const tx=x+(rand()-.5)*w,tz=z+(rand()<.5?1:-1)*d*.5
    for(let i=0;i<66;i++){
      c.fillStyle='rgba(23,18,14,'+(.12+.25*rand())+')'
      const a=rand()*TAU,r=rand()**2*.8
      c.beginPath();c.arc(tx+cos(a)*r,tz+sin(a)*r,.014+rand()**3*.068,0,TAU);c.fill()
    }
  }
  const texture=new T.CanvasTexture(c.canvas)
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=8
  return texture
}

export async function createReactor(scene,map,quality=true){
  const loader=new T.TextureLoader(),t={}
  await Promise.all(['br-rusty_metal_sheet','br-concrete','flaked-n','patina','grime'].map(async name=>{
    const tex=t[name]=await loader.loadAsync(new URL('./assets/'+name+'.webp',import.meta.url).href)
    tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=4
  }))
  const group=new T.Group(),oldFog=scene.fog,oldBg=scene.background
  scene.add(group)
  scene.background=new T.Color(0xc9dcec);scene.fog=new T.FogExp2(0x8298ae,.0158)
  const sun=new T.DirectionalLight(0xffdbac,3.54)
  sun.position.set(33,63,22)
  Object.assign(sun.shadow.camera,{left:-43,right:43,top:43,bottom:-43,near:3,far:155})
  sun.shadow.camera.updateProjectionMatrix();sun.shadow.mapSize.set(3072,3072)
  sun.shadow.normalBias=.023;sun.shadow.bias=-.00013;sun.shadow.radius=1.18
  group.add(new T.HemisphereLight(0xc1dbff,0xa69883,1.21),sun,sun.target)
  const metal=new Batch(),stone=new Batch(),lights=new Batch(),labels=new Batch(),floor=new Batch()
  const {texture,sign}=atlas(labels)
  t.labels=texture;t.paint=floorPaint(map)
  const warm=[],all=[]
  function lamp(x,y,z,c,p=1.2,r=4){
    const isWarm=c===heat
    const l=[x,y,z,p,r,isWarm?[1.32,.52,.148]:c===arc?[.12,.84,1.7]:[.6,.81,1.04]]
    if(isWarm)warm.push(l)
    all.push(l)
  }
  const lampBox=(x,y,z,w,d,c)=>{metal.box(x,y+.13,z,w+.14,.21,d+.14,ink);lights.box(x,y,z,w,.071,d,c)}
  // Negative widths select the inward faces of the perimeter shell.
  function face(b,j){
    const a=PI*.5*j,s=sin(a),c=cos(a),width=j%2?b.d:b.w
    const x=b.x+s*(j%2?b.w:b.d)/2,z=b.z+c*(j%2?b.w:b.d)/2
    return {
      width,at:(u,y,v)=>[x+c*u+s*v,y,z-s*u+c*v],
      box(u,y,v,w,h,d,color,bat=metal){bat.box(...this.at(u,y,v),w,h,d,color,a)},
      label(u,y,v,w,h,txt,c,k){sign(...this.at(u,y,v),a,w,h,txt,c,k)}
    }
  }
  function dial(s,u,y,v,r){
    metal.line(...s.at(u,y,v),...s.at(u,y,v+.063),r,ink,18)
    metal.line(...s.at(u,y,v+.063),...s.at(u,y,v+.075),r*.81,white,18)
    metal.line(...s.at(u,y,v+.08),...s.at(u+.4*r,y+.5*r,v+.08),.009,vermillion,5)
  }
  function wheel(s,u,y,v,r){
    const at=a=>s.at(u+r*cos(a),y+r*sin(a),v)
    for(let k=0;k<16;k++){
      metal.line(...at(k*TAU/16),...at((k+1)*TAU/16),.017,vermillion,-6)
      if(k%4===0)metal.line(...at(k*TAU/16),...s.at(u,y,v),.013,vermillion,5)
    }
    metal.line(...s.at(u,y,v-.11),...s.at(u,y,v+.03),.037,silver,8)
  }
  function plant(b,k){
    const {x,z,w,d,color,h}=b
    stone.box(x,h*.5,z,w,h,d,color)
    metal.box(x,h+.033,z,w+.2,.097,d+.2,graphite)
    metal.box(x,h-.16,z,w+.08,.094,d+.08,silver)
    metal.box(x,.193,z,w+.093,.37,d+.093,graphite)
    const red=color===0xb65334
    for(let i=0;i<4;i++){
      const side=face(b,i),half=side.width*.5
      const gate=side.width>4.1&&(k+i)%2===0
      const lumen=red||i===0?heat:day
      for(const s of [-1,1]){
        side.box(s*(half-.13),h/2,.037,.23,h,.119,ink)
        side.box(s*(half-.13),h/2,.101,.092,h,.034,silver)
        for(let l=0;l<4;l++)side.box(s*(half-.13),.44+l*.36,.128,.21,.166,.021,brass)
      }
      side.box(0,1.24,.006,side.width-.38,.086,.02,white)
      if(gate){
        side.box(0,1.59,.04,3.33,3.18,.096,ink)
        side.box(0,1.53,.1,3.06,3.06,.051,graphite)
        for(let j=0;j<19;j++)side.box(0,.15+j*.154,.136,3,.019,.027,0x697577)
        for(const s of [-1,1]){
          side.box(s*1.65,1.52,.087,.11,3.04,.17,brass)
          side.box(s*1.42,.84,.15,.23,.053,.061,silver)
        }
        side.box(0,3.12,.12,3.4,.31,.3,ink)
        side.box(0,3.28,.19,1.35,.095,.16,lumen,lights)
        lamp(...side.at(0,3.12,.38),lumen,3.65,5.67)
      }else{
        const count=Math.floor((side.width-.82)/1.13)
        for(let j=0;j<count;j++){
          const u=(j-(count-1)/2)*1.13
          side.box(u,2.4,.028,1.06,1.16,.128,ink)
          side.box(u,2.4,.1,.97,1.04,.022,0x1d343b)
          for(let k=0;k<8;k++)side.box(u,1.963+k*.125,.122,.907,.037,.079,silver)
        }
        side.box(0,3.23,.02,side.width-.53,.081,.082,silver)
        const u=(i%2?1:-1)*(half-.56)
        side.box(u,1.16,.08,.42,.67,.23,graphite)
        side.box(u,1.16,.208,.37,.605,.037,0x8d998f)
        side.box(u,1.26,.24,.22,.11,.027,ink)
        side.box(u-.047,1.26,.255,.075,.052,.025,arc,lights)
      }
      // Downpipes end in elbows and red isolation wheels at arm level.
      if(gate&&half>2.65){
        const u=(half+1.67)*.5
        for(const j of [0,1]){
          const v=u+.21*j
          metal.post(...side.at(v,h*.5,.128),.076,h-.31,j?graphite:silver,9)
          for(const y of [.44,1.14,1.56,2.38,h-.48]){
            metal.post(...side.at(v,y,.128),.098,.089,j?steelTone:vermillion,9)
          }
        }
        wheel(side,u,1.36,.259,.166)
        side.label(-u,1.87,.046,.64,.36,'ВНИМАНИЕ')
        side.label(-u,1.45,.046,.43,.21,'СЕРИЯ')
        side.box(-u,1.04,.094,.36,.41,.19,ink)
        side.box(-u,1.09,.194,.317,.197,.018,steelTone)
        side.box(-u,.95,.206,.084,.063,.029,heat,lights)
      }else if(!gate){
        const v=half-.56,u=(i%2?1:-1)*v
        for(const f of [-1,1]){
          metal.hose([side.at(u+f*.08,.85,.126),side.at(u+f*.133,.49,.108),
            side.at(u+f*.128,.36,.068),side.at(u+f*.1,.227,.052)],.023,ink,5)
        }
        side.label(u,1.06,.247,.245,.116,'ВНИМАНИЕ')
        if(half>2){
          side.label(-u,1.51,.017,.66,.28,'ВНИМАНИЕ')
          side.label(-u,.94,.017,.47,.23,'СЕРИЯ')
          const L=Math.sign(u)
          metal.hose([side.at(u,1.45,.085),side.at(u-.11*L,1.76,.062),
            side.at(.32*L,1.76,.044),side.at(-1.22*L,1.75,.066),
            side.at(-u,1.77,.074),side.at(-u,3.55,.085)],.033,ink,16)
          side.box(-u,3.55,.076,.25,.32,.153,graphite)
          side.box(-u,3.58,.163,.214,.23,.033,silver)
        }
      }
      if(gate||i===k%4){
        side.label(0,3.962,.085,Math.min(side.width-.84,3.63),1.04,b.label,
          red?'#802e16':'#173e52',red?'#ffd88a':'#79e5ee')
      }
      if(h>=5.4){
        side.box(0,h-.68,.025,side.width-.6,.658,.084,night)
        for(let j=1;j<side.width-1;j++){
          side.box(j-half+.21,h-.68,.078,.85,.53,.025,(k+j+i)%5?0x527989:0xe4c89d,lights)
        }
      }
    }
    // A compact rooftop air-handler, fan, return pipe and maintenance rail.
    metal.box(x,h+.49,z,w*.5,.92,d*.54,graphite)
    metal.box(x,h+.91,z,w*.5+.11,.11,d*.54+.11,silver)
    metal.post(x,h+1.01,z,.84,.114,night,24)
    metal.post(x,h+1.076,z,.2,.08,silver)
    for(let j=0;j<5;j++)metal.box(x,h+1.069,z,1.56,.022,.035,steelTone,j*PI/5)
    for(const s of [-1,1]){
      const zz=z+s*(d/2-.155)
      for(let j=0;j<=4;j++)metal.box(x+(j-2)*(w-.27)/4,h+.53,zz,.049,1.055,.046,brass)
      for(const y of [.51,1.02])metal.box(x,h+y,zz,w-.25,.048,.048,brass)
    }
  }
  function freight(b){
    const {x,z,w,d,h,color}=b,cab=b.kind==='cabinet',sill=b.kind==='sill'
    if(sill){
      stone.box(x,h/2,z,w,h,d,color)
      metal.box(x,h-.15,z,w+.018,.16,d+.018,brass)
      metal.box(x,.12,z,w+.084,.24,d+.084,graphite)
      for(let j=w>d?0:1;j<4;j+=2){
        const s=face(b,j),span=s.width
        for(const side of [-1,1]){
          s.label(side*(span/2-.49),h-.15,.019,.88,.152,'ПОЛОСЫ')
          s.box(side*(span/2-.34),.48,.018,.27,.12,.038,ink)
          for(const f of [-1,1])s.box(side*(span/2-.34)+f*.089,.48,.046,.033,.033,.033,silver)
        }
        s.label(0,.691,.014,.68,.26,'СЕРИЯ')
      }
      return
    }
    metal.box(x,h/2,z,w-.043,h-.012,d-.043,color)
    metal.box(x,.083,z,w,.166,d,ink)
    metal.box(x,h-.061,z,w,.12,d,graphite)
    for(let j=0;j<4;j++){
      const s=face(b,j),n=Math.max(1,Math.floor(s.width/.87)),width=s.width/n
      for(let m=0;m<n;m++){
        const u=-s.width/2+width*(m+.5)
        s.box(u-width*.5,h/2,0,.069,h,.064,ink)
        if(cab){
          s.box(u,h-.53,.007,width*.8,.56,.056,ink)
          for(let k=0;k<5;k++)s.box(u,h-.34-k*.092,.045,width*.72,.025,.048,silver)
          s.box(u,h-.97,.026,width*.66,.14,.037,night)
          s.box(u-.12,h-.97,.049,.074,.056,.025,m%2?heat:arc,lights)
          s.box(u+width*.29,.97,.034,.054,.34,.058,ink)
          s.box(u,.36,.025,width*.74,.16,.031,graphite)
          s.label(u,h-1.28,.012,.39,.2,(m+j)%3?'ВНИМАНИЕ':'ПАНЕЛЬ')
          s.label(u,.56,.012,.27,.119,'СЕРИЯ')
          s.box(u+.132,h-.97,.049,.043,.041,.013,0xb04329)
          s.box(u+.232,h-.97,.049,.033,.041,.013,0xacb182)
          s.box(u,.91,.01,.49,.041,.021,steelTone)
          for(const side of [-1,1])s.box(u-width*.41,1.16+side*.61,.027,.063,.149,.061,silver)
          for(let j=0;j<3;j++)s.box(u,.31+j*.048,.045,width*.67,.019,.026,ink)
        }else{
          for(const f of [-.26,0,.26])s.box(u+width*f,h/2,.008,.084,h-.21,.077,color)
          for(const y of [.2,h-.2])s.box(u,y,.06,width,.07,.07,0x8da0a4)
          if(m===0){
            s.box(u,h*.58,.051,.48,.25,.031,white)
            s.label(u,h*.58,.072,.46,.23,'СЕРИЯ')
          }
          if(m===n-1&&n>1)s.label(u,.37,.075,.46,.145,'ПОЛОСЫ')
          for(const y of [.2,h-.2]){
            s.box(u,y,.098,.103,.15,.032,ink)
            s.box(u,y,.119,.074,.071,.032,silver)
          }
        }
      }
    }
    for(let j=0;j<Math.floor(w/.29);j++)metal.box(x-w/2+.18+.29*j,h-.011,z,.085,.023,d-.21,0x647175)
  }
  const steelTone=0x6a8086
  for(const [k,b] of map.blocks.entries()){
    if(b.kind==='plant')plant(b,k)
    else if(b.kind!=='shell'&&b.kind!=='vessel')freight(b)
  }
  for(const {x,z,w,d,h,low} of map.archways){
    const a=w>d?0:PI/2,length=Math.max(w,d)
    metal.box(x,(h+low)/2,z,w,h-low,d,graphite)
    for(const s of [-1,1]){
      const dx=sin(a)*s,dz=cos(a)*s
      metal.box(x+dx*1.15,h-.084,z+dz*1.15,length,.136,.099,brass,a)
      metal.box(x+dx*.92,h+.004,z+dz*.92,length,.019,.085,brass,a)
    }
    for(let j=-length*.5;j<length*.5;j+=.26)metal.box(x+j*cos(a),h+.002,z-j*sin(a),.02,.014,1.7,silver,a)
    lampBox(x,low-.099,z,w>d?2.54:.23,w>d?.23:2.54,heat)
    lamp(x,low-.215,z,heat,4.4,5.66)
  }
  // Heat exchanger at the heart of the machine hall. The structural
  // columns meet its square plinth. The rest is layered annular hardware.
  stone.box(0,1.36,0,5.59,2.72,5.59,0x84999a)
  metal.box(0,2.7,0,5.68,.22,5.68,ink)
  metal.box(0,.23,0,5.66,.44,5.66,graphite)
  metal.post(0,5.87,0,2.69,6.25,cyan,56)
  for(const y of [2.91,3.33,4.34,6.52,7.83,8.52]){
    metal.post(0,y,0,2.825,.151,graphite,52)
    metal.post(0,y+.086,0,2.865,.041,silver,52)
  }
  metal.post(0,5.42,0,2.716,1.74,0x194350,52)
  for(let i=0;i<36;i++){
    const a=i*TAU/36,x=sin(a),z=cos(a)
    metal.box(x*2.744,5.42,z*2.744,.103,2.09,.11,silver,a)
    lights.box(x*2.724,5.27,z*2.724,.056,1.54,.054,arc,a)
    metal.post(x*2.752,7.2,z*2.752,.071,1.12,i%3?steelTone:vermillion,8)
    if(i%4===0){
      metal.post(x*2.752,3.842,z*2.752,.098,.94,brass,12)
      lamp(x*2.9,5.31,z*2.9,arc,2.5,4.5)
    }
  }
  for(let i=0;i<4;i++){
    const b={x:0,z:0,w:5.6,d:5.6},s=face(b,i)
    s.box(0,1.51,.012,4.66,1.86,.068,graphite)
    // Double seals, inspection latches, isolation wheels and instrument lines.
    for(const f of [-1,1]){
      s.box(f*1.235,1.56,.078,.057,1.61,.062,ink)
      s.box(0,1.559+f*.765,.078,2.54,.066,.061,silver)
      for(let j=0;j<10;j++){
        const u=(j-4.5)*.242
        metal.line(...s.at(u,1.562+f*.765,.112),...s.at(u,1.562+f*.765,.143),.023,ink,6)
      }
      const u=f*1.478
      s.box(u,1.178,.073,.333,.73,.11,ink)
      s.label(u,1.38,.139,.29,.164,'ВНИМАНИЕ')
      s.label(u,1.09,.139,.27,.174,'ПАНЕЛЬ')
      dial(s,u,1.83,.051,.122)
      wheel(s,f*1.898,1.326,.238,.174)
      for(let j=0;j<3;j++){
        const p=f*(1.428+j*.057)
        metal.hose([s.at(p,.824,.098),s.at(p,.629,.095),s.at(p+f*.129,.49,.107),
          s.at(p+f*.712,.487,.111+j*.019),s.at(f*(2.26+j*.054),.748,.097),s.at(f*(2.26+j*.054),2.52,.087)],.019,j===2?vermillion:night,14)
      }
      s.box(f*2.557,1.478,.052,.321,1.95,.102,graphite)
      for(let k=0;k<10;k++)s.box(f*2.557,.731+k*.158,.113,.269,.059,.044,silver)
      s.label(f*.648,.559,.148,1.213,.145,'ПОЛОСЫ')
    }
    s.label(0,1.58,.079,2.35,1.3,'R • 07','#103b51','#6dd9ef')
    s.box(0,2.521,.141,2.6,.118,.24,ink)
    s.box(0,2.45,.142,2.3,.04,.18,arc,lights)
    lamp(...s.at(0,2.35,.39),arc,2.7,5)
    for(const m of [-1,1]){
      const p=s.at(m*1.9,1.45,.077)
      metal.post(...p,.117,2.28,silver)
      for(const y of [.65,1.84,2.26])metal.post(...s.at(m*1.9,y,.077),.144,.123,vermillion)
    }
    const a=i*PI/2+PI/4,x=sin(a)*3.58,z=cos(a)*3.58
    metal.post(x,4.45,z,.24,8.92,graphite,16)
    for(let y=1;y<9;y+=1.36)metal.post(x,y,z,.265,.133,brass)
  }
  for(let i=0;i<64;i++){
    const a=TAU*i/64
    for(const y of [3.33,4.34,6.52,7.83,8.52]){
      metal.line(2.812*sin(a),y,2.812*cos(a),2.878*sin(a),y,2.878*cos(a),.039,silver,6)
    }
    metal.box(2.716*sin(a),3.857,2.716*cos(a),.086,.683,.064,i%2?ink:silver,a)
    if(i%2===0)metal.box(2.718*sin(a),8.17,2.718*cos(a),.23,.29,.059,steelTone,a)
  }
  for(const s of [-1,1])for(const j of [-1,1]){
    for(let k=0;k<3;k++){
      const dx=2.53+.17*k
      metal.hose([[dx*s,6.84,2.53*j],[dx*s,8.8,2.53*j],[dx*s,9.24,2.32*j],[1.77*s,9.42,.97*j],[1.38*s,9.29,.82*j]],.068,[silver,ink,brass][k],14)
    }
  }
  metal.post(0,9.12,0,2.17,.54,ink,52)
  for(let i=0;i<5;i++)metal.post(0,9.45+i*.085,0,2.05-i*.166,.087,silver,52)

  // Perimeter service corridors, clerestories and suspended pipe galleries.
  const sides=[['БЛОК 07',brass],['СЕТЬ',vermillion],['ЦЕХ 7',cyan],['НАСОСЫ',cyan]]
  for(let i=0;i<4;i++){
    const s=face({x:0,z:0,w:-map.width,d:-map.depth},i),span=-s.width
    const [label,paint]=sides[i]
    s.box(0,8.15,-.5,span,16.3,1,0x899798,stone)
    s.box(0,1.26,.012,span,2.52,.025,0x395967,stone)
    for(const [y,h,r] of [[.27,.52,graphite],[2.51,.19,paint],[4.67,.31,graphite],[8.65,.58,graphite],[14.83,.41,steelTone]])s.box(0,y,.048,span,h,.117,r)
    for(let j=0;j<10;j++){
      const length=span/10,u=(j-4.5)*length
      s.box(u-length/2,8,.066,.213,16,.22,graphite)
      s.box(u-length/2,8,.174,.347,16,.056,steelTone)
      for(let k=0;k<4;k++){
        const l=u+length*(k-1.5)/4
        s.box(l,11.67,.041,length/4-.095,5.25,.072,(j*17+k*13)%7===0?0x9fc6dc:day,lights)
      }
      for(const pos of [10.33,11.67,13.01])s.box(u,pos,.09,length-.23,.074,.11,graphite)
      if(j%3===0){
        s.label(u,6.56,.128,4.52,2.11,label,'#1c3440','#f8c56d')
        s.box(u,3.98,.088,3.39,.24,.209,ink)
        s.box(u,3.91,.198,3.15,.095,.102,heat,lights)
        lamp(...s.at(u,3.43,.46),heat,3.66,6.5)
      }else{
        s.box(u,3.23,.045,length-.93,.56,.154,0x334952)
        for(let l=0;l<5;l++)s.box(u,3.01+l*.11,.128,length-1.03,.026,.097,silver)
      }
    }
    for(let j=0;j<3;j++){
      const y=5.63+j*.512
      metal.line(...s.at(-span/2+1.1,y,.72),...s.at(span/2-1.1,y,.72),.184,[silver,paint,graphite][j],12)
      for(let u=-span/2+3.1;u<span/2;u+=5.84){
        metal.line(...s.at(u-.059,y,.72),...s.at(u+.059,y,.72),.238,ink,12)
        if(!j)s.box(u,6.06,.955,.122,1.82,.112,graphite)
      }
    }
  }
  // Diffusing wired glass passes the key light. Only mullions and
  // insulated bays cast onto the floor, giving movable silhouettes.
  for(let z=-28;z<=28;z+=7){
    for(const y of [14.27,16.19])metal.box(0,y,z,60,.19,.24,graphite)
    for(let j=0;j<24;j++){
      const x=-30+2.5*j
      metal.line(x,14.27+(j%2)*1.92,z,x+2.5,16.19-(j%2)*1.92,z,.092,steelTone,6)
    }
    if(z===28)continue
    for(const m of [-1,1]){
      metal.box(24*m,16.36,z+3.5,12,.33,7,0x62747d)
      metal.box(7*m,16.36,z+3.5,4,.33,7,0x647780)
      lights.box(13.5*m,16.37,z+3.5,9,.07,7,day)
      lights.box(2.5*m,16.37,z+3.5,5,.07,7,day)
    }
    for(let x=-18;x<=18;x+=1.5)metal.box(x,16.18,z+3.5,.073,.19,7,graphite)
    for(let k=1;k<4;k++)metal.box(0,16.21,z+1.75*k,36,.12,.064,graphite)
    for(let x=-24;x<=24;x+=12){
      metal.post(x,13.47,z,.027,1.66,ink,6)
      lampBox(x,12.58,z,1.6,.68,heat)
    }
  }
  // Travelling twin-girder crane with suspended, disassembled turbine rotor.
  for(const s of [-1,1]){
    metal.box(s*27,11.28,0,.72,.92,56,graphite)
    metal.box(s*27,11.8,0,1.07,.15,56,silver)
    for(const z of [-25,-18,-11,-4,3,10,17,24]){
      metal.line(s*29.84,8.64,z,s*27,10.96,z,.182,graphite)
    }
    const z=5.5+s*1.59
    metal.box(0,12.37,z,55.55,1.12,.68,brass)
    metal.box(0,11.85,z,55.55,.14,.94,0x89501a)
    metal.box(0,12.94,z,55.55,.16,1.09,0xef9720)
    for(let i=-26;i<=26;i+=2){
      metal.box(i,12.42,z,.12,1.02,.92,0xde8e16)
      metal.box(i,13.51,z+.42*s,.049,.96,.049,brass)
    }
    for(const y of [13.52,13.99])metal.box(0,y,z+.42*s,52,.042,.042,brass)
    for(const x of [-14,6])sign(x,12.39,z+.362*s,s===1?0:PI,3.68,.78,'80 т','#653919','#fff0ad')
  }
  metal.box(-8.2,12.93,5.5,6.06,.42,4.64,ink)
  metal.box(-8.2,13.61,5.5,4.66,1.14,2.65,vermillion)
  for(const s of [-1,1]){
    const x=-8.2+1.69*s
    for(const m of [-1,1])metal.line(x,12.88,5.5+m*.87,x,8,5.5+m*.23,.041,ink)
    metal.box(x,8.17,5.5,.82,.62,.65,brass)
    metal.line(x,8.11,5.5,x,6.78,5.5,.108,ink)
    metal.line(x-.13,6.78,5.5,x+.13,6.78,5.5,.48,vermillion,28)
  }
  metal.line(-12.4,6.78,5.5,-4,6.78,5.5,.34,silver,24)
  for(let j=-10;j<=10;j++){
    const x=-8.2+j*.308,r=1.19-.069*Math.abs(j)
    metal.line(x-.11,6.78,5.5,x+.11,6.78,5.5,r,j%2?steelTone:silver,26)
  }
  for(const p of map.portals){
    const x=Math.sign(p.x)*29.79,z=p.z
    for(const s of [-1,1]){
      metal.box(x,1.61,z+s*1.48,.39,3.22,.32,ink)
      metal.box(x,1.61,z+s*1.31,.27,3.14,.087,silver)
      lights.box(x,1.6,z+s*1.215,.26,3.06,.071,arc)
      metal.box(p.x,.011,z+s*1.24,2.54,.023,.082,brass)
    }
    metal.box(x,3.2,z,.49,.33,3.39,graphite)
    sign(x-Math.sign(x)*.25,3.66,z,-Math.sign(x)*PI/2,3.29,.79,'ТРАНЗИТ','#063344','#87e8ff')
    lamp(p.x,1.49,z,arc,5.6,6.8)
  }
  // Bundled rubber conduits form shallow loops at the corners, below
  // the traversal threshold. Keep the line through the two gates clean.
  for(const [x,z,a] of [[-2.8,-2.8,PI],[2.8,2.8,0],[15.4,9.4,.11],[-20.37,11.8,.82],[-15.46,-5.5,PI],[6.9,-18,0],[-7.03,16.9,.45]]){
    const at=(u,v,h)=>[x+cos(a)*u+sin(a)*v,h,z-sin(a)*u+cos(a)*v]
    for(let j=0;j<3;j++){
      const f=j*.065
      metal.hose([at(.14+f,.02,.47),at(.16+f,.19,.09),at(.32+f,.72,.036),at(.33+f,1.72,.035),
        at(1.53+f,2.37-f,.035),at(2.15+f,1.93-f,.033),at(2.35+f,.72,.035),at(2.17+f,.03,.041)],.029,j===1?0x662e14:night,22)
    }
  }
  // Slack catenaries bridge machinery and roof service rails.
  for(const [x,z,X,Z] of [[-13,-1,-17.7,8.74],[-13,-1,-8.14,-19.5],[13.55,-4.8,18.9,6.34],[18.9,6.34,22.9,20.42],[-13,20.18,-3.59,14.29],[-22.03,-22.34,-25.62,-13.21]]){
    for(const [u,v] of [[x,z],[X,Z]])metal.post(u,7.21,v,.064,5.08,graphite)
    for(let j=0;j<3;j++){
      const at=t=>[x+(X-x)*t,9.54-.25*j-(1.64+.16*j)*4*t*(1-t),z+(Z-z)*t]
      let p=at(0)
      for(let k=1;k<=13;k++){
        const q=at(k/13)
        metal.line(...p,...q,.027,night,-5);p=q
      }
    }
  }
  const clock={value:0},lamps=lightField(warm)
  const actorField=radiance({blocks:[...map.blocks.map(b=>({...b,low:0})),...map.archways]},all)
  const shared={image:{value:null},fade:{value:0},projection:{value:new T.Matrix4()}}
  floor.box(0,-.045,0,60,.09,56,0x829293)
  const paving=floor.finish(group,surface('floor',t,actorField,shared),false)
  paving.userData.ignoreHits=true
  stone.finish(group,surface('concrete',t,actorField,shared))
  metal.finish(group,surface('metal',t,actorField,shared))
  labels.finish(group,surface('label',t,actorField,shared),false).userData.ignoreHits=true
  lights.finish(group,new T.MeshBasicMaterial({vertexColors:true}),false,false).userData.ignoreHits=true
  const mirror=reflectionPass(scene,group,paving,shared)
  const resources=powerUps(group,map,t,clock)
  const vapor=steam(group,clock)
  const flags=group.children.filter(o=>o.isMesh).map(o=>[o,o.castShadow,o.receiveShadow])
  function setQuality(high){
    sun.castShadow=high;vapor.visible=high
    for(const [m,c,r] of flags){m.castShadow=c&&high;m.receiveShadow=r&&high}
    if(!high){
      shared.fade.value=0
      if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null}
    }
  }
  setQuality(quality)
  return {
    group,sun,lamps,actorField,setQuality,reflect:mirror.reflect,
    update(dt,camera,g){
      clock.value+=dt
      resources(g,camera)
      mirror.update(dt)
    },
    dispose(){
      group.removeFromParent();scene.fog=oldFog;scene.background=oldBg
      const materials=new Set(),geometries=new Set()
      group.traverse(o=>{if(o.geometry){geometries.add(o.geometry);materials.add(o.material)}})
      for(const g of geometries)g.dispose()
      for(const m of materials)m.dispose()
      for(const tex of Object.values(t))tex.dispose()
      actorField.dispose();lamps.dispose();mirror.dispose();sun.dispose()
    }
  }
}

// A single draw for all floor markers, countdown rings and transit curtains.
function powerUps(group,map,t,clock){
  const marks=new Batch(),ids=[],cases=new Batch(),slots=[]
  const cycles={value:new Float32Array(12)}
  const quad=new T.PlaneGeometry()
  const tag=(b,arr,i)=>{while(arr.length<b.p.length/3)arr.push(i)}
  for(const [i,p] of map.pickups.entries()){
    const {x,z,type}=p,heal=type==='health'
    const color=heal?new T.Color(.14,2.1,1.05):new T.Color(2.4,1.31,.132)
    marks.shape(quad,x,.022,z,1.53,1.53,1,color,rotate.setFromAxisAngle(new T.Vector3(1,0,0),-PI/2))
    tag(marks,ids,i)
    cases.box(x,0,z,.56,.365,.216,graphite)
    cases.box(x,.187,z,.58,.044,.248,ink)
    cases.box(x,-.182,z,.58,.048,.248,ink)
    cases.box(x,.256,z,.24,.048,.059,silver)
    for(const s of [-1,1]){
      cases.box(x+s*.205,0,z,.042,.39,.244,color)
      cases.box(x+s*.092,.217,z,.038,.045,.055,silver)
    }
    if(heal){
      cases.box(x,0,z,.224,.069,.242,color)
      cases.box(x,0,z,.069,.224,.242,color)
    }else{
      for(let j=-1;j<2;j++)cases.box(x+j*.084,0,z,.044,.208,.242,color)
    }
    tag(cases,slots,i)
  }
  for(const p of map.portals){
    marks.shape(quad,Math.sign(p.x)*29.67,1.54,p.z,2.44,3.073,1,arc,rotate.setFromAxisAngle(up,-Math.sign(p.x)*PI/2))
    tag(marks,ids,12)
  }
  const padMat=new T.ShaderMaterial({
    uniforms:{clock,cycles,cloud:{value:t.grime}},vertexColors:true,transparent:true,depthWrite:false,
    vertexShader:`
      attribute float id;
      uniform float cycles[12];
      varying float charge;
      varying vec3 hue;
      varying vec2 coord;
      void main(){
        hue=color;coord=uv*2.-1.;
        charge=id>11.5?-1.:cycles[int(min(11.,id))];
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float clock;
      uniform sampler2D cloud;
      varying float charge;
      varying vec3 hue;
      varying vec2 coord;
      void main(){
        if(charge<0.){
          float n=texture2D(cloud,coord*vec2(.36,.21)+clock*vec2(.034,.12)).g;
          float veil=.32*pow(.5+.5*cos(coord.y*112.+clock*15.),2.);
          float edge=pow(abs(coord.x),6.)+pow(abs(coord.y),6.);
          gl_FragColor=vec4(hue*(.22+veil+n*.28+edge),.68+.21*edge);
        }else{
          float r=length(coord);
          if(r>1.)discard;
          float a=atan(coord.x,coord.y)*.15915;
          float band=smoothstep(.72,.76,r)*(1.-smoothstep(.84,.9,r));
          float d=.18*(1.-r)+band+.42*step(.36,fract(16.*a+clock*.61))*smoothstep(.9,.95,r);
          d*=charge>0.?.08+.48*step(fract(a),1.-charge):1.;
          gl_FragColor=vec4(hue*d,min(1.,.33+1.67*d));
        }
        #include <colorspace_fragment>
      }`
  })
  const boxMat=new T.ShaderMaterial({
    vertexColors:true,uniforms:{clock,cycles,origins:{value:map.pickups.map(p=>new T.Vector2(p.x,p.z))}},
    vertexShader:`
      uniform vec2 origins[12];
      uniform float cycles[12],clock;
      attribute float id;
      varying vec3 hue;
      void main(){
        if(cycles[int(id)]>0.){gl_Position=vec4(0.,0.,2.,1.);return;}
        vec2 center=origins[int(id)];
        vec3 p=position;
        vec2 face=normalize(cameraPosition.xz-center+vec2(.001));
        mat2 yaw=mat2(face.y,-face.x,face.xy);
        p.xz=yaw*(p.xz-center)+center;
        p.y+=.59+.058*sin(2.71*clock+id);
        hue=color*(1.+.45*normal.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 hue;
      void main(){
        gl_FragColor=vec4(hue,1.);
        #include <colorspace_fragment>
      }`
  })
  for(const [b,index,mat] of [[marks,ids,padMat],[cases,slots,boxMat]]){
    const mesh=b.finish(group,mat,false,false)
    mesh.geometry.setAttribute('id',new T.Float32BufferAttribute(index,1))
    mesh.userData.ignoreHits=true;mesh.frustumCulled=false
  }
  return g=>{
    if(g?.pickups)for(let i=0;i<g.pickups.length;i++)cycles.value[i]=g.pickups[i].cooldown/BALANCE.timers.pickup
  }
}

function steam(group,clock){
  const points=[]
  for(const [x,y,z] of [[-2.02,9.25,0],[1.55,9.34,.73],[-13,7.86,-1],[18.9,6.65,6.34],[-3.59,6.47,14.29]]){
    for(let i=0;i<21;i++)points.push(x,y,z)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  const m=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{clock},
    vertexShader:`
      uniform float clock;
      varying float alpha;
      void main(){
        float i=float(gl_VertexID);
        float age=fract(clock*.186+i*.381966);
        vec3 p=position;
        p.y+=age*3.48;
        p.xz+=age*vec2(.85+.68*sin(i*1.72+age),.63*cos(i*2.83+age));
        vec4 v=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp(1150.*(.22+age*1.75)/max(.4,-v.z),1.,196.);
        alpha=.155*smoothstep(0.,.26,age)*(1.-age);
      }`,
    fragmentShader:`
      varying float alpha;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        gl_FragColor=vec4(.71,.79,.87,alpha*pow(max(0.,1.-dot(p,p)),2.));
        #include <colorspace_fragment>
      }`
  })
  const cloud=new T.Points(g,m);cloud.frustumCulled=false;group.add(cloud)
  return cloud
}

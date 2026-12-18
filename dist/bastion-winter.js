import {reliefGLSL} from './material-finish.js'
// Белый перевал — the playable yard stays flat. The sculpted banks, treeline,
// gondola and the rest of the valley lie beyond the perimeter rails.
import * as T from './lib/three.module.min.js'

const {min,max,sin,cos,abs,floor,PI,hypot,exp}=Math
const smooth=t=>(t=min(1,max(0,t)),t*t*(3-2*t))
const noise=(x,z)=>sin(.113*x+sin(.185*z))*.46+cos(.263*z+cos(x*.24))*.35+sin(x*1.9-z*.91)*.08+sin(z*2.7+x*.611)*.11
const ridge=(x,z)=>{
  const d=max(abs(x)-48,abs(z)-43)
  if(d<0)return .003
  const rise=smooth((d-3)/52)
  const incline=.51-.37*sin(z*.034+x*.012)
  // Filter out frequencies finer than the valley mesh. Sharp spikes
  // would show through the tree line when the full 220 m range is used.
  const fold=sin(x*.037+z*.023+cos(z*.039))*.47+cos(z*.061-x*.064)*.38
  return .003+smooth(d/4)*(.75+noise(x,z)*.77)+rise*(incline*24+fold*9+noise(x*.71,z*.71)*2.1)
}
const houses=[[-33,-67],[-13,-70],[25,-61],[37,-67],[62,-28],[-74,-21],[-64,11],[-41,74],[11,69]]
const rng=(seed=91)=>()=>(seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296
function surface(w,h){
  const el=document.createElement('canvas')
  el.width=w;el.height=h
  return el.getContext('2d')
}
function add(group,geometry,material){
  const mesh=new T.Mesh(geometry,material)
  mesh.userData.ignoreHits=true
  group.add(mesh)
  return mesh
}

// A single map packs ambient occlusion, grooves left by the plough and
// the imprint of boots. It stays in world space under both zoom levels.
function trailMap(map){
  const c=surface(2048,2048),rnd=rng(412)
  c.fillStyle='#ffffff'
  c.fillRect(0,0,2048,2048)
  c.translate(1024,1024);c.scale(20,20)
  c.globalCompositeOperation='multiply'
  for(const b of map.blocks){
    if(b.low>.12||b.kind==='floor'||b.kind==='step'||b.kind==='panel')continue
    if(abs(b.x)<22&&abs(b.z)<12)continue
    c.fillStyle='rgba(12,255,255,.047)'
    for(let j=0;j<15;j++){
      const k=.98*(j/15)**2+.02
      c.fillRect(b.x-b.w*.5-k,b.z-b.d*.5-k,b.w+2*k,b.d+2*k)
    }
  }
  // Tracks made by a snowcat on the access roads, with successive cleats
  // at a regular pitch measured in metres even through the bends.
  function plough(path){
    let x0,z0
    for(const [x1,z1] of path){
      if(x0!=null){
        const dx=x1-x0,dz=z1-z0,len=hypot(dx,dz)
        c.save();c.translate(x0,z0);c.rotate(Math.atan2(-dx,dz))
        for(const s of [-1,1]){
          const X=s*.91
          c.fillStyle='rgba(255,25,255,.18)';c.fillRect(X-.27,0,.54,len)
          c.fillStyle='rgba(255,0,255,.29)'
          for(const side of [-1,1])c.fillRect(X+side*.19-.02,0,.04,len)
          for(let k=.05;k<len;k+=.202){
            c.fillStyle='rgba(255,0,255,'+(.13+.21*rnd())+')'
            c.fillRect(X-.206,k,.412,.083)
            c.fillRect(X-.23,k+.093,.109,.062);c.fillRect(X+.121,k+.093,.109,.062)
          }
        }
        c.restore()
      }
      x0=x1;z0=z1
    }
  }
  plough([[-49,38],[-24,38],[-9,37],[5,37],[10,38],[35,38],[38,36],[38,25]])
  plough([[-43,40],[-43,23],[-39,1],[-39,-20],[-42,-42]])
  plough([[46,40],[46,-9],[45,-22],[42,-26],[37,-29],[6,-29],[-11,-28],[-23,-28],[-28,-31],[-30,-44]])
  for(const door of map.doors.filter(b=>b.exterior&&!b.y)){
    const x0=door.x,z0=door.z
    const x=abs(x0)>=24?Math.sign(x0):0,z=x?0:Math.sign(z0)
    const curve=(rnd()-.5)*1.6
    for(let f=0;f<2;f++){
      for(let i=0;i<24;i++){
        const travel=i*.69+.35+rnd()*.09
        const side=.36*(f?1:-1)+(i%2?.12:-.12)+rnd()*.06+curve*travel*travel*.037
        c.save();c.translate(x0+travel*x+side*z,z0+travel*z-side*x)
        c.rotate(Math.atan2(-x,z)-curve*.06*travel+(f?PI:0)+(i%2?.11:-.11))
        c.fillStyle='rgba(255,255,0,'+(.35+rnd()*.38)+')'
        c.fillRect(-.054,.054,.108,.087);c.fillRect(-.064,-.122,.128,.146)
        c.restore()
      }
    }
  }
  // A hand sled followed a bend in the loading lane, then stopped at
  // reception. Runners leave twin compressed channels and a deeper heel.
  for(const sign of [-1,1]){
    c.save()
    c.translate(sign*.36,0)
    for(const [w,opacity] of [[.267,.071],[.127,.128],[.061,.158]]){
      c.strokeStyle='rgba(255,24,255,'+opacity+')'
      c.lineWidth=w
      c.beginPath();c.moveTo(-5.3,36.4)
      c.bezierCurveTo(-.84,36.4,-.54,34.46,-.54,32.14)
      c.bezierCurveTo(-.54,26.8,1.1,27.7,.37,23.21);c.stroke()
    }
    c.restore()
  }
  for(let i=0;i<26;i++){
    const z=36.8-.56*i,x=-1.52+.079*i+.47*sin(z*.49)+(i%2?.103:-.103)
    c.save();c.translate(x,z);c.rotate(-.07-.225*cos(z*.49)+(i%2?.135:-.135))
    c.fillStyle='rgba(255,255,42,'+(.34+rnd()*.31)+')'
    c.beginPath();c.roundRect(-.06,.051,.121,.092,.032);c.fill()
    c.beginPath();c.roundRect(-.069,-.161,.138,.167,.056);c.fill()
    for(let k=0;k<4;k++)c.fillRect(-.048,-.141+.037*k,.096,.018)
    c.restore()
  }
  c.globalCompositeOperation='source-over'
  const texture=new T.CanvasTexture(c.canvas)
  texture.anisotropy=4
  return texture
}

function landscape(group,map,maps,trail,inside,high){
  // Leave the interior uncovered so the original deck shading is retained
  // through the doors. The slight offset keeps both ground decals and the
  // wheeled drone close to their simulated heights.
  const grid=new T.PlaneGeometry(254,244,184,178).rotateX(-PI/2)
  const p=grid.attributes.position
  for(let i=0;i<p.count;i++)p.setY(i,ridge(p.getX(i),p.getZ(i)))
  grid.computeVertexNormals()
  const shadows=new T.BufferAttribute(new Float32Array(p.count).fill(1),1)
  grid.setAttribute('understory',shadows)
  const mat=new T.MeshLambertMaterial()
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{powderQuality:high,frost:{value:maps[4]},strata:{value:maps[8]},prints:{value:trail}})
    s.vertexShader='attribute float understory; varying float forestShade; varying vec3 valleyP; varying vec3 valleyN;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvalleyP=position;valleyN=normal; forestShade=understory;')
    s.fragmentShader=reliefGLSL+'uniform float powderQuality;varying float forestShade; varying vec3 valleyP; varying vec3 valleyN;uniform sampler2D frost,strata,prints;\n'+inside+s.fragmentShader.replace('#include <color_fragment>',`
      if(inLodge(valleyP.xz))discard;
      vec2 xz=valleyP.xz;
      vec2 suv=vec2(.5)+xz*vec2(1.,-1.)/102.4;
      vec3 path=texture2D(prints,suv).rgb;
      if(abs(xz.x)>48.||abs(xz.y)>43.)path=vec3(1.);
      float ice=texture2D(frost,xz*.072).g;
      float grain=texture2D(frost,xz*1.197).r;
      float drift=texture2D(frost,xz*vec2(.127,.49)).r;
      float d=length(valleyP-cameraPosition);
      float compression=clamp((1.-path.g)*1.08+(1.-path.b)*.86,0.,1.);
      vec3 snow=mix(vec3(.685,.814,.944),vec3(.846,.898,.957),clamp(ice*1.76,0.,1.));
      float scratch=texture2D(strata,xz*mat2(.31,.075,-.075,.59)).r;
      float pack=smoothstep(.294,.61,drift*.61+scratch*.39);
      snow*=.83+.31*(grain-.45)+.32*(drift-.4)+.19*pack;
      // Road grit is pressed into tyre ruts and the lower layer of an
      // imprint. New snow settles unevenly along the compacted edge.
      float disturbed=smoothstep(.07,.36,compression);
      compression=clamp(compression*(.76+grain*.53)+disturbed*.16*scratch,0.,1.);
      vec3 used=mix(vec3(.19,.214,.232),vec3(.386,.425,.521),ice);
      snow=mix(snow,used,compression);
      snow*=.42+.58*path.r;
      snow=mix(snow,vec3(.073,.063,.049),disturbed*smoothstep(.42,.63,scratch*.58+.42*grain)*.68);
      if(abs(xz.x)>48.||abs(xz.y)>43.){
        vec2 uv=xz*.12+valleyP.y*vec2(.032,.11);
        vec3 rock=textureLod(strata,uv,clamp(log2(max(d,1.)*.27),0.,6.)).rgb;
        float f=smoothstep(.625,.84,valleyN.y+(ice-.5)*.28+(drift-.47)*.33);
        snow=mix(.041+rock*rock*.51,snow,f);
      }
      diffuseColor.rgb=snow*forestShade;
    `).replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      // Centred derivatives of the snow relief retain fine surface contrast
      // in grazing light without displacing the collision plane.
      if(powderQuality>.5){
        float relief=grain*.002+drift*.008+ice*.021+scratch*.004-.026*compression;
        vec3 n=coatNormal(-vViewPosition,normal,relief);
        normal=normalize(mix(normal,n,1.-smoothstep(7.,23.,d)));
      }
    `).replace('#include <opaque_fragment>',`
      if(powderQuality>.5){
        vec3 V=normalize(vViewPosition);
        vec3 L=mat3(viewMatrix)*normalize(vec3(-68.,40.,34.));
        vec3 sunny=reflectedLight.directDiffuse/max(diffuseColor.rgb,vec3(.03));
        outgoingLight+=coatSun(normal,V,L,sunny,.74-.37*compression,vec3(.029));
        float glitter=smoothstep(.603,.674,grain)*pow(max(0.,dot(normal,normalize(V+L))),7.);
        outgoingLight+=sunny*glitter*.29*(1.-smoothstep(3.,11.,d));
      }
      #include <opaque_fragment>
    `)
  }
  add(group,grid,mat).receiveShadow=true
  // Match the piecewise linear height of the rendered triangles exactly.
  // Tree roots can otherwise float over the steepest parts of the ridge.
  return (x,z,h)=>{
    const u=(x+127)*(184/254),v=(z+122)*(178/244)
    const i=floor(u),j=floor(v),a=u-i,b=v-j,k=i+185*j
    for(let dz=-5;dz<=3;dz++)for(let dx=-3;dx<=8;dx++){
      const f=k+dx+dz*185
      const shade=exp(-.58*((dx-a)**2+(dz-b)**2))*.31+
        exp(-.049*((dx-a-h*.22)**2+(dz-b+h*.1)**2)-.51*(dz-b+(dx-a)*.5)**2)*.26
      shadows.setX(f,max(.35,shadows.getX(f)*(1.-shade)))
    }
    return a+b<=1 ? (1-a-b)*p.getY(k)+a*p.getY(k+1)+b*p.getY(k+185)
                   : (a+b-1)*p.getY(k+186)+(1-b)*p.getY(k+1)+(1-a)*p.getY(k+185)
  }
}

// Infinite panorama with a warm directional sun lobe. Retain the old sky
// as a fallback if a network request fails while the map is loading.
let panorama
async function sky(group,maps){
  let alive=true
  const u={horizon:{value:maps[6]},ready:{value:0}}
  if(!panorama)panorama=new T.TextureLoader().loadAsync(new URL('./assets/alps.webp',import.meta.url).href)
    .then(t=>{t.colorSpace=T.SRGBColorSpace;t.wrapS=T.RepeatWrapping;t.needsUpdate=true;return t})
    .catch(()=>{panorama=null;return null})
  await panorama.then(t=>{if(alive&&t){u.horizon.value=t;u.ready.value=1}})
  const m=new T.ShaderMaterial({
    depthWrite:false,side:T.BackSide,uniforms:u,
    vertexShader:`
      varying vec3 dir;
      void main(){
        dir=position;
        gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
      }`,
    fragmentShader:`
      varying vec3 dir;uniform sampler2D horizon;uniform float ready;
      void main(){
        vec3 v=normalize(dir);
        float azimuth=atan(v.z,v.x)*.159154943+.5;
        float elev=asin(clamp(v.y,-1.,1.));
        float h=mix(.483+.339*elev,.255+.709*elev,ready);
        azimuth=mix(azimuth,fract(azimuth*2.+.184),ready);
        float vertical=clamp(h,.02,.988);
        vec3 clouds=textureLod(horizon,vec2(.06+azimuth*.94,vertical),.24).rgb;
        if(azimuth>.935)clouds=mix(clouds,textureLod(horizon,vec2(.06+(azimuth-1.)*.94,vertical),.24).rgb,smoothstep(.935,1.,azimuth));
        float alpha=smoothstep(-.11,.24,v.y);
        vec3 sky=mix(vec3(.768,.849,.922),clouds,.68+.32*alpha);
        sky=mix(sky,vec3(.162,.398,.724),smoothstep(.83,1.,v.y));
        float sun=max(0.,dot(v,normalize(vec3(-68.,40.,34.))));
        sky+=vec3(1.,.701,.369)*(.26*pow(sun,13.)+.64*pow(sun,104.)+1.32*pow(sun,551.)+3.*smoothstep(.99945,.99978,sun));
        gl_FragColor=vec4(sky,1.);
        #include <colorspace_fragment>
      }`
  })
  const dome=add(group,new T.SphereGeometry(1,32,20),m)
  dome.frustumCulled=false;dome.renderOrder=431
  return {horizon:u.horizon.value,dispose(){alive=false}}
}

function flurries(group,clock,high,inside){
  const rnd=rng(70), count=4900,geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(Array.from({length:count*3},rnd),3))
  const m=new T.ShaderMaterial({
    uniforms:{clock,high},transparent:true,depthWrite:false,
    vertexShader:inside+`
      uniform float clock,high;
      varying float visibility;
      void main(){
        vec3 p=position;float t=clock;
        float spin=t*(.48+.61*p.x)+p.y*92.;
        vec3 box=vec3(31.,23.,31.);
        vec3 bottom=cameraPosition-.5*box;
        vec3 w=mod(p*box+vec3(1.07*t+.34*sin(spin),-t*(.84+.78*p.z),-.52*t+.31*cos(spin))-bottom,box)+bottom;
        vec4 v=viewMatrix*vec4(w,1.);
        float d=length(v.xyz);
        visibility=(.39+p.x*.41)*smoothstep(.39,2.3,d)*(1.-smoothstep(9.,15.4,d));
        if(w.y<.02||w.y<10.9&&inLodge(w.xz))visibility=0.;
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp((5.+p.x*9.)/max(1.,d),.94,4.2);
      }`,
    fragmentShader:`
      varying float visibility;
      void main(){
        float a=1.-smoothstep(.09,.52,length((gl_PointCoord-.5)*vec2(1.,.9)));
        gl_FragColor=vec4(.92,.957,1.,visibility*a);
        #include <colorspace_fragment>
      }`
  })
  const flakes=new T.Points(geo,m)
  flakes.userData.ignoreHits=true
  flakes.frustumCulled=false;flakes.renderOrder=4
  group.add(flakes)
  return camera=>{
    const p=camera.position
    const inner=abs(p.x)<10&&abs(p.z)<8&&p.y<9
    flakes.visible=!inner
    geo.setDrawRange(0,high.value?count:1300)
  }
}

// Four organically different tree silhouettes, painted branch by branch.
// Half-width cards offset around the trunk preserve a round profile nearby.
function spruceAtlas(){
  const c=surface(2048,1024),rnd=rng(88)
  const branch=(x,y,u,v,w,col,amount)=>{
    c.strokeStyle=col;c.fillStyle=col
    c.lineWidth=max(.75,w*.31)
    c.beginPath();c.moveTo(x,y)
    c.quadraticCurveTo((x+u)*.5,(y+v)*.5+w*.3,u,v);c.stroke()
    c.beginPath()
    const k=(u>x?1:-1)
    for(let j=0;j<amount;j++){
      const f=rnd(),L=(.51+rnd())*w*(1.-.57*f)
      const X=x+(u-x)*f,Y=y+(v-y)*f+sin(f*PI)*w*.1
      c.moveTo(X-L*.13,Y-L*.14)
      c.lineTo(X+L*(.14+.53*rnd())*k,Y+L*(rnd()*1.32-.43))
      c.lineTo(X+L*.11,Y+L*.17)
    }
    c.fill()
  }
  for(let n=0;n<4;n++){
    c.save()
    c.translate(512*n+256,12)
    c.fillStyle='#574c45'
    c.beginPath();c.moveTo(-10,1012);c.lineTo(0,1);c.lineTo(10,1012);c.fill()
    const steps=24+n*2
    for(let row=steps;row>=0;row--){
      const t=row/steps,y=14+t*(843-14*n)
      const width=14+(187+7*n)*t**.81
      const color=t>.77?'#233733':t>.44?'#2d463e':'#375447'
      const cover=(n+2)*.14
      for(let j=0;j<7;j++){
        const side=j%2?1:-1,d=(j<4?.63+.37*rnd():.18+.55*rnd())
        const x=side*width*d,dy=width*(.19+.21*rnd())-12+13*rnd()
        const Y=y+dy
        const W=8+19*Math.sqrt(t)+8*rnd()
        const shade=rnd()<.35?'#162e2e':rnd()<.5?'#254137':color
        branch(0,y,x,Y,W,shade,64)
        for(let k=1;k<=9;k++){
          const f=k/10
          const X=x*f,H=y+dy*f+sin(f*PI)*4
          const h=H+W*(.27+.99*rnd())*(1-.63*f)
          branch(X,H,X+side*W*(.14+rnd()*.36),h,W*.56,rnd()>.4?shade:color,18)
        }
        const cap=cover+.26*rnd()
        for(let k=0;k<9;k++){
          if(rnd()>cap)continue
          const f=(k+rnd()*.9)*.101
          const X=x*f,H=y+dy*f-.25*W
          const U=X+x*.167,V=H+dy*.13-1
          branch(X,H+3,U,V+4,W*.64,'#74888e',17)
          branch(X,H,U,V,W*.49,j<4?'#bacad6':'#e3e9e7',21)
          if(rnd()>.34)branch(X,H-W*.19,U,V-W*.19,W*.29,'#f6f5f1',16)
        }
      }
    }
    c.restore()
  }
  const t=new T.CanvasTexture(c.canvas)
  t.colorSpace=T.SRGBColorSpace
  t.anisotropy=3
  return t
}

function conifers(group,root,map){
  const rnd=rng(491),atlas=spruceAtlas()
  const pos=[],uv=[],color=[],index=[]
  function tree(x,z,h,near,y=root(x,z,h)-.22){
    const w=h*(.17+.084*rnd()),tilt=(rnd()-.5)*h*.057,style=floor(4*rnd())
    const angle=rnd()*PI,N=near?6:4
    const hue=.75+.42*rnd(),base=near?.55:.37
    for(let i=0;i<N;i++){
      const a=angle+i*PI*2/N,u=cos(a),v=sin(a)
      const k=pos.length/3
      const facing=(-.894*u+.447*v)
      const tone=hue*(.92+.19*facing)
      for(let j=0;j<4;j++){
        const b=j===1||j===2?1:0,e=+(j>1),R=b?w:0
        pos.push(x+R*u+e*tilt,y+h*e,z+R*v)
        uv.push((style+.5+(i%2?-1:1)*.498*b)*.25,e)
        const l=tone*(e?1.03:base)*(b?1.09:.78)
        color.push(l,l*1.04,l*1.07)
      }
      index.push(k,k+1,k+2,k,k+2,k+3)
    }
  }
  for(let i=0;i<434;i++){
    const a=(i+rnd())*PI*2/434,near=i%6===0
    const gap=near?3.98+rnd()*11:16+45*rnd()
    const r=min((48+gap)/abs(cos(a)),(43+gap)/abs(sin(a)))
    const x=r*cos(a),z=r*sin(a)
    // Leave an open cut for the gondola and breaks for mountain views.
    if(abs(z-56)<5||near&&sin(a*7.4)<-.64)continue
    if(houses.some(([u,v])=>abs(u-x)<7&&abs(v-z)<6.3))continue
    tree(x,z,(near?6:5)+rnd()*(near?11.3:9.6),near)
  }
  for(const b of map.blocks)if(b.kind==='planter'&&b.sector==='yard'){
    const long=b.w>b.d,len=max(b.w,b.d),count=floor(len/.66)
    for(let i=0;i<count;i++){
      const a=len*((i+.5)/count-.5),d=(rnd()-.5)*.57
      tree(b.x+(long?a:d),b.z+(long?d:a),.52+.63*rnd(),true,b.h+.014)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setAttribute('color',new T.Float32BufferAttribute(color,3))
  geo.setIndex(index)
  const mat=new T.MeshBasicMaterial({map:atlas,vertexColors:true,side:T.DoubleSide,alphaTest:.48})
  const pines=add(group,geo,mat)
  pines.renderOrder=121
  return atlas
}

export async function createWinter(group,map,maps,clock,high){
  const footprint=map.footprints?.[0]||map.footprint||[[0,0,50,40]]
  const inside='bool inLodge(vec2 p){return '+footprint.map(([x,z,w,d])=>
    '(abs(p.x-('+x.toFixed(3)+'))<'+(w*.5).toFixed(3)+'&&abs(p.y-('+z.toFixed(3)+'))<'+(d*.5).toFixed(3)+')'
  ).join('||')+';}\n'
  const trail=trailMap(map)
  const root=landscape(group,map,maps,trail,inside,high)
  const dome=sky(group,maps)
  const atlas=conifers(group,root,map),lift=cableway(group,clock)
  const weather=flurries(group,clock,high,inside)
  const skybox=await dome
  return {horizon:skybox.horizon,update(dt,camera){weather(camera);lift.update()},dispose(){
    trail.dispose();atlas.dispose();skybox.dispose();lift.dispose()
  }}
}

// The lift follows a sagging haul rope between successive pairs of wheels.
// All towers and cabins share one static and one moving instance batch.
function cableway(group,clock){
  const dummy=new T.Object3D(),paint=new T.Color(),parts=[]
  const dark=0x242d30,snow=0xe2edf1,steel=0x6e7980
  const box=(x,y,z,w,h,d,c,tilt=0)=>parts.push([x,y,z,w,h,d,c,tilt])
  const mat=new T.MeshLambertMaterial(),unit=new T.BoxGeometry()
  function batch(n){
    const object=new T.InstancedMesh(unit,mat,n)
    object.userData.ignoreHits=true
    group.add(object)
    return object
  }
  function fill(mesh){
    let i=0
    for(const [x,y,z,w,h,d,color,a] of parts){
      dummy.position.set(x,y,z)
      dummy.scale.set(w,h,d)
      dummy.rotation.set(0,0,a)
      dummy.updateMatrix()
      mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i++,paint.setHex(color))
    }
    mesh.count=i
    parts.length=0
    mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true
    return mesh
  }
  const height=x=>{
    const t=((x+120)/48)%1
    return 18+x*.073-4.7*t*(1-t)
  }
  for(let x=-120;x<=120;x+=48){
    const y=height(x)-.3,z=56
    const foot=ridge(x,z)-4
    if(foot<y){
      box(x,(foot+y)*.5,z,.58,y-foot,.54,steel)
      box(x,foot+2.4,z,1.74,5.2,1.62,0x717476)
      box(x,y-.11,z,.56,.42,5.7,dark)
      box(x,y+.113,z,.63,.101,5.8,snow)
      for(const s of [-1,1])for(let i=-2;i<=2;i++)box(x+i*.387,y+.145,z+2.35*s,.351,.293,.41,steel)
      for(let h=foot+.15;h<y;h+=.458)box(x+.289,h,z,.16,.085,.73,dark)
    }
    if(x===120)break
    for(let k=x;k<x+48;k+=3){
      const h1=height(k),h2=height(k+3),dy=h2-h1
      for(const s of [-1,1])box(k+1.5,(h1+h2)*.5,z+2.35*s,hypot(3,dy)+.03,.054,.06,dark,Math.atan2(dy,3))
    }
  }
  // Small weatherboard houses mark the far side of the valley.
  for(const [x,z] of houses){
    const y=ridge(x,z)+.5
    box(x,y-.97,z,9,6.91,7.7,0x62402c)
    box(x,y-6,z,9.14,6,7.76,0x857a70)
    box(x,y-.17,z,9.58,.31,8.16,0x37241e)
    for(const side of [-1,1]){
      // Slatted timber and a narrower sleeping wing break the blank facade.
      for(let k=1;k<=4;k++){
        box(x+side*4.521,y+k*.49,z,.061,.054,7.67,0x452b21)
        box(x,y+k*.49,z+side*3.875,9,.054,.061,0x452b21)
      }
      for(let k=-1;k<=1;k++){
        box(x+side*4.56,y+1.18,z+k*2.4,.16,1.38,1.37,dark)
        box(x+side*4.66,y+1.18,z+k*2.4,.056,1.16,1.13,0xf4ba77)
        box(x+side*4.704,y+1.18,z+k*2.4,.055,1.19,.085,dark)
        box(x+side*4.54,y-1.72,z+k*2.4,.14,1.47,1.21,0x33363c)
        box(x+k*2.73,y-1.73,z+side*3.91,1.39,1.68,.14,0x382a24)
        box(x+k*2.73,y-1.7,z+side*4,1.21,1.25,.079,k===0?0x584130:0xe6ac63)
        box(x+k*2.73,y+1.2,z+side*4,.079,1.25,.066,dark)
      }
      box(x,y-.04,z+side*4.45,8.3,.171,1.22,0x3e281e)
      box(x,y+.82,z+side*5.02,8.3,.124,.13,dark)
      box(x,y+.93,z+side*5.02,8.35,.104,.14,snow)
      for(let k=-8;k<=8;k++)box(x+k*.49,y+.37,z+side*5.02,.118,.924,.115,0x604835)
      for(const e of [-1,1])box(x+4.43*e,y-.38,z+side*3.82,.31,5.72,.299,0x32231e)
    }
    box(x,y+2.41,z,9.27,.34,7.9,0x39271e)
    for(let k=0;k<8;k++)box(x,y+2.72+k*.247,z,8.9-k*1.06,.32,7.76,0x593528)
    box(x-3,y+4,z+2,.86,2,.73,0x9c7a64)
    box(x-3,y+5,z+2,1,.23,.84,snow)
    for(const s of [-1,1]){
      box(x+s*2.58,y+3.56,z,5.83,.17,9.33,0x362d29,-s*.394)
      box(x+s*2.58,y+3.85,z,5.83,.48,9.33,snow,-s*.394)
      for(let k=-1;k<=1;k++){
        box(x+2.7*k,y+1.2,z+s*3.85,1.34,1.49,.17,dark)
        box(x+2.7*k,y+1.2,z+s*3.95,1.11,1.26,.081,0xffbb66)
      }
    }
  }
  const structures=fill(batch(parts.length)),cabins=batch(98)
  cabins.frustumCulled=false
  const renderCabins=()=>{
    for(let i=0;i<6;i++){
      const s=i%2===0?1:-1
      const x=s*((i*38+clock.value*1.7)%188-94),z=56+2.35*s,y=height(x)
      box(x,y-.79,z,.12,1.59,.12,dark)
      box(x,y-.055,z,.56,.23,.23,0x958267)
      box(x,y-1.56,z,2.41,.211,1.94,dark)
      box(x,y-1.42,z,2.38,.127,1.91,snow)
      box(x,y-2.18,z,2.16,1.18,1.78,0x294253)
      box(x,y-3.04,z,2.26,.83,1.85,0xad3222)
      box(x,y-3.47,z,1.92,.19,1.66,dark)
      for(const face of [-1,1]){
        box(x+face*1.041,y-2.15,z,.09,1.25,1.85,dark)
        box(x,y-2.15,z+face*.89,.09,1.25,.032,dark)
        box(x,y-2.92,z+face*.93,2.22,.15,.025,snow)
      }
    }
    fill(cabins)
  }
  renderCabins()
  return {update:renderCabins,dispose(){structures.dispose();cabins.dispose()}}
}

import {edgeDistances,finishEdges,reliefGLSL} from './material-finish.js'
import {monument} from './district-view.js'
import * as T from './lib/three.module.min.js'

// Large-scale environment. Heights and collider boundaries come exclusively
// from island.js, including the diagonal of each terrain quad.
const {sin,cos,hypot,PI}=Math
function rng(seed){return ()=>((seed=seed*16807%2147483647)/2147483647)}
const materials=['br-meadow','br-cliff','br-path','br-asphalt','br-mason','br-bark','br-sky','br-canopy','br-grass','grime','woodgrain','patina','br-concrete','br-panels','br-aerial_grass_rock','br-castle_wall_slates','br-cracked_concrete_wall','br-rusty_metal_sheet']
let sheets
async function assets(){
  if(!sheets){
    const loader=new T.TextureLoader()
    sheets=Promise.all(materials.map(async name=>{
      const tex=await loader.loadAsync(new URL('./assets/'+name+'.webp',import.meta.url).href)
      tex.colorSpace=T.SRGBColorSpace
      if(name!=='br-canopy'&&name!=='br-grass')tex.wrapS=tex.wrapT=T.RepeatWrapping
      if(name==='br-sky')tex.wrapT=T.ClampToEdgeWrapping
      tex.anisotropy=name==='br-sky'?1:4
      return tex
    }))
  }
  return sheets
}
function sky(scene,tex){
  const sphere=new T.Mesh(new T.SphereGeometry(1,32,16),new T.ShaderMaterial({
    uniforms:{clouds:{value:tex}},side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 ray;
    void main(){ray=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);gl_Position=p.xyww;}`,
    fragmentShader:`varying vec3 ray;uniform sampler2D clouds;
    void main(){
      vec3 d=normalize(ray);
      vec2 uv=vec2(atan(d.z,d.x)*.15915494+.5,asin(clamp(d.y,0.,1.))*.415+.5);
      // The azimuth wraps at -X. Derivatives taken across that seam
      // must not request the final, nearly white mip of the entire sky.
      vec2 dx=dFdx(uv),dy=dFdy(uv);
      dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);
      vec3 c=textureGrad(clouds,uv,dx,dy).rgb;
      float sun=max(0.,dot(d,normalize(vec3(.797,.765,.605))));
      c=mix(vec3(.571,.681,.778),c*vec3(1.,1.09,1.14),smoothstep(-.015,.123,d.y));
      c+=vec3(1.,.817,.614)*(.45*pow(sun,71.)+2.7*pow(sun,1460.)+7.*smoothstep(.99989,.99998,sun));
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`
  }))
  sphere.frustumCulled=false;sphere.renderOrder=700
  scene.add(sphere)
}
function sea(scene,tex,clock,map,skyMap){
  // Match the bathymetry to the ground grid so the foam also follows the
  // inland lake, harbour entrance and narrow inlets.
  const side=577,heights=new Uint8Array(side*side)
  for(let j=0;j<side;j++)for(let i=0;i<side;i++)
    heights[i+side*j]=Math.min(255,Math.max(0,Math.round(127.5+15.9*map.ground(i*4-1152,j*4-1152))))
  const bed=new T.DataTexture(heights,side,side,T.RedFormat)
  bed.magFilter=bed.minFilter=T.LinearFilter;bed.needsUpdate=true
  const geom=new T.PlaneGeometry(8000,8000);geom.rotateX(-PI*.5)
  const ocean=new T.Mesh(geom,new T.ShaderMaterial({
    uniforms:{clock,ripple:{value:tex},bed:{value:bed},skyMap:{value:skyMap}},
    vertexShader:`varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 p;uniform float clock;uniform sampler2D ripple,bed,skyMap;
      void main(){
        vec3 eye=normalize(cameraPosition-p);
        vec2 offset=clock*vec2(.0052,.0037);
        vec2 n1=texture2D(ripple,p.xz*.032+offset).rg;
        vec2 n2=texture2D(ripple,p.zx*.149-offset).bg;
        float n=n1.g+n2.r;
        float depth=max(0.,(.5-texture2D(bed,(p.xz+1154.)/2308.).r)*16.);
        float shallow=1.-smoothstep(.2,4.6,depth);
        vec2 wobble=(n1-.18)*.132+(n2-.186)*.27;
        vec3 v=reflect(-eye,normalize(vec3(wobble.x,1.,wobble.y)));
        vec3 water=mix(vec3(.013,.078,.102),vec3(.081,.23,.20),shallow)*(.68+.67*n);
        float a=max(dot(v,normalize(vec3(.797,.765,.605))),0.);
        vec2 uv=vec2(atan(v.z,v.x)*.15915494+.5,asin(clamp(v.y,0.,1.))*.415+.5);
        vec3 sky=textureLod(skyMap,uv,2.45).rgb;
        float fresnel=pow(clamp(1.-abs(eye.y),0.,1.),4.);
        water=mix(water,sky,.131+.63*fresnel);
        water+=vec3(.95,.83,.63)*(pow(a,69.)*(.18+n*2.9)+pow(a,440.)*2.3);
        float froth=.31+.147*sin(clock*1.9+p.x*.112+p.z*.073)+.91*n2.g;
        water=mix(water,vec3(.73,.835,.768),(.11+1.41*n2.r)*(1.-smoothstep(.03,froth,depth)));
        float bridge=(1.-smoothstep(5.,10.,abs(p.x+79.)))*(1.-smoothstep(46.,54.,abs(p.z-234.)));
        water*=1.-.38*bridge;
        vec3 c=mix(water,vec3(.63,.715,.785),smoothstep(1050.,3510.,length(cameraPosition-p)));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  }))
  scene.add(ocean)
  return bed
}
// R asphalt and roadsides, G cultivated parcels and compacted earth,
// B contact shadows for objects outside the dynamic shadow frustum.
function landUse(map,size){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=size
  const p=canvas.getContext('2d',{alpha:false})
  p.scale(size/map.width,size/map.width);p.translate(1152,1152)
  p.fillStyle='#000';p.fillRect(-1152,-1152,2304,2304)
  for(const {x,z,w,d,seed} of map.fields){
    p.fillStyle='rgb(0,'+Math.floor(113+seed*57)+',0)'
    p.fillRect(x-w*.5,z-d*.5,w,d)
    p.fillStyle='rgba(0,0,0,.137)'
    for(let i=0;i<w;i+=3.14)p.fillRect(x-w*.5+i,z-d*.5,1.26,d)
  }
  for(const t of map.towns){
    if(t.biome==='city'||t.biome==='military'){
      const R=t.r*.79
      p.fillStyle=t.biome==='city'?'#ad1400':'#b20000'
      for(const z of [0,34,-34]){
        p.fillRect(t.x-R,t.z+z-3.4,R*2,6.8)
      }
      for(const x of [-32,32]){
        p.fillRect(t.x+x-2.79,t.z-61,5.58,122)
      }
    }
  }
  for(const a of map.aprons){
    p.fillStyle=a.style==='gravel'?'#00e500':a.style==='plaza'?'#ad0000':'#c00000'
    p.fillRect(a.x-a.w*.5,a.z-a.d*.5,a.w,a.d)
  }
  p.lineJoin=p.lineCap='round'
  for(const b of map.buildings){
    const {x,z,w,d}=b
    p.fillStyle='#00db00';p.fillRect(x-w*.5-1.6,z-d*.5-4,w+3.2,d+8)
    p.fillStyle='#00e600';p.fillRect(x-1.75,z-d*.5-9,3.5,d+18)
  }
  for(const [w,color] of [[11.3,'#451700'],[8.88,'#b80000'],[7.94,'#ce0000'],[7.05,'#b80000'],[.54,'#ff0000']]){
    p.strokeStyle=color;p.lineWidth=w
    if(w<1)p.setLineDash([4.3,6.1])
    for(const line of map.roads){
      p.beginPath()
      for(const [x,z] of line)p.lineTo(x,z)
      p.stroke()
    }
  }
  p.globalCompositeOperation='lighter'
  p.fillStyle='#00007a'
  for(const b of map.buildings){
    p.fillRect(b.x-b.w*.5-.51,b.z-b.d*.5-.51,b.w+1.02,b.d+1.02)
    p.fillRect(b.x-b.w*.5-b.h*.91,b.z-b.d*.5-b.h*.73,b.w+b.h*.48,b.d+b.h*.34)
  }
  p.fillStyle='#000071'
  for(const b of map.blocks){
    if(b.kind==='airframe'&&b.low>map.ground(b.x,b.z)+1.6)continue
    if(b.kind==='tree'){
      const r=b.scale*(b.pine?3.5:4.7)
      p.beginPath();p.ellipse(b.x-r*1.03,b.z-r*.79,r*1.48,r*.84,.64,0,2*PI);p.fill()
      p.beginPath();p.arc(b.x,b.z,r*.82,0,PI*2);p.fill()
    }else if(!('building'in b)){
      p.fillRect(b.x-b.w*.5-.5,b.z-b.d*.5-.5,b.w+.81,b.d+.81)
    }
  }
  const tex=new T.CanvasTexture(canvas)
  tex.flipY=false;tex.anisotropy=4
  return tex
}
function groundMat(tex,mask,tier,clock){
  const mat=new T.MeshLambertMaterial()
  mat.onBeforeCompile=s=>{
    for(const [i,name] of ['grassland','stone','litter','asphalt','useMap'].entries())
      s.uniforms[name]={value:i<4?tex[i]:mask}
    Object.assign(s.uniforms,{highland:{value:tex[14]},tier,clock})
    s.vertexShader='varying vec3 vP,vFace; varying float vSlope;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vP=position;vSlope=normal.y;vFace=normal;`)
    s.fragmentShader=reliefGLSL+`varying vec3 vP,vFace;varying float vSlope;uniform float tier,clock;
    uniform sampler2D grassland,stone,litter,asphalt,useMap,highland;
    `+s.fragmentShader.replace('#include <map_fragment>',`
      vec2 g=vP.xz;
      vec3 big=texture2D(grassland,g*.0176).rgb;
      vec3 blade=texture2D(grassland,g*.4243).rgb;
      vec3 dirt=texture2D(litter,g*.34).rgb;
      vec3 gravel=texture2D(stone,g*.211).rgb;
      vec3 tar=texture2D(asphalt,g*.196).rgb;
      float closeUp=1.-smoothstep(27.,98.,distance(cameraPosition,vP));
      // Crossfade two non-commensurate orientations using a continuous
      // world mask. On steep banks blend a second pair of projections,
      // weighted by surface aspect, to avoid long stretched cliff pixels.
      if(tier>.5){
        vec2 crossUV=mat2(.71,.81,-.81,.71)*g;
        float scatter=smoothstep(.102,.269,big.g);
        blade=mix(blade,texture2D(grassland,crossUV*.385).rgb,scatter*.73);
        dirt=mix(dirt,texture2D(litter,crossUV*.331).rgb,scatter*.72);
        tar=mix(tar,texture2D(asphalt,crossUV*.127).rgb,.12+.59*scatter);
        if(vSlope<.94){
          vec3 weights=vFace*vFace;weights*=weights;
          vec3 side=texture2D(stone,vP.zy*.21).rgb;
          vec3 front=texture2D(stone,vP.xy*.21).rgb;
          vec3 tri=(weights.x*side+weights.z*front+weights.y*gravel)/dot(weights,vec3(1.));
          gravel=mix(gravel,tri,1.-smoothstep(.76,.94,vSlope));
        }
      }
      vec3 chart=texture2D(useMap,(g+(big.gr-.14)*.751+(blade.rg-.17)*.22)/2304.+.5).rgb;
      float moor=.55+.35*sin(g.x*.037+sin(g.y*.028)*2.)*cos(g.y*.013+g.x*.007);
      vec3 field=blade*vec3(.684,1.36,.651)*(.568+big.r*2.9);
      field*=mix(vec3(.714,.897,.61),vec3(1.63,1.30,1.11),moor);
      field=mix(field,dirt*.65,smoothstep(.318,.498,big.r));
      vec3 mottled=texture2D(highland,g*.0157).rgb;
      vec3 distant=texture2D(highland,vec2(g.x*.0026+g.y*.0031,g.y*.0026-g.x*.0031)).rgb;
      field*=mix(vec3(.77,.84,.8),vec3(1.11,1.14,1.03),smoothstep(.027,.35,distant.r));
      field=mix(field,field*(.46+mottled*2.9)+mottled*vec3(.134,.178,.16),.612);
      field=mix(field,dirt*1.09+gravel*.25,smoothstep(82.,124.,vP.y));
      float slope0=smoothstep(.951,.996,vSlope);
      field*=vec3(1.,.876,.753)*(.85+.15*slope0);
      field=mix(field,blade*vec3(1.77,1.28,.621)*(.35+chart.g*1.39),smoothstep(.17,.448,chart.g));
      field=mix(field,dirt*1.31+gravel*.18,smoothstep(.624,.814,chart.g));
      vec3 cliff=texture2D(stone,vec2(g.x+g.y*.637,vP.y+.19*g.y)*.057).rgb;
      vec3 rock=gravel*(.3+cliff*1.86)*(.31+2.45*mottled);
      rock*=mix(vec3(.61,.683,.56),vec3(1.37,1.19,1.),smoothstep(.07,.27,big.r));
      field=mix(field,rock,1.-smoothstep(.68,.976,vSlope+(big.r-.19)*.64));
      field=mix(field,tar*vec3(2.43,2.14,1.62)+gravel*.57,1.-smoothstep(.68,3.9,vP.y+blade.r*1.3));
      field=mix(field,dirt*1.6+gravel*.27,smoothstep(.04,.228,chart.r));
      float lane=smoothstep(.404,.595,chart.r);
      float tread=abs(fract(g.x*.278+sin(g.y*.119)*.009)-.5);
      float rubber=(1.-smoothstep(.038,.093,tread))*.155*smoothstep(.14,.33,big.g);
      vec3 roadway=tar*vec3(.923,.952,.969)*(.67+big.r+blade.r*.246-rubber)+gravel*.037;
      field=mix(field,roadway,lane);
      field+=vec3(.273,.259,.211)*smoothstep(.796,.975,chart.r)*(.83+tar.r*1.41);
      vec2 wind=g+clock*vec2(.831,.392);
      float clouds=.5+.24*sin(wind.x*.011+wind.y*.004)+.17*cos(wind.y*.013-wind.x*.003)+.09*sin(wind.x*.032+wind.y*.021);
      float shade=smoothstep(.633,.857,clouds);
      field*=mix(vec3(1.),vec3(.594,.653,.721),shade);
      float wetShore=1.-smoothstep(.04,1.08,vP.y+.57*(tar.r-.19));
      diffuseColor.rgb=field*clamp(1.-chart.b*.931,.28,1.)*(1.-.274*wetShore);
    `).replace('#include <normal_fragment_maps>',`
      if(tier>.5){
        float relief=mix(dot(field,vec3(.31,.53,.16))*.021,tar.g*.011,lane);
        vec3 detail=coatNormal(-vViewPosition,normal,relief);
        normal=normalize(mix(normal,detail,closeUp));
      }
    `).replace('#include <opaque_fragment>',`
      if(tier>.5){
        float roughness=.87-.25*lane-.59*wetShore;
        vec3 energy=reflectedLight.directDiffuse/max(diffuseColor.rgb,vec3(.024));
        vec3 V=normalize(vViewPosition);
        outgoingLight+=coatSun(normal,V,mat3(viewMatrix)*normalize(vec3(.797,.765,.605)),energy,roughness,vec3(.029));
        float skimming=pow(1.-clamp(dot(V,normal),0.,1.),4.);
        outgoingLight+=vec3(.13,.21,.27)*skimming*wetShore;
      }
      #include <opaque_fragment>
    `)
  }
  return mat
}
// Full 4 m precision nearby. Far tiles retain the same perimeter via
// short skirts, avoiding cracks when they meet a tile at another LOD.
function terrain(group,map,mat){
  const tiles=[]
  function tile(x,z,pitch){
    const n=256/pitch,geom=new T.BufferGeometry(),pts=[],idx=[],norm=[]
    const h=map.ground
    function add(X,Z,sink){
      pts.push(X,h(X,Z)-sink,Z)
      const nx=h(X-2,Z)-h(X+2,Z),nz=h(X,Z-2)-h(X,Z+2),scale=1/hypot(nx,nz,4)
      norm.push(nx*scale,4*scale,nz*scale)
    }
    for(let j=-1;j<=n+1;j++)for(let i=-1;i<=n+1;i++){
      const a=pts.length/3,b=a+1,c=a+n+3
      add(x+Math.max(0,Math.min(n,i))*pitch,z+Math.max(0,Math.min(n,j))*pitch,i<0||j<0||i>n||j>n?5:0)
      if(i<=n&&j<=n)idx.push(a,c,b,b,c,c+1)
    }
    geom.setAttribute('position',new T.Float32BufferAttribute(pts,3))
    geom.setAttribute('normal',new T.Float32BufferAttribute(norm,3))
    geom.setIndex(idx);geom.computeBoundingSphere()
    return geom
  }
  for(let i=0;i<9;i++)for(let j=0;j<9;j++){
    const x=i*256-1152,z=j*256-1152
    const lod=[tile(x,z,4),tile(x,z,8),tile(x,z,16)]
    const mesh=new T.Mesh(lod[0],mat)
    mesh.receiveShadow=true;group.add(mesh)
    tiles.push({x:x+128,z:z+128,lod,mesh})
  }
  return {update(p,high,range){
    for(const t of tiles){
      const d=hypot(t.x-p.x,t.z-p.z,Math.max(0,p.y-100))
      t.mesh.visible=d<range+185
      t.mesh.geometry=t.lod[d<290?0:d<(high?586:449)?1:2]
    }
  },dispose(){for(const t of tiles)for(const g of t.lod)g.dispose()}}
}
export async function createIsland(scene,map,quality=true){
  const tex=await assets(),group=new T.Group(),rig=new T.Group()
  const sun=new T.DirectionalLight(0xffe6c1,2.88)
  const lamps=new T.Data3DTexture(new Uint8Array(8),2,2,2)
  lamps.format=T.RedFormat;lamps.needsUpdate=true
  sun.position.set(.797,.765,.605).normalize().multiplyScalar(163)
  rig.add(sun,sun.target)
  Object.assign(sun.shadow.camera,{left:-57,right:57,bottom:-57,top:57,near:1,far:319})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(2048,2048)
  sun.shadow.bias=-.00015;sun.shadow.normalBias=.046
  group.add(rig,new T.HemisphereLight(0xc9dcff,0xdac6a0,1.64))
  const oldFog=scene.fog,oldBack=scene.background,clock={value:0}
  const fog=new T.FogExp2(0xc8d7e5,.0017)
  const mask=landUse(map,quality?4096:2048)
  const tier={value:+!!quality}
  const land=terrain(group,map,groundMat(tex,mask,tier,clock))
  sky(group,tex[6])
  const bed=sea(group,tex[1],clock,map,tex[6])
  const detail=islandDetail(group,map,tex,clock,tier)
  scene.fog=fog;scene.background=new T.Color(0xcddbe8)
  scene.add(group)
  function setQuality(high){quality=high;sun.castShadow=high;tier.value=+!!high}
  setQuality(quality)
  return {group,sun,lamps,setQuality,update(dt,camera,g){
    clock.value+=dt
    const p=camera.position,H=map.ground(p.x,p.z)
    const alt=T.MathUtils.smoothstep(p.y-H,21,240)
    rig.position.set(Math.round(p.x),Math.round(H+5),Math.round(p.z))
    const range=T.MathUtils.lerp(g?.graphics?.distance||(quality?800:400),3450,alt)
    const vegetation=g?.graphics?.vegetation||(quality?'normal':'low')
    fog.density=T.MathUtils.lerp(1.984,1.703,alt)/range
    land.update(p,quality,range);detail.update(p,quality,range,vegetation)
  },dispose(){
    scene.fog=oldFog;scene.background=oldBack;group.removeFromParent()
    const mats=new Set()
    group.traverse(o=>{if(o.isMesh){o.geometry.dispose();mats.add(o.material);if(o.isInstancedMesh)o.dispose()}})
    for(const m of mats)m.dispose()
    land.dispose();detail.dispose();mask.dispose();bed.dispose();lamps.dispose();sun.dispose()
  }}
}

// Unindexed faces are batched by district and distance, so adding a
// windowsill or a doorframe does not require another draw call.
class Batch {
  constructor(){this.p=[];this.n=[];this.t=[];this.i=[];this.c=[];this.k=[];this.boxes=[]}
  quad(a,b,c,d,normal,color,k=0,u=0,v=0,w=1,h=1){
    const j=this.p.length/3,co=typeof color==='number'?palette(color):color
    this.i.push(j,j+1,j+2,j,j+2,j+3)
    this.p.push(...a,...b,...c,...d)
    for(let i=0;i<4;i++){this.n.push(...normal);this.c.push(co.r,co.g,co.b);this.k.push(k)}
    this.t.push(u,v,u+w,v,u+w,v+h,u,v+h)
  }
  // Box coords are centred in XZ. Y is the BASE of the box.
  box(x,y,z,w,h,d,color,k=0){
    this.boxes.push(this.p.length/3,w,h,d)
    const a=x-w*.5,b=x+w*.5,c=z-d*.5,e=z+d*.5,t=y+h
    this.quad([a,y,e],[b,y,e],[b,t,e],[a,t,e],[0,0,1],color,k)
    this.quad([b,y,c],[a,y,c],[a,t,c],[b,t,c],[0,0,-1],color,k)
    this.quad([a,y,c],[a,y,e],[a,t,e],[a,t,c],[-1,0,0],color,k)
    this.quad([b,y,e],[b,y,c],[b,t,c],[b,t,e],[1,0,0],color,k)
    this.quad([a,t,e],[b,t,e],[b,t,c],[a,t,c],[0,1,0],color,k)
    this.quad([a,y,c],[b,y,c],[b,y,e],[a,y,e],[0,-1,0],color,k)
  }
  tube(x,y,z,h,r,R,color,k=0,n=12){
    for(let i=0;i<n;i++){
      const a=i*PI*2/n,b=(i+1)*PI*2/n,c=(i+.5)*PI*2/n
      const u=[x+R*sin(b),y+h,z+R*cos(b)],v=[x+R*sin(a),y+h,z+R*cos(a)]
      this.quad([x+r*sin(a),y,z+r*cos(a)],[x+r*sin(b),y,z+r*cos(b)],u,v,[sin(c),0,cos(c)],color,k,i/n,0,1/n,1)
      if(R&&k!==13)this.quad([x,y+h,z],v,u,[x,y+h,z],[0,1,0],color,k)
    }
  }
  face(x,y,z,dx,dz,w,h,color,k=0){
    this.quad([x-dz*w*.5,y,z+dx*w*.5],[x+dz*w*.5,y,z-dx*w*.5],[x+dz*w*.5,y+h,z-dx*w*.5],[x-dz*w*.5,y+h,z+dx*w*.5],[dx,0,dz],color,k)
  }
  mesh(group,material,shadow=true){
    if(!this.p.length)return
    const g=new T.BufferGeometry()
    for(const [name,array,size] of [['position',this.p,3],['normal',this.n,3],['color',this.c,3],['uv',this.t,2],['design',this.k,1]])g.setAttribute(name,new T.Float32BufferAttribute(array,size))
    g.setIndex(this.i);g.computeBoundingSphere()
    if(material.userData.edgeFinish)edgeDistances(g,this.boxes,true)
    const o=new T.Mesh(g,material);o.castShadow=shadow;o.receiveShadow=true
    group.add(o);return o
  }
}
const colors=new Map()
function palette(c){
  if(!colors.has(c))colors.set(c,new T.Color(c))
  return colors.get(c)
}

function townMaterial(tex,tier){
  const mat=new T.MeshLambertMaterial({vertexColors:true})
  mat.userData.edgeFinish=true
  mat.onBeforeCompile=s=>{
    s.uniforms.tier=tier
    s.uniforms.skyGlass={value:tex[6]}
    const names=['cement','brick','damp','board','cliff','pine','concrete','panels','masonry','plaster','corrosion']
    for(const [i,t] of [9,4,11,10,1,5,12,13,15,16,17].entries())s.uniforms[names[i]]={value:tex[t]}
    const head='varying vec3 vData;varying vec2 vMeter;varying vec3 loc;\n'
    s.vertexShader=head+'attribute float design;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vData=vec3(uv,design);loc=position;
      vMeter=abs(normal.y)>.64?position.xz:vec2(position.x*normal.z-position.z*normal.x,position.y);
    `)
    s.fragmentShader=head+`uniform float tier; uniform sampler2D skyGlass,cement,brick,damp,board,cliff,pine,concrete,panels,masonry,plaster,corrosion;
    float rib(float coord,float amount){
      float a=abs(fract(coord)-.5);
      return (1.-smoothstep(.0,amount,a))*max(0.,1.-fwidth(coord)*1.5);
    }
    `+s.fragmentShader.replace('#include <map_fragment>',`
      vec2 p=vMeter;
      float type=vData.z;
      vec2 uv0=vData.xy;
      vec3 wear=texture2D(cement,p*.347).rgb;
      float grime=texture2D(damp,p*.132).g;
      vec3 surface=wear*2.15+.37;
      vec3 windowRadiance=vec3(0.);
      if(type<.5){
        surface=(wear*1.52+.18)*(.714+grime*.931)*(.683+texture2D(concrete,p*.308).rgb*2.83);
      }else if(type<1.5){
        surface=texture2D(brick,p*.371).rgb*(vec3(.97,1.31,1.49)+grime*.39);
      }else if(type<2.5){
        vec3 render=texture2D(plaster,p*.337).rgb;
        surface=(grime*1.59+.493)*(wear*1.29+.465)*(.49+render*.898);
      }else if(type<3.5){
        surface=(texture2D(board,p*.38).rgb*2.7+.336)*(.935-.466*rib(p.x*6.,.073));
      }else if(type<4.5){
        surface=wear*1.64+.428;
      }else if(type<5.5){
        float rib0=rib(p.x*5.,.352);
        vec3 ox=texture2D(corrosion,p*.292).rgb;
        surface=(.842+vec3(1.,1.027,.88)*ox)*(wear*1.13+.588)*(1.-.48*rib0+.312*rib((p.x+.032)*5.,.22));
      }else if(type<6.5){
        surface=(wear*1.16+.451)*(.974-.57*rib(p.x*3.,.099)-.25*rib(p.y*.59,.037));
      }else if(type<7.5){
        surface=vec3(.737+.403*grime);
      }else if(type<8.5){
        surface=(wear*1.64+.487)*(1.-.32*rib(p.x*.716,.012)-.34*rib(p.y*.716,.016));
      }else if(type<9.5){
        surface=texture2D(cliff,p*.221).rgb*1.55;
      }else if(type<10.5){
        vec2 edge=min(uv0,1.-uv0);
        float mullion=max(max(step(edge.x,.061),step(edge.y,.062)),max(step(abs(uv0.y-.69),.014),step(abs(uv0.x-.62),.017)));
        float dust=.8+grime*.62;
        vec3 glass=vec3(.059,.102,.136)*(uv0.y*.84+.271);
        vec3 ref=normalize(cameraPosition-loc);
        glass+=vec3(.045,.065,.092)*smoothstep(-.05,.482,-ref.y);
        glass*=.511+.86*step(.45,fract(loc.x*.028+loc.z*.053));
        vec3 paneNormal=normalize(cross(dFdx(loc),dFdy(loc)));
        vec3 reflection=reflect(-ref,paneNormal);
        float shine=pow(max(0.,dot(normalize(vec3(.797,.765,.605)),reflection)),38.);
        windowRadiance=vec3(.971,.732,.416)*shine;
        if(tier>.5){
          vec2 coords=vec2(atan(reflection.z,reflection.x)*.15915494+.5,
                           asin(clamp(reflection.y,0.,1.))*.415+.5);
          float angle=1.-abs(dot(ref,paneNormal));
          vec3 environment=textureLod(skyGlass,coords,2.1).rgb;
          float skyLine=smoothstep(-.072,.19,reflection.y);
          windowRadiance+=mix(vec3(.037,.045,.054),environment,skyLine)*(.117+.49*pow(angle,4.));
          // Parallel blind slats behind the glazing move against the frame.
          vec2 parallax=uv0-.109*vec2(dot(ref,vec3(paneNormal.z,0.,-paneNormal.x)),ref.y)
                     /max(.21,dot(ref,paneNormal));
          float slat=.39+.61*smoothstep(.13,.38,fract(parallax.y*15.));
          vec3 center=loc-vec3(paneNormal.z,0.,-paneNormal.x)*(uv0.x-.5)*1.66-vec3(0.,(uv0.y-.5)*1.52,0.);
          float room=fract(dot(floor(center*vec3(.49,.314,.49)+.215),vec3(.817,.437,.712)));
          windowRadiance+=vec3(.116,.073,.036)*slat*step(.61,room)*step(.09,parallax.y);
        }
        windowRadiance*=1.-mullion;
        float stains=texture2D(damp,p*vec2(.781,.298)).g;
        glass*=mix(.694,1.4,stains);
        diffuseColor.rgb=mix(glass,diffuseColor.rgb,mullion);
        float curtain=smoothstep(.74,.82,fract(loc.y*.205+floor(loc.x*.179-loc.z*.391)*.341));
        diffuseColor.rgb+=vec3(.081,.061,.04)*curtain*(.4+rib(p.x*7.,.322))*(1.-mullion);
        surface=vec3(dust);
      }else if(type<11.5){
        surface=(texture2D(board,p.yx*.41).rgb*3.48+.241)*(1.-.59*rib(p.y*6.,.111));
      }else if(type<12.5){
        surface=(.533+texture2D(concrete,p*.212).rgb*2.86)*(.72+grime*.826)*(1.-.63*rib(p.x*.34,.011)-.56*rib(p.y*.32,.009));
      }else if(type>16.5){
        surface=texture2D(corrosion,p*.264).rgb*3.1+.14;
      }else if(type>15.5){
        surface=texture2D(plaster,p*.413).rgb*1.52+.21;
      }else if(type>14.5){
        surface=texture2D(masonry,p*.291).rgb*2.84+.22;
      }else if(type>13.5){
        surface=texture2D(panels,p*.347).rgb*2.53+.27;
      }else{
        surface=texture2D(pine,vec2(uv0.x,loc.y*.333)).rgb*2.6;
      }
      float rain=smoothstep(.02,.31,texture2D(damp,p*vec2(.464,.104)).r);
      diffuseColor.rgb*=surface*(.784+.274*rain);
      // The undersides of ledges stay cool. A dark reveal around the
      // recessed glass ties the panes to the facade at all distances.
      if(type==10.){
        vec2 rim=min(uv0,1.-uv0);
        diffuseColor.rgb*=.57+.43*smoothstep(0.,.074,min(rim.x,rim.y));
      }
      `).replace('#include <opaque_fragment>',`
        outgoingLight+=windowRadiance;
        #include <opaque_fragment>
      `)
    finishEdges(s,{
      tier:'tier',radius:'.017-.008*conductor',
      height:'type==10.?0.:dot(surface,vec3(.17,.61,.22))*(type==1.||type==9.||type==15.?.008:.0024)',
      metal:'(type==4.||type==5.||type==6.||type==17.)?.62:0.',
      roughness:'type==10.?.32:.79-.45*conductor+.13*(rain-.49)',
      sun:'vec3(.797,.765,.605)',wear:'.21+.25*conductor'
    })
  }
  return mat
}

function forest(group,map,canopy,solid,tex){
  const area=new Map(),rand=rng(14138)
  for(const b of map.blocks){
    const {x,z,kind,scale,low,h,w,pine}=b
    if(kind!=='tree'&&kind!=='rock')continue
    const ix=Math.floor((x+1152)/288),iz=Math.floor((z+1152)/288),key=ix+8*iz
    if(!area.has(key))area.set(key,{x:ix*288-1008,z:iz*288-1008,crown:new Batch(),wood:new Batch(),stone:new Batch()})
    const t=area.get(key)
    if(kind==='rock'){
      const i=9,r=w*.554
      for(let j=0;j<i;j++){
        const a=j*PI*2/i,c=(j+1)*PI*2/i
        const base=angle=>[x+sin(angle)*r,low,z+cos(angle)*r*.82]
        const mid=angle=>[x+sin(angle)*r*.87,h-w*.317,z+cos(angle)*r*.81]
        const top=angle=>[x+sin(angle)*r*.54,h-.151*w*(.5+.5*sin(angle*3)),z+cos(angle)*r*.426]
        const f=(a,b,c,d)=>slab(t.stone,a,b,c,d,0xcacccd,9)
        f(base(a),base(c),mid(c),mid(a));f(mid(a),mid(c),top(c),top(a));f(top(a),top(c),[x,h,z],[x,h,z])
      }
      continue
    }
    const a=rand()*6.28,half=scale*(pine?3.984:4.795),y=low+.54
    const col=new T.Color(pine?0xaac09f:0xc9bd8f).multiplyScalar(1.05+rand()*1.28)
    if(!pine&&rand()<.11)col.set(0xffcc79).multiplyScalar(2.36)
    const U=pine?.002:.502
    for(let i=0;i<3;i++){
      const theta=a+i*PI/3,dx=cos(theta)*half,dz=sin(theta)*half
      t.crown.quad([x-dx,y,z-dz],[x+dx,y,z+dz],[x+dx,h,z+dz],[x-dx,h,z-dz],[0,1,0],col,0,U,0,.496,1)
    }
    // A horizontal crown for the view from the transport and parachute.
    const S=half*.933,alt=y+(h-y)*(pine?.418:.614)
    t.crown.quad([x-S,alt,z+S],[x+S,alt,z+S],[x+S,alt+.41,z-S],[x-S,alt+.41,z-S],[0,1,0],col,1,U,.11,.496,.87)
    t.wood.tube(x,low,z,(h-low)*.877,w*.595,w*.143,0xddddcc,13,7)
  }
  const arr=[]
  for(const {x,z,crown,wood,stone} of area.values()){
    const leaves=crown.mesh(group,canopy),trunks=wood.mesh(group,solid),rocks=stone.mesh(group,solid)
    arr.push({x,z,leaves,trunks,rocks})
  }
  return (p,high,range,vegetation)=>{
    for(const a of arr){
      const d=hypot(a.x-p.x,a.z-p.z,Math.max(0,p.y-78))
      if(a.leaves)a.leaves.visible=d<range+203
      if(a.trunks)a.trunks.visible=d<Math.min(range+203,vegetation==='high'?1270:vegetation==='low'?406:693)
      if(a.rocks)a.rocks.visible=d<Math.min(range+203,1577)
    }
  }
}
function slab(batch,a,b,c,d,col,k){
  const u=new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a))
  const v=new T.Vector3().fromArray(c).sub(new T.Vector3().fromArray(a))
  batch.quad(a,b,c,d,u.cross(v).normalize().toArray(),col,k)
}
function plantMaterial(tex,threshold,clock,canopy=false){
  const mat=new T.MeshLambertMaterial({map:tex,alphaTest:threshold,side:T.DoubleSide,vertexColors:true})
  mat.onBeforeCompile=s=>{
    s.uniforms.stamp=clock
    s.vertexShader='uniform float stamp;attribute float design;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      float sway=sin((position.x+position.z)*.36+stamp*2.05);
      if(design>.5&&cameraPosition.y<position.y+12.)transformed=vec3(0.);
      transformed.x+=uv.y*uv.y*sway*${canopy?'.113':'.076'};
    `)
    s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal=normalize(vNormal);')
      .replace('#include <opaque_fragment>',`
        float lightThrough=pow(max(0.,dot(-normalize(vViewPosition),mat3(viewMatrix)*normalize(vec3(.797,.765,.605)))),4.);
        float leafHeight=smoothstep(.04,.96,vMapUv.y);
        outgoingLight*=mix(.48,1.17,leafHeight);
        outgoingLight+=diffuseColor.rgb*vec3(1.,.817,.391)*lightThrough*(.17+.54*leafHeight);
        #include <opaque_fragment>`)
  }
  mat.customProgramCacheKey=()=>canopy?'boughs':'sedge'
  return mat
}
function grass(group,map,material){
  const patch=new Batch(),black=0xb3ba90,white=new T.Color(0xe4e1b5).multiplyScalar(3.16)
  for(let i=0;i<2;i++){
    const dx=i?.54:0,dz=i?0:.54
    patch.quad([-dx,0,-dz],[dx,0,dz],[dx,.57,dz],[-dx,.57,-dz],[0,1,0],white)
    for(let j=0;j<2;j++)patch.c.splice(i*12+j*3,3,...palette(black).toArray())
  }
  const tmp=patch.mesh(group,material,false)
  group.remove(tmp)
  const n=113,N=n*n,obj=new T.InstancedMesh(tmp.geometry,material,N)
  group.add(obj);obj.frustumCulled=false;obj.receiveShadow=true
  obj.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const dummy=new T.Object3D()
  const roadLines=map.roads.flatMap(line=>line.slice(1).map(([X,Z],i)=>{
    const [x,z]=line[i],dx=X-x,dz=Z-z
    return {x,z,dx,dz,maxX:Math.max(x,X),minX:Math.min(x,X),maxZ:Math.max(z,Z),minZ:Math.min(z,Z),inv:1/(dx*dx+dz*dz)}
  }))
  let prevX=NaN,prevZ=NaN,mode=null
  return (p,modeId)=>{
    obj.visible=p.y-map.ground(p.x,p.z)<53
    if(!obj.visible)return
    const X=Math.floor(p.x/6)*6,Z=Math.floor(p.z/6)*6
    if(X===prevX&&Z===prevZ&&mode===modeId)return
    prevX=X;prevZ=Z;mode=modeId
    let count=0
    const roads=roadLines.filter(s=>s.minX<X+63&&s.maxX>X-63&&s.minZ<Z+63&&s.maxZ>Z-63)
    function road(x,z){
      for(const s of roads){
        const dx=x-s.x,dz=z-s.z,t=Math.max(0,Math.min(1,(dx*s.dx+dz*s.dz)*s.inv))
        if((dx-s.dx*t)**2+(dz-s.dz*t)**2<31.64)return true
      }
      return false
    }
    const r=modeId==='low'?16:modeId==='high'?56:36
    const urban=map.towns.filter(b=>(b.biome==='city'||b.biome==='military')&&Math.abs(X-b.x)<r+b.r&&Math.abs(Z-b.z)<r+71)
    const settlements=map.buildings.concat(map.aprons).filter(b=>Math.abs(X-b.x)<r+b.w*.5+4&&Math.abs(Z-b.z)<r+b.d*.5+5)
    for(let i=X-r;i<X+r;i++)for(let j=Z-r;j<Z+r;j++){
      let k=Math.imul(i,1836311903)^Math.imul(j,2971215073)
      k=Math.imul(k^(k>>>13),0x6bb2cd3d)>>>0
      const x=i+(k&1023)/1024,z=j+((k>>>10)&1023)/1024
      const y=map.ground(x,z),dx=x-X,dz=z-Z
      if(dx*dx+dz*dz>r*r||y<3.34||road(x,z))continue
      if(urban.some(b=>Math.abs(x-b.x)<8&&Math.abs(z-b.z)<35||Math.abs(z-b.z)<8&&Math.abs(x-b.x)<68||
          Math.abs(x-b.x)<b.r*.79&&Math.abs(Math.abs(z-b.z)-34)<3.52||
          Math.abs(z-b.z)<61&&Math.abs(Math.abs(x-b.x)-32)<2.89))continue
      if(settlements.some(b=>Math.abs(b.x-x)<b.w*.5+1.6&&Math.abs(b.z-z)<b.d*.5+3.9))continue
      const a=((k>>>21)&1023)/1024,spread=.61+.37*sin(x*.311+z*.361+cos(z*.743)*1.22)
      dummy.rotation.y=a*6.28;dummy.position.set(x,y-.058,z)
      dummy.scale.set(.641+a,.256+spread*(.493+.61*a),.641+a);dummy.updateMatrix()
      obj.setMatrixAt(count++,dummy.matrix)
    }
    obj.count=count;obj.instanceMatrix.needsUpdate=true
  }
}
function islandDetail(group,map,tex,clock,tier){
  const solid=townMaterial(tex,tier)
  const landscape=forest(group,map,plantMaterial(tex[7],.335,clock,true),solid,tex)
  const sward=grass(group,map,plantMaterial(tex[8],.292,clock))
  const built=towns(group,map,solid)
  const street=roadside(group,map,solid)
  return {update(p,high,range,vegetation){
    landscape(p,high,range,vegetation);sward(p,vegetation);built(p,high,range);street.update(p,high)
  },dispose(){street.dispose()}}
}
function towns(group,map,mat){
  const area=map.towns.map(t=>({...t,coarse:new Batch(),trim:new Batch(),accents:new Batch()}))
  const rand=rng(718421)
  for(const b of map.blocks){
    const building=map.buildings[b.building]
    if(building!==undefined)continue
    if(b.kind==='tree'||b.kind==='rock')continue
    const t=area[b.town]||area.find(t=>Math.abs(t.x-b.x)<t.r&&Math.abs(t.z-b.z)<t.r)
    if(t)props(t,b,rand)
  }
  for(const b of map.buildings)house(area[b.town],b,rand)
  for(const s of map.landmarks){
    const a=area[s.town]
    monument(a,s)
    a.r=Math.max(a.r,hypot(Math.abs(s.x-a.x)+s.w*.5,Math.abs(s.z-a.z)+s.d*.5))
  }
  for(const a of area){
    for(const k of ['coarse','trim','accents'])a[k]=a[k].mesh(group,mat)
  }
  return (p,high,range)=>{
    for(const t of area){
      const d=hypot(t.x-p.x,t.z-p.z,Math.max(0,p.y-t.y))
      t.coarse.visible=d<range+t.r
      t.trim.visible=d<Math.min(range+t.r,high?652:428)
      t.accents.visible=d<(high?226:164)
    }
  }
}
function props(t,b,rand){
  const {coarse,trim,accents}=t,{x,z,w,d,h,kind,mat,low:y}=b,H=h-y,wood=mat==='wood'
  if(kind==='crate'||kind==='container'){
    const c=wood?0xb89c75:kind==='container'?(rand()<.48?0x93513d:0x425969):0x677164
    coarse.box(x,y,z,w,H,d,c,wood?3:5)
    if(kind==='container'){
      const q=H>3?2:1
      for(let j=0;j<q;j++)for(const a of [-1,1]){
        const y0=y+j*2.56
        trim.box(x,y0+.077,z+a*d*.499,w,.137,.11,0x45433b,4)
        trim.box(x+w*.325,y0+1.6,z+a*(d*.5+.033),1.54,.61,.04,0xc6bda1,16)
        for(let i=0;i<3;i++)accents.box(x+w*.325,y0+1.692+.166*i,z+a*(d*.5+.061),1.231-i*.244,.062,.03,0x363831)
        for(let j=-1;j<=1;j++)trim.box(x+a*w*.504,y0,z+j*.85,.132,2.56,.088,0x45433b,4)
      }
    }
    for(const s of [-1,1]){
      for(const q of [-1,1]){
        accents.box(x+s*w*.49,y,z+q*d*.49,.111,H+.041,.132,wood?0x8e765d:0x404141)
        accents.box(x,q<0?y+.031:h-.103,z+s*d*.5,w,.092,.084,wood?0xa88865:0x48484a,4)
        accents.box(x+s*w*.5,q<0?y+.031:h-.103,z,.084,.092,d,wood?0xa88865:0x48484a,4)
      }
    }
  }else if(kind==='fence'){
    coarse.box(x,y,z,w,H,d,wood?0x9f8460:0xa3a297,wood?3:0)
    for(const s of [-1,1])accents.box(x+s*(w*.5-.07),y,z,.18,H+.16,d+.1,wood?0x624936:0x838071,2)
  }else if(kind==='chimney'){
    coarse.tube(x,y,z,4.2,2.52,2.27,0x927c66,1)
    for(let i=0;i<8;i++){
      const lo=y+4.2+(H-4.2)*i/8,r=2.27-i*.123
      coarse.tube(x,lo,z,(H-4.2)/8,r,r-.123,i%2?0xa04d39:0xd9d3c2,2)
      trim.tube(x,lo,z,.18,r+.1,r+.1,0x453e39,4)
      if(i%3===0)trim.tube(x,lo-.27,z,.16,r+.53,r+.53,0x342f2b,4)
    }
    coarse.tube(x,h,z,.48,1.51,1.51,0x382f2a,4)
  }else if(kind==='tower'){
    coarse.tube(x,y,z,H-4,2.07,1.61,0xac9683,1)
    coarse.tube(x,h-4,z,1.5,1.64,3.54,0x494848,5)
    coarse.tube(x,h-2.5,z,2.004,3.56,3.56,0x736962,5)
    coarse.tube(x,h-.496,z,.633,3.83,.16,0x443938,5)
    for(const Y of [h-2.55,h-.595])trim.tube(x,Y,z,.16,3.72,3.72,0x372b24,4)
    trim.box(x,h-.16,z,.138,4,.138,0x504843)
    trim.box(x-1.83,y,z,.216,H-2,.216,0x473e33)
    for(let j=0;j<20;j++)accents.box(x-2.15,y+j*.74,z,.1,.047,.61,0x4a392e)
  }else if(kind==='radar'){
    coarse.box(x,y,z,w,H-7.27,d,0x666b65,2)
    coarse.box(x,h-7.74,z,w+2.7,.58,d+2.7,0x7d7a71)
    const n=14,m=8
    for(let j=0;j<m;j++)for(let i=0;i<n;i++){
      const pt=(i,j)=>{
        const theta=2*PI*(i+j*.5)/n,a=PI*(j/m-.5),r=3.831*cos(a)
        return [x+r*sin(theta),h-3.739+3.831*sin(a),z+r*cos(theta)]
      }
      slab(coarse,pt(i,j),pt(i+1,j),pt(i+1,j+1),pt(i,j+1),0xd2d2c8,4)
    }
    trim.box(x+3.06,h-7.72,z,.12,9.633,.12,0xb6906c)
    for(const dir of [-1,1])trim.box(x+dir*2.15,y,z,.2,H-7.2,.2,0x6d6653)
  }
}

function house(t,b,rand){
  const {coarse:A,trim:B,accents:C}=t,{x,z,w,d,h,y,type,color:r,front}=b
  const dx=w*.5,dz=d*.5,Y=y+h,roofY=Y+.032
  const shed=type==='hangar',barn=type==='barn',cottage=type==='cottage'
  const military=type==='barracks',flats=type==='flats',gabled=cottage||shed||barn
  const entry=shed||barn?4.75:2.08,clear=shed?4.23:barn?2.89:2.46
  const wall=shed?.17:.338,low=shed?5.37:gabled?2.94:3.027
  const levels=b.levels,reds=r<.351&&!gabled
  const style=shed?5:barn?3:cottage&&r<.61?11:reds?1:flats?12:2
  const frames=cottage?(r<.43?0x51736d:0xe1dbba):r<.7?0xada99d:0x645c4c
  const roofColor=cottage?(r<.34?0x723e2e:r<.66?0x6a6b63:0x4c5a62):barn?0x6a4737:shed?(r>.45?0x526555:0x656665):0x585452
  const color=reds?0xeed6c4:shed?(r<.5?0x6c8173:0x818786):barn?0x795442:cottage?
    [0x9c8260,0x728a7c,0x91aba9,0xcac1ab,0xc1906a][Math.floor(r*5)]:
      military?0x969773:flats?(r>.69?0xc2bbb1:0xb4a38c):0xc4bda9
  const trim=r<.33?0x555853:r<.68?0x525e54:0x685748
  // The interior and exterior are separated. Parallel faces never
  // coincide and the ceiling is at the collidable roof's lower surface.
  const inside=military?0x7d8263:shed?0x787970:cottage?0xb1a692:0xa0998e
  const box=(x0,z0,w0,d0,y0,height)=>A.box(x+x0,y+y0,z+z0,w0,height,d0,color,style)
  for(const s of [-1,1]){
    if(b.port){
      const x0=s*(dx-wall*.5)
      for(const k of [-1,1])box(x0,k*(d+2.1)*.25,wall,(d-2.1)*.5,-.31,h+.31)
      box(x0,0,wall,2.1,-.31,1.18)
      box(x0,0,wall,2.1,2.49,h-2.49)
      for(const q of [-1,1])B.box(x+x0,y+.865,z+q*1.078,wall+.12,1.704,.089,trim,3)
      B.box(x+x0,y+.816,z,wall+.238,.065,2.36,0xa09380,14)
      B.box(x+x0,y+2.49,z,wall+.151,.092,2.31,trim,3)
    }else box(s*(dx-wall*.5),0,wall,d,-.31,h+.31)
    for(const side of [-1,1]){
      const ww=dx-entry*.5-wall,off=side*(entry+ww)*.5
      box(off,s*(dz-wall*.5),ww,wall,-.31,h+.31)
      B.face(x+off,y,z+s*(dz-wall-.012),0,-s,ww,low,inside,shed?5:barn?3:flats?14:2)
      B.box(x+off,y,z+s*(dz+.018),ww,.45,.069,trim,2)
      B.box(x+side*(entry*.5+.068),y,z+s*(dz+.049),.126,clear+.11,.167,trim,shed?4:3)
      if(!shed){
        C.box(x+off,y+.074,z+s*(dz-wall-.024),ww,1.26,.051,military?0x4b5143:0x6d7f77,cottage?3:0)
        C.box(x+off,y,z+s*(dz-wall-.051),ww,.13,.057,0x383531,11)
      }
    }
    box(0,s*(dz-wall*.5),entry,wall,clear,h-clear)
    B.box(x,y+clear+.025,z+s*(dz+.049),entry+.29,.11,.177,trim,3)
    if(b.port){
      for(const q of [-1,1]){
        const W=(d-2.1)*.5-wall,Z=z+q*(W+2.1)*.5
        B.face(x+s*(dx-wall-.012),y,Z,-s,0,W,low,inside,16)
        C.box(x+s*(dx-wall-.046),y+.074,Z,.064,1.267,W,0x697b71,2)
      }
    }else B.face(x+s*(dx-wall-.012),y,z,-s,0,d-wall*2,low,inside,shed?5:barn?3:flats?14:2)
    B.box(x+s*(dx+.019),y,z,.063,.45,d,trim,2)
    if(!shed&&!b.port){
      C.box(x+s*(dx-wall-.046),y+.074,z,.064,1.267,d-wall*2,military?0x4b5143:0x6d7f77,cottage?3:0)
      C.box(x+s*(dx-wall-.061),y,z,.064,.13,d-wall*2,0x383531,11)
    }
    if(!gabled&&s===front){
      B.box(x,y+2.62,z+s*(dz+.553),3.49,.179,1.28,0x968a76,0)
      C.box(x,y+2.62,z+s*(dz+1.234),3.55,.134,.117,0x50493d,4)
    }
    if(shed||barn){
      for(const q of [-1,1]){
        B.box(x+q*entry*.775,y,z+s*(dz+.148),entry*.5-.036,clear,.153,trim,shed?5:3)
        C.box(x+q*entry*.775,y+clear*.56,z+s*(dz+.239),entry*.5,.064,.068,0x3f3c36)
      }
      for(let j=0;j<5;j++){
        B.box(x+s*(dx-.19),y,z+(j-2)*(dz-.24)*.5,.233,low,.11,0x4a4b41,4)
        B.box(x+s*(dx+.048),y,z+(j-2)*(dz-.24)*.5,.118,h,.116,0x4a4b41,4)
      }
    }
  }
  // Flat roof under a lightweight pitched cap. Exterior z-face orientation
  // is kept consistent for projected seams and weather stains.
  A.box(x,y+low,z,w+.023,h-low+.022,d+.023,color,style)
  A.box(x,Y-.103,z,w+.271,.161,d+.271,trim,4)
  B.box(x,y-.054,z,w-.46,.088,d-.46,cottage||barn?0x8e7d64:0x939086,cottage||barn?3:8)
  B.box(x,y+low-.034,z,w-.42,.035,d-.42,inside,0)
  if(gabled){
    const H=shed?.496:.621,height=Y+H
    for(const s of [-1,1]){
      const f=dz+.38,ext=dx+.384
      const a=[x+s*ext,roofY,z+s*f],b=[x+s*ext,roofY,z-s*f],c=[x,height,z-s*f],e=[x,height,z+s*f]
      slab(A,a,b,c,e,roofColor,6)
      const g=[x-s*dx,roofY,z+s*dz],j=[x+s*dx,roofY,z+s*dz],u=[x,height,z+s*dz]
      slab(A,g,j,u,u,color,style)
      if(shed||barn)B.face(x,height-.393,z+s*(dz+.021),0,s,1.29,.21,0x4d483f,5)
      B.box(x+s*(dx+.344),Y-.095,z,.129,.19,d+.789,0x46433d,4)
    }
    A.box(x,height-.076,z,.198,.144,d+.834,trim,4)
    if(cottage){
      const q=rand()<.5?1:-1
      A.box(x-q*dx*.51,Y+.041,z+dz*.421,.639,1.719,.511,0xf2dfcb,1)
      B.box(x-q*dx*.51,Y+1.719,z+dz*.421,.744,.171,.633,0x4f4b43,2)
    }
  }else{
    A.box(x,Y+.03,z,w+.111,.072,d+.126,roofColor,6)
    if(flats||military){
      const px=x+dx*.44,pz=z-dz*.43
      B.box(px,Y+.111,pz,3.22,.458,2.318,0xafa699,2)
      B.box(px,Y+.546,pz,3.535,.158,2.647,0x48443e,4)
      B.box(px-.97,Y+.612,pz,.085,3.862,.085,0x494239,4)
      for(let j=0;j<3;j++)C.box(px-.97,Y+4.0-j*.308,pz,1+.32*j,.063,.063,0x38322f)
    }
  }
  if(!barn){
    for(const s of [-1,1])for(let f=0;f<levels;f++){
      const hy=shed?3.55:f*3.1+.94,Y0=y+hy,windowH=shed?1.27:1.518
      const arr=shed?[-3,-2,-1,0,1,2,3]:cottage?[-1,1]:[-1,0,1]
      for(const i of arr){
        if(!f&&b.port&&i===0)continue
        const wz=z+i*(shed?2.21:cottage?1.79:3.316),size=shed?2.14:1.61
        B.face(x+s*(dx+.029),Y0,wz,s,0,size,windowH,frames,10)
        C.box(x+s*(dx+.068),Y0-.103,wz,.221,.112,size+.2,0x8e8779,2)
      }
      const cols=shed||cottage?[-1,1]:[-2,-1,1,2]
      for(const i of cols){
        const wx=x+i*(shed?6.14:cottage?dx*.588:2.78)
        B.face(wx,Y0,z+s*(dz+.028),0,s,1.697,windowH,frames,10)
        C.box(wx,Y0-.081,z+s*(dz+.062),1.846,.091,.224,0x928979)
        if(cottage&&r<.456){
          for(const q of [-1,1])C.face(wx+q*.995,Y0,z+s*(dz+.079),0,s,.297,windowH,frames,11)
        }else if(flats&&f>0&&i===1){
          B.box(wx,Y0-.575,z+s*(dz+.484),2.394,.173,1.105,0xb5b0a4)
          B.box(wx,Y0-.472,z+s*(dz+1),2.244,.921,.094,r<.58?0x688880:0x996c55,5)
          for(const q of [-1,1])C.box(wx+q*1.031,Y0-.472,z+s*(dz+.541),.087,.926,.986,0x525850,4)
        }
      }
      if(!gabled&&f>0)B.face(x,Y0,z+s*(dz+.064),0,s,1.68,windowH,frames,10)
    }
  }

  const hatch=military||shed||flats
  for(const s of [-1,1]){
    const xSide=x+s*(dx-wall-.123)
    if(!barn){
      const windows=cottage?[-1,1]:[-1,0,1]
      // Backed frames: these buildings have solid, boarded windows.
      for(const i of windows){
        if(b.port&&i===0)continue
        const wz=z+i*(cottage?1.79:3.316),height=shed?3.53:1.021
        C.face(xSide,y+height,wz,-s,0,1.614,1.372,inside,10)
        C.box(xSide,y+height-.068,wz,.186,.095,1.738,0x624f42,3)
        if(!shed){
          const ww=.331
          for(const j of [-1,0,1])C.face(xSide-s*.028,y+height+.393+j*.307,wz,-s,0,1.722,ww*.688,0x745e47,11)
        }
      }
      if(!shed&&hatch){
        C.box(xSide,y+.091,z+2.751,.141,.628,1.023,0xa39e92,5)
        C.box(xSide,y+.098,z+3.332,.079,2.753,.086,0x6b6660,4)
        C.box(xSide,y+.343,z+2.140,.071,2.603,.078,0x6b6660,4)
      }
    }
    const edgeZ=z+s*(dz-wall-.15)
    // Steel electrical distribution box and switch on the exit jamb.
    const px=x+s*(entry*.5+.642)
    C.box(px,y+1.54,edgeZ,.481,.721,.172,0x4d5651,4)
    C.box(px,y+1.587,edgeZ-s*.097,.384,.629,.04,0x717974,4)
    C.box(px,y+2.22,edgeZ,.036,low-2.27,.044,0x494941)
    C.box(px,y+1.786,edgeZ-s*.122,.128,.071,.036,0x402e25)
    C.box(px-s*.418,y+1.162,edgeZ,.103,.154,.038,0xc6bfb8)
    C.box(px-s*.418,y+1.211,edgeZ-s*.026,.057,.067,.027,0x302a23)
    if(hatch){
      const wx=x+s*dx*.593
      C.box(wx,y+.531,edgeZ,2.214,.818,.132,0x585447,4)
      C.box(wx,y+.698,edgeZ-s*.084,1.856,.528,.065,0x817662,5)
      C.box(wx,y+1.324,edgeZ-s*.059,2.391,.103,.211,0xb2ad9e,3)
    }
    if(!shed&&!barn){
      const e=z+s*(dz+.172)
      C.box(x-s*dx*.932,y+.642,e,.682,.652,.259,0x988b6f,4)
      C.face(x-s*dx*.932,y+.718,e+s*.142,0,s,.566,.476,0x4d483d,5)
      C.box(x-s*dx*.932,y+1.295,e,.051,h-1.42,.054,0x8c8172,4)
    }
  }
  if(b.shop){
    const c=[0x315a57,0xb54a2e,0xe1ba74,0x454e61][b.id%4]
    const Z=z+front*(dz+.393)
    B.box(x,y+2.739,Z,w-.28,.633,.474,c,4)
    for(const q of [-1,1]){
      B.box(x+q*4.206,y+2.42,Z+front*.62,5.17,.162,1.79,c,4)
      C.box(x+q*4.206,y+2.27,Z+front*1.477,5.17,.337,.072,c,4)
      C.box(x+q*4.206,y+2.29,Z+front*1.524,5.17,.071,.066,0xc5c0a2)
      B.box(x+q*6.77,y,z+front*(dz+.19),.42,2.68,.393,c,4)
    }
  }
  // Weather covers, drip edges and split-system compressors. Only the
  // district's existing close-range batch carries the slats and brackets.
  if((military||flats)&&levels>1){
    for(const s of [-1,1]){
      const zFace=z+s*(dz+.071)
      for(let f=1;f<levels;f++){
        const level=y+3.1*f
        C.box(x,level-.046,zFace,w-.19,.064,.175,0x806f60,4)
        if((f+b.id+(s>0?1:0))%3!==0)continue
        const u=x-4.18,zUnit=z+s*(dz+.229)
        C.box(u,level+.182,zUnit,.949,.598,.368,0xbdbaaa,4)
        C.box(u-.089,level+.229,zUnit+s*.187,.661,.472,.024,0x3b4142,4)
        for(let j=0;j<7;j++)C.box(u-.089,level+.276+j*.059,zUnit+s*.207,.661,.022,.042,0x8c938f,4)
        C.box(u+.339,level+.558,zUnit+s*.195,.121,.094,.038,0x235f75,4)
        for(const q of [-1,1])C.box(u+q*.339,level+.132,zUnit,.056,.055,.569,0x554539,4)
      }
      const drain=x+s*(dx-.272)
      for(let f=0;f<levels;f++)C.box(drain,y+f*3.1+.61,z+s*(dz+.112),.182,.087,.19,0x3e3836,4)
      C.box(drain,y+.069,z+s*(dz+.187),.153,.171,.363,0x525759,4)
    }
  }
  // Interior crossbeams and ceiling fixture.
  for(const i of [-1,0,1])C.box(x,y+low-.159,z+dz*i*.671,w-.44,.138,.178,0x544e41,4)
  C.box(x,y+low-.226,z,1.42,.09,.303,0xd7d8c8,4)
  for(const s of [-1,1]){
    const xx=x+s*(dx-.279)
    C.box(xx,y,z+s*(dz+.103),.131,h,.145,0x595449,4)
    C.box(xx,y+h*.46,z+s*(dz+.111),.186,.066,.176,0x3c3931,4)
  }
}

// Kilometre markers, enamel street plates and overhead distribution wires.
function roadside(group,map,solid){
  const atlas=document.createElement('canvas')
  atlas.width=2048;atlas.height=2048
  const p=atlas.getContext('2d')
  p.textAlign='center';p.textBaseline='middle'
  const rnd=rng(1734)
  function plate(id,text,light=false,warning=false){
    const x=(id%4)*512,y=(id>>2)*128
    p.fillStyle=warning?'#863726':light?'#d9d3bb':'#234364'
    p.fillRect(x,y,512,128)
    p.strokeStyle=p.fillStyle=light?'#222422':'#e5e3d3'
    p.lineWidth=4;p.strokeRect(x+8,y+8,496,112)
    p.font='bold 72px Cond, Arial, sans-serif'
    p.fillText(text,x+256,y+68,455)
    for(let i=0;i<500;i++){
      p.fillStyle=rnd()>.5?'#33201832':'#22190912'
      p.fillRect(x+rnd()*510,y+rnd()*125,1+rnd()*4,rnd()*7)
    }
  }
  for(const a of map.towns)plate(a.id,a.name.toUpperCase(),false,a.biome==='military')
  const labels=['ЗАПАДНАЯ','САДОВАЯ','МОРСКАЯ','ЮЖНАЯ','ЛЕСНАЯ','ЦЕНТРАЛЬНАЯ','МИРА','СЕВЕРНАЯ']
  for(let i=0;i<14;i++)plate(24+i,labels[i%8]+'  '+(i+1))
  for(let i=0;i<8;i++){
    plate(48+i,['ЦЕХ','АНГАР','СКЛАД','ДЕПО'][i%4]+'  0'+(i+1),true)
    plate(56+i,['ПРОХОД ЗАПРЕЩЁН','ХРАНИЛИЩЕ','УБЕЖИЩЕ','КПП','ОПАСНО','НЕ КУРИТЬ','ВЫХОД','КАРАНТИН'][i],false,i!==6)
  }
  plate(23,'ПРОДУКТЫ',false,true)
  plate(38,'ДОЛИНА  ›')
  plate(39,'‹  КРАСНЫЙ ЯР')
  // The upper two rows are a separate sign face for each service.
  const services=['АПТЕКА','ПЕКАРНЯ','СВЯЗЬ','ПОЧТА','КОФЕ','РЫНОК','БАНК','КАФЕ']
  for(let i=0;i<services.length;i++)plate(40+i,services[i],i%3===2,i%3===1)
  const sheet=new T.CanvasTexture(atlas);sheet.colorSpace=T.SRGBColorSpace;sheet.anisotropy=4
  const labelMat=new T.MeshLambertMaterial({map:sheet})
  const cells=map.towns.map(a=>({a,b:new Batch(),sign:new Batch()}))
  function label(m,id,x,y,z,w,dir){
    m.quad([x-dir*w/2,y,z],[x+dir*w/2,y,z],[x+dir*w/2,y+w/4,z],[x-dir*w/2,y+w/4,z],[0,0,dir],0xffffff,0,(id%4)*.25+.001,1-((id>>2)+1)/16+.001,.248,.0605)
  }
  for(const cell of cells){
    const {a,b,sign}=cell,{x:X,z:Z,y:Y,biome}=a,army=biome==='military'
    const urban=biome==='city'||army||biome==='industrial'
    if(a.id===0){
      const y=map.ground(0,132)
      for(const x of [-1.59,1.59])b.box(x,y-.4,132.15,.14,4.73,.13,0x5f5955,4)
      for(const i of [0,1]){
        b.box(0,y+1.9+i*1.21,132,4.55,1.16,.12,0x494948,4)
        label(sign,38+i,0,y+1.91+i*1.21,131.908,4.51,-1)
      }
    }
    // Opposite signs are placed on the right shoulder of each approach.
    for(const s of [-1,1]){
      const x=X+s*7.376,z=Z+a.r*.86*s,y=map.ground(x,z)
      for(const q of [-1,1])b.box(x+q*.983,y-.16,z,.115,2.656,.101,0x645f52,4)
      b.box(x,y+1.53,z,3.54,.913,.087,0x645f4d,4)
      label(sign,a.id,x,y+1.541,z+s*.056,3.5,s)
      if(army){
        b.box(x,y+.93,z,2.07,.551,.076,0x645f4d,4)
        label(sign,56,x,y+.94,z+s*.046,2,s)
      }
    }

    // Painted zebra crossings and shoulders follow only open collector
    // streets. The larger settlements use wider loading-zone markings.
    for(const [dx,dz] of [[0,1],[0,-1],[1,0],[-1,0]]){
      if(!map.nearRoad(X+dx*32,Z+dz*32,.99))continue
      const mark=(off,l,w,d,color)=>{
        const x=X+dz*off+dx*l,z=Z-dx*off+dz*l
        const u=(dx?d:w)*.5,v=(dx?w:d)*.5
        b.quad([x-u,Y+.026,z+v],[x+u,Y+.026,z+v],[x+u,Y+.026,z-v],[x-u,Y+.026,z-v],[0,1,0],color,2)
      }
      if(urban){
        for(let i=-4;i<=4;i++)mark(i*.82,9,.389,2.411,0xc0bca7)
        mark(-2.01,11.31,3.349,.318,0xccc6a9)
      }
      const end=a.r*.93
      for(const q of [-1,1])mark(q*3.794,(end+6)*.5,.117,end-6,0xb4af9d)
    }
    if(biome==='city'){
      for(const q of [-1,1]){
        for(const dir of [-1,1]){
          for(let i=0;i<8;i++){
            const z=Z+dir*(12.57+i*2.35)
            b.box(X+q*5.38,Y-.08,z,2.46,.166,2.312,0x938e80,8)
            b.box(X+q*4.19,Y-.08,z,.219,.211,2.302,0xada693,14)
          }
          for(let i=0;i<13;i++){
            const x=X+q*(12.57+i*4.47)
            b.box(x,Y-.06,Z+dir*5.192,4.438,.146,2.258,0x9b978a,8)
            b.box(x,Y-.07,Z+dir*4.13,4.411,.177,.173,0xc5bda8,14)
          }
          for(let i=0;i<8;i++){
            const x=X+q*(15.5+6.34*i)
            b.box(x,Y+.014,Z+dir*34,2.25,.04,.11,0xc7c3aa,2)
          }
        }
      }
    }
    const x=X+6.511
    for(let j=0;j<6;j++){
      const z=Z-70+j*28,y=map.ground(x,z)
      b.box(x,y-.13,z,.236,8.073,.241,0x7d786b,urban?2:3)
      b.box(x,y-.03,z,.268,1.121,.268,0x443b31,2)
      b.box(x,y+7.385,z,2.017,.14,.164,0x4a4036,4)
      b.box(x,y+7.51,z,.138,.77,.135,0x514539,4)
      if(urban||j%2){
        b.box(x-.781,y+5.746,z,1.611,.086,.092,0x4a443b,4)
        b.box(x-1.719,y+5.647,z,.731,.179,.331,0x3e4543,4)
        b.box(x-1.727,y+5.594,z,.632,.075,.306,0xe3d7ab,4)
      }
      if(j===0)continue
      const old=map.ground(x,z-28),n=8
      for(const q of [-1,0,1]){
        const u=x+q*.849,H=q?7.63:8.331
        b.box(u,y+H-.124,z,.112,.189,.111,0x485450,4)
        function pt(i){const t=i/n;return [u,old+(y-old)*t+H-t*(1-t)*4.799,z-28+t*28]}
        for(let i=0;i<n;i++){
          const a0=pt(i),a1=pt(i+1),b0=[u-.021,a0[1]+.026,a0[2]],b1=[u-.021,a1[1]+.026,a1[2]]
          b.quad(a0,b0,b1,a1,[0,1,0],0x292a28)
          b.quad(a0,a1,b1,b0,[0,1,0],0x292a28)
        }
      }
    }
    for(const house of map.buildings)if(house.town===a.id){
      const {x,z,y,d,w,front:s,type,id}=house,dz=z+s*(d*.5+.053)
      if(house.shop){
        label(sign,id%4===3?23:40+(id*5+3)%8,x,y+2.776,dz+s*.667,2.272,s)
      }
      if(type==='hangar'){
        label(sign,48+id%8,x,y+4.608,dz,3.44,s)
        label(sign,56+id%8,x+4.627,y+1.51,dz+s*.217,1.724,s)
      }else if(type!=='barn'){
        const left=type==='cottage'?1.519:1.55
        label(sign,24+id%14,x-left,y+1.71,dz,.743,s)
        if(a.biome==='industrial')label(sign,56+id%8,x,y+2.848,dz,1.98,s)
      }
      label(sign,62,x,y+2.517,z-s*(d*.5-.391),1.324,s)
    }
    cell.cables=b.mesh(group,solid)
    cell.names=sign.mesh(group,labelMat,false)
    delete cell.b;delete cell.sign
  }
  return {update(cam,high){
    for(const cell of cells){
      const d=hypot(cell.a.x-cam.x,cell.a.z-cam.z,cell.a.y-cam.y)
      cell.cables.visible=cell.names.visible=d<(high?299:190)
    }
  },dispose(){sheet.dispose()}}
}

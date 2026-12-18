import {edgeDistances,finishEdges} from './material-finish.js'
// The Kasbah. All playable street geometry follows the simulator's footprints.
// Blender exports the carved doors, shutters, ironwork, crates, clay jars and palms.
// Static pieces are merged by surface and transform, never drawn as individual props.
import {BALANCE} from './balance.js';
import {rainGrid,ripples,roofMap,weather,animate,fabricMaterial} from './weather.js';
import * as T from './lib/three.module.min.js';
import { GLTFLoader } from './lib/addons/loaders/GLTFLoader.js';
const PI=Math.PI,TAU=PI*2,C=Math.cos,S=Math.sin,col=x=>new T.Color(x);
const WHITE=0xe0d5be,SAND=0xc8b393,STONE=0xc8ab87,BLUE=0x3f5965,SEA=0x4c6263,
  TEAL=0x3a5658,RED=0x88473a,WOOD=0x996238,BEAM=0x593224,IRON=0x30292b,DARK=0x302422;
const cube=new T.BoxGeometry(1,1,1);
let kit;
function loadModules(){
  return kit ||= (async()=>{
    const names=['white','ochre','paving','white-n','ochre-n','paving-n','horizon','squall',
      'flaked','flaked-n','patina','woodgrain','woodgrain-n','grime','shutter','periwinkle'];
    const [gltf,...tex]=await Promise.all([
      new GLTFLoader().loadAsync(new URL('./assets/kasbah.glb',import.meta.url).href),
      ...names.map(id=>new T.TextureLoader().loadAsync(new URL('./assets/'+id+'.webp',import.meta.url).href))
    ]);
    const modules={};
    for(const node of gltf.scene.children){
      const parts=modules[node.name]=[];
      node.traverse(obj=>{if(obj.isMesh)parts.push(obj)});
    }
    const maps={};
    names.forEach((name,i)=>{
      const t=tex[i];t.wrapS=T.RepeatWrapping;
      if(name!=='horizon'&&name!=='squall')t.wrapT=T.RepeatWrapping;
      t.anisotropy=name==='paving'?8:4;maps[name]=t;
    });
    maps.periwinkle.colorSpace=maps.horizon.colorSpace=maps.squall.colorSpace=T.SRGBColorSpace;
    return {maps,modules};
  })();
}
function sheet(w,h=w) {
  const el=document.createElement('canvas');
  el.width=w;el.height=h;return el.getContext('2d');
}
function batch(){return {p:[],n:[],c:[],u:[],i:[],boxes:[]}}
function put(batch,geo,paint,x,y,z,w=1,h=1,d=1,angle=0) {
  const {position:p,normal:n}=geo.attributes;
  const cos=C(angle),sin=S(angle),start=batch.p.length/3, index=geo.index.array;
  if(geo===cube)batch.boxes.push(start,w,h,d);
  for(let i=0;i<p.count;i++) {
    const a=p.getX(i)*w,b=p.getY(i)*h,c=p.getZ(i)*d;
    batch.p.push(x+a*cos+c*sin,y+b,z-a*sin+c*cos);
    const nx=n.getX(i)/w,ny=n.getY(i)/h,nz=n.getZ(i)/d, len=1/Math.sqrt(nx*nx+ny*ny+nz*nz);
    batch.n.push((nx*cos+nz*sin)*len,ny*len,(-nx*sin+nz*cos)*len);
    batch.c.push(paint.r,paint.g,paint.b);
  }
  for(let i=0;i<index.length;i++)batch.i.push(start+index[i]);
}
function finish(group,b,material,cast=true,receive=true) {
  if(!b.p.length)return;
  const geo=new T.BufferGeometry();
  for(const [key,name,size] of [['p','position',3],['n','normal',3],['c','color',3],['u','uv',2]]) {
    if(b[key].length) geo.setAttribute(name,new T.Float32BufferAttribute(b[key],size));
    b[key].length=0;
  }
  geo.setIndex(b.i);b.i.length=0;
  if(material.userData.edgeFinish)edgeDistances(geo,b.boxes);
  b.boxes.length=0;
  const mesh=new T.Mesh(geo,material);mesh.castShadow=cast;mesh.receiveShadow=receive;
  group.add(mesh);return mesh;
}
function quad(b,a,q,r,s,tint,back=false){
  const k=b.p.length/3,t=col(tint);
  const ax=q[0]-a[0],ay=q[1]-a[1],az=q[2]-a[2],bx=s[0]-a[0],by=s[1]-a[1],bz=s[2]-a[2];
  const nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;
  const n=1/(Math.sqrt(nx*nx+ny*ny+nz*nz)||1);
  b.p.push(...a,...q,...r,...s);
  for(let i=0;i<4;i++){b.c.push(t.r,t.g,t.b);b.n.push(nx*n,ny*n,nz*n)}
  b.i.push(k,k+1,k+2,k,k+2,k+3);
  if(back)quad(b,a,s,r,q,tint);
}
function box(b,x,y,z,w,h,d,c,a=0){put(b,cube,col(c),x,y,z,w,h,d,a)}
function rod(b,p,q,r,tint){
  const P=new T.Vector3(...p),Q=new T.Vector3(...q),n=Q.clone().sub(P).normalize();
  const a=new T.Vector3(n.z,0,-n.x);
  if(a.lengthSq()<.001)a.set(1,0,0);
  a.normalize().multiplyScalar(r*.5);
  const c=n.clone().cross(a).normalize().multiplyScalar(r*.5);
  const corners=[a.clone().add(c),a.clone().sub(c),a.clone().add(c).negate(),c.clone().sub(a)];
  for(let i=0;i<4;i++){
    const u=corners[i],v=corners[(i+1)%4];
    quad(b,P.clone().add(u).toArray(),Q.clone().add(u).toArray(),Q.clone().add(v).toArray(),P.clone().add(v).toArray(),tint);
  }
}
// Split large decorations into city blocks without duplicating attributes.
// Each block has a local index buffer and a tight frustum test. The walls,
// silhouettes, silhouettes' shadows and gameplay objects stay available
// even when the small details are beyond the view distance.
function sectors(group){
  const blocks=[];
  const point=new T.Vector3();
  for(const mesh of group.children.slice()){
    const source=mesh.geometry,indices=source?.index?.array;
    if(!indices||indices.length<69000||!mesh.frustumCulled)continue;
    const pos=source.attributes.position;
    const tiles=new Map();
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i],b=indices[i+1],c=indices[i+2];
      const x=Math.floor(pos.getX(a)/23),z=Math.floor(pos.getZ(a)/23);
      const key=x+z*16;
      let tile=tiles.get(key);
      if(!tile){
        tile={triangles:[],bounds:new T.Box3()};
        tiles.set(key,tile);
      }
      tile.triangles.push(a,b,c);
      const box=tile.bounds;
      box.expandByPoint(point.fromBufferAttribute(pos,a));
      box.expandByPoint(point.fromBufferAttribute(pos,b));
      box.expandByPoint(point.fromBufferAttribute(pos,c));
    }
    for(const {triangles,bounds} of tiles.values()){
      const geo=new T.BufferGeometry();
      for(const [key,attr] of Object.entries(source.attributes))geo.setAttribute(key,attr);
      geo.setIndex(triangles);
      geo.boundingBox=bounds.expandByScalar(.49);
      geo.boundingSphere=bounds.getBoundingSphere(new T.Sphere());
      const sector=new T.Mesh(geo,mesh.material);
      sector.customDepthMaterial=mesh.customDepthMaterial;
      sector.castShadow=mesh.castShadow;sector.receiveShadow=mesh.receiveShadow;
      sector.userData.ignoreHits=mesh.userData.ignoreHits;
      group.add(sector);
      blocks.push(sector);
    }
    mesh.removeFromParent();
    source.dispose();
  }
  return (camera,high)=>{
    if(!camera)return;
    const x=camera.position.x,z=camera.position.z;
    for(const mesh of blocks){
      const {min,max}=mesh.geometry.boundingBox;
      const dx=Math.max(0,min.x-x,x-max.x),dz=Math.max(0,min.z-z,z-max.z);
      mesh.visible=dx*dx+dz*dz<(high?56*56:44*44);
    }
  };
}

function terrain(map){
  const c=sheet(2048),ambient=sheet(1024);
  const scale=2048/96;
  c.scale(scale,scale);c.translate(48,48);
  ambient.fillStyle='#fffdff';ambient.fillRect(0,0,1024,1024);
  ambient.scale(scale*.5,scale*.5);ambient.translate(48,48);
  for(const {x,z,w,d,h} of map.blocks){
    ambient.fillStyle='rgba(12,18,28,.125)';
    for(let i=1;i<=9;i++){
      const gap=.014*i*i*Math.min(1.65,h*.376);
      ambient.beginPath();ambient.roundRect(x-w*.5-gap,z-d*.5-gap,w+gap*2,d+gap*2,gap);
      ambient.fill();
    }
  }
  for(const a of map.archways||[]) {
    ambient.fillStyle=a.covered?'#7d7b78':'#c4c3bf';
    ambient.fillRect(a.x-a.w/2,a.z-a.d/2,a.w,a.d);
  }
  const glyph=(x,y,n,s)=>{
    c.save();c.translate(x,y);c.scale(1/scale,1/scale);
    c.font=Math.round(scale*s)+'px Brand,Arial';c.textBaseline='middle';c.textAlign='center';c.fillText(n,0,0);
    c.restore();
  };
  if(map.site){
    const {x,z,r}=map.site;c.strokeStyle='#e8552f';c.fillStyle='#d54d29';c.lineWidth=.21;
    c.beginPath();c.arc(x,z,r-.106,0,TAU);c.stroke();
    c.setLineDash([.54,.22]);c.lineWidth=.085;c.beginPath();c.arc(x,z,r-.412,0,TAU);c.stroke();
    glyph(x,z+.20,'A',5.04);
  }else if(map.dm){
    c.save();c.translate(-.76,-.94);
    c.strokeStyle='#bd9a57';c.fillStyle='#dbc597';c.lineWidth=.09;
    for(const r of [3.71,4.07,5.26]){
      c.beginPath();c.arc(0,0,r,0,TAU);c.stroke();
    }
    for(let i=0;i<32;i++){
      c.rotate(PI/16);
      c.fillRect(-.04,3.717,.08,i%4?.18:.47);
      if(i%4===0){
        c.beginPath();c.moveTo(-.269,4.13);c.lineTo(0,5.168);c.lineTo(.269,4.13);c.lineTo(0,4.31);c.fill();
      }
    }
    c.restore();
    // Remnants of painted quay lines parallel to the seawall.
    c.strokeStyle='#e2c481';c.lineWidth=.133;c.setLineDash([1.13,.37]);
    c.beginPath();c.moveTo(36.8,-39);c.lineTo(36.8,39);c.stroke();
    c.setLineDash([]);
    for(let i=-38;i<=37;i+=12)glyph(36.4,i,String(30+i+40),.94);
  }else{
    c.strokeStyle='#fff4c4';c.fillStyle='#fff4c4';c.lineWidth=.13;
    for(const [i,[x,z]] of map.defend.entries()){
      c.beginPath();c.arc(x,z,.88,0,TAU);c.stroke();glyph(x,z+1.84,'0'+(i+1),1.25);
      c.fillRect(x-1.985,-11,.066,16.54);
      for(let j=0;j<16;j++)c.fillRect(x-1.985,-10+j,.34,.075);
    }
    c.fillRect(1.985+4,-11,.066,16.54);c.fillRect(-6,5.49,12,.128);
  }
  const marks=new T.CanvasTexture(c.canvas),ao=new T.CanvasTexture(ambient.canvas);
  marks.flipY=ao.flipY=false;marks.colorSpace=T.SRGBColorSpace;marks.anisotropy=4;
  // Preproject major shadows in the lightweight renderer, without a depth pass.
  const projected=sheet(1024);
  projected.fillStyle='#fff';projected.fillRect(0,0,1024,1024);
  projected.scale(scale*.5,scale*.5);projected.translate(48,48);projected.fillStyle='#000';
  for(const {x,z,w,d,h} of [...map.blocks,...map.archways]){
    const x0=x-w/2,x1=x+w/2,y0=z-d/2,y1=z+d/2,dx=1.989*h,dz=.86*h;
    projected.beginPath();
    for(const [u,v] of [[x1,y1],[x0,y1],[x0-dx,y1-dz],[x0-dx,y0-dz],[x1-dx,y0-dz],[x1,y0]])projected.lineTo(u,v);
    projected.closePath();projected.fill();
  }
  const shade=new T.CanvasTexture(projected.canvas);shade.flipY=false;
  return {marks,ao,shade};
}

// The two photographic skies share a sun azimuth. The warmer layer comes
// through the thinner parts of the approaching cloud bank.
function skies(group,maps,clock,detail){
  const shader=new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:{stormTime:clock,qualityTier:detail,pano:{value:maps.horizon},bank:{value:maps.squall}},
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
        gl_Position.z=gl_Position.w;
      }`,
    fragmentShader:`
      varying vec3 ray;
      uniform sampler2D pano,bank;
      uniform float stormTime,qualityTier;
      void main(){
        vec3 dir=normalize(ray);
        float longitude=atan(dir.z,dir.x)*.15915494;
        float altitude=max(0.,asin(dir.y))*.31830989;
        float cloudMotion=.032*sin(stormTime*.015)*qualityTier;
        vec3 cold=texture2D(bank,vec2(longitude+.347+cloudMotion,.559+altitude*.856)).rgb;
        vec3 low=texture2D(pano,vec2(longitude+.552,.509+altitude*.81)).rgb;
        vec3 sun=normalize(vec3(.919,.462,.397));
        float nearSun=max(.0,dot(dir,sun));
        float rim=pow(nearSun,6.);
        float glare=pow(nearSun,126.);
        float f=dot(cold,vec3(.23,.64,.13));
        vec3 storm=vec3(.026,.05,.083)*(.18+f*3.48)+cold*cold*vec3(.185,.204,.221);
        vec3 peach=low*vec3(1.19,.729,.40)+vec3(.31,.089,.014)*f;
        vec3 c=mix(storm,peach,clamp(.05+.76*rim-.16*altitude,.0,.93));
        c+=vec3(2.42,1.15,.42)*glare*max(.1,2.1*f-.38);
        c+=vec3(1.51,.49,.11)*rim*pow(f,4.);
        float mist=1.-smoothstep(-.01,.19,dir.y);
        c=mix(c,vec3(.349,.332,.295)+rim*vec3(.52,.177,.034),mist*.69);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(new T.SphereGeometry(1,24,16),shader);
  mesh.frustumCulled=false;mesh.renderOrder=2;mesh.userData.ignoreHits=true;
  group.add(mesh);
}

// One trilinear lookup replaces many lights on the walls and market stalls.
// The volume stores a square-root encoding, with four samples per vertical metre.
function lightField(lamps){
  const n=256,h=32,step=96/n,data=new Uint8Array(n*n*h);
  for(const [x,y,z,flux,r] of lamps){
    const c=(v)=>Math.max(0,Math.min(n,Math.floor((v+48)/step)));
    const lo=c(x-r),hi=c(x+r),depth=c(z+r);
    for(let k=c(z-r);k<depth;k++){
      const dz=(k+.5)*step-48-z;
      for(let j=Math.max(0,Math.floor((y-r)*4));j<Math.min(h,Math.ceil((y+r)*4));j++){
        const dy=(j+.5)*.25-y,d=dy*dy+dz*dz;
        if(d>r*r)continue;
        const base=(k*h+j)*n;
        for(let i=lo;i<hi;i++){
          const dx=(i+.5)*step-48-x;
          const d2=dx*dx+d;
          if(d2>=r*r)continue;
          const k=1.-d2/(r*r),a=flux*k*k/(d2+.19);
          const old=data[base+i];
          data[base+i]=Math.min(255,Math.round(Math.sqrt(old*old+a*21100)));
        }
      }
    }
  }
  const vol=new T.Data3DTexture(data,n,h,n);
  vol.format=T.RedFormat;vol.type=T.UnsignedByteType;
  vol.minFilter=vol.magFilter=T.LinearFilter;
  vol.unpackAlignment=1;vol.needsUpdate=true;
  return vol;
}

// Only the static city is drawn into the wet pavement. The projective matrix
// allows reuse of the reflection through small camera changes.
function reflectionPass(scene,group,floor,shared){
  const camera=new T.PerspectiveCamera();
  const target=new T.WebGLRenderTarget(384,216,{depthBuffer:true});
  target.texture.colorSpace=T.SRGBColorSpace;
  target.texture.generateMipmaps=true;
  target.texture.minFilter=T.LinearMipmapLinearFilter;
  shared.image.value=target.texture;
  let age=2,clock=0,previousYaw=0,previousPitch=0;
  let last=new T.Vector3(),current=false;
  const layer=21;
  group.traverse(o=>{if(o!==floor&&o!==group.userData.water)o.layers.enable(layer)});
  camera.layers.set(layer);
  function reflect(r,c){
    if(!r.setRenderTarget||!r.getRenderTarget)return;
    const dx=Math.abs(c.rotation.y-previousYaw)+Math.abs(c.rotation.x-previousPitch);
    const step=last.distanceToSquared(c.position);
    age=0;
    shared.fade.value=current?Math.min(1,shared.fade.value+.12):1;
    if(current&&clock<.20&&dx<.038&&step<.038)return;
    if(current&&clock<.048&&dx<.139&&step<.19)return;
    previousYaw=c.rotation.y;previousPitch=c.rotation.x;last.copy(c.position);
    camera.position.copy(c.position);camera.position.y*=-1;
    camera.rotation.set(-c.rotation.x,c.rotation.y,-c.rotation.z,'YXZ');
    camera.fov=Math.min(110,c.fov*1.16);
    camera.aspect=c.aspect;camera.near=c.near;camera.far=c.far;
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    shared.projection.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const previous=r.getRenderTarget(),shadows=r.shadowMap.autoUpdate;
    if(current)r.shadowMap.autoUpdate=false;
    try{
      r.setRenderTarget(target);r.clear();r.render(scene,camera);
    }finally{
      r.setRenderTarget(previous);r.shadowMap.autoUpdate=shadows;
    }
    clock=0;current=true;
  }
  return {
    reflect,
    update(dt){clock+=dt;age+=dt;if(age>.23)shared.fade.value=Math.max(0,shared.fade.value-dt*3.6)},
    dispose(){target.dispose()}
  };
}

function surface(kind,maps,baked,detail) {
  const timber=kind==='cedar'||kind==='cedarX';
  const type=timber?'woodgrain':kind==='detail'?'ochre':kind;
  const mat=new T.MeshLambertMaterial({vertexColors:true});
  mat.userData.edgeFinish=true;
  mat.customProgramCacheKey=()=>kind;
  mat.onBeforeCompile=shader=>{
    const uniforms={tile:maps[type],relief:maps[type+'-n'],stain:maps.grime,blemish:maps.patina,
      spall:maps.flaked,spallNormal:maps['flaked-n'],fresco:baked.marks,
      occlusion:baked.ao,projected:baked.shade,lanternVolume:baked.lamps};
    for(const [name,value] of Object.entries(uniforms))shader.uniforms[name]={value};
    shader.uniforms.qualityTier=detail;
    shader.uniforms.stormTime=baked.clock;
    shader.uniforms.rooftops={value:baked.roofs};
    shader.uniforms.stormSky={value:maps.squall};
    shader.uniforms.reflectedCity=baked.image;
    shader.uniforms.reflectStrength=baked.fade;
    shader.uniforms.reflectedVP=baked.projection;
    shader.vertexShader='varying vec3 cityPos,axisU,axisV;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
      cityPos=position;
      vec3 n=abs(normal);
      bool roof=n.y>max(n.x,n.z);
      axisU=roof?vec3(1.,0.,0.):n.x>n.z?vec3(0.,0.,-sign(normal.x)):vec3(sign(normal.z),0.,0.);
      axisV=roof?vec3(0.,0.,-sign(normal.y)):vec3(0.,1.,0.);`);
    const uv=type==='white'?'.343':type==='paving'?'.333':timber?'.484':kind==='detail'?'.76':'.311';
    const bias=type==='ochre'?'.575':timber?'.488':'.532';
    const gain=kind==='detail'?'.46':type==='white'?'1.57':type==='paving'?'1.04':timber?'.65':'1.38';
    const average=type==='ochre'?'vec3(.774,.648,.501)':type==='white'?'vec3(.701,.643,.565)':timber?'vec3(.417,.383,.341)':'vec3(.53,.484,.433)';
    shader.fragmentShader=`
      varying vec3 cityPos,axisU,axisV;
      uniform sampler2D tile, relief, stain, blemish, spall, spallNormal, fresco, occlusion, projected, reflectedCity;
      uniform highp sampler3D lanternVolume;
      uniform float qualityTier,reflectStrength;
      uniform mat4 reflectedVP;
      uniform sampler2D stormSky;
      ${rainGrid}
      ${kind==='paving'?ripples:''}
    `+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
      vec2 uvCity=vec2(dot(cityPos,axisU),dot(cityPos,axisV))*`+uv+`;
      `+(kind==='cedarX'?'uvCity=uvCity.yx;':'')+`
      vec3 base=texture2D(tile,uvCity).rgb;
      vec3 ratios=base/`+average+`;
      vec3 bump=texture2D(relief,uvCity).xyz;
      vec2 slope=(bump.xy-`+bias+`)*`+gain+`*(1.12+qualityTier*.88);
      vec2 town=cityPos.xz/96.+.5;
      float groundAO=texture2D(occlusion,town).r;
      float grit=texture2D(stain,uvCity*.606+.38).g;
      float weathering=clamp(grit*1.94,.34,1.45);
      float wash=texture2D(blemish,uvCity*.42+.226).g;
      float rain=1.-smoothstep(.341,.581,wash);
      vec3 viewDir=normalize(vViewPosition);
      vec3 cityRefl=vec3(.0);
      float citySpec=.003;
      float occl=1.;
      vec3 localPos=cityPos*vec3(1./96.,1./8.,1./96.)+vec3(.5,0.,.5);
      float localPower=texture(lanternVolume,localPos).r;
      localPower*=localPower*3.01;
      float brightness=dot(diffuseColor.rgb,vec3(.24,.67,.09));
      diffuseColor.rgb=mix(vec3(brightness),diffuseColor.rgb,.711);
      `+(kind==='paving'?`
      vec4 paint=texture2D(fresco,town);
      float pore=smoothstep(.288,.49,base.r);
      float sunAmount=max(qualityTier,texture2D(projected,town).r);
      vec3 fakeShadow=mix(vec3(.154,.264,.441),vec3(1.),sunAmount);
      float wet=1.-smoothstep(.441,.557,grit*.54+wash*.38+base.g*.08);
      wet*=.48+.52*pore;
      float puddle=smoothstep(.42,.968,wet);
      float ridges=clamp(1.-length(slope)*1.6,.02,1.);
      float sheen=wet*(.166+.834*ridges);
      vec3 pavers=mix(diffuseColor.rgb,vec3(.32,.276,.23),rain*.46);
      float stencil=paint.a*clamp(base.r*3.-.57,0.,1.)*clamp(weathering*1.39-.278,0.,1.);
      diffuseColor.rgb=mix(pavers,paint.rgb,stencil)*ratios*ratios*groundAO*fakeShadow;
      diffuseColor.rgb*=mix(.80,.31,wet*.831+rain*.169);
      citySpec=.04+.48*sheen;
      float grazing=pow(max(.0,1.-dot(viewDir,normal)),3.);
      if(qualityTier>.5){
        float distToEye=length(vViewPosition);
        if(distToEye<13.&&wet>.114&&shelter(cityPos.xz)<.05){
          vec3 ring=wavefront(cityPos.xz,distToEye);
          float surface=mix(.17,1.,puddle)*(1.-smoothstep(6.1,13.,distToEye));
          slope+=ring.xy*.345*surface;
          cityRefl+=ring.z*surface*vec3(.118,.133,.141);
        }
      }
      vec4 mirror=reflectedVP*vec4(cityPos,1.);
      vec2 uv=mirror.xy/max(.001,mirror.w)*.5+.5;
      vec2 dist=abs(uv-.5);
      float visibility=(1.-smoothstep(.42,.5,max(dist.x,dist.y)))*reflectStrength;
      if(visibility>.001){
        vec2 rough=slope*.106*(1.25-.8*puddle);
        vec3 reflection=textureLod(reflectedCity,clamp(uv+rough,.002,.998),1.81-puddle*1.55).rgb;
        cityRefl+=reflection*visibility*sheen*(.41+grazing*.64)*(1.-stencil*.73);
      }
      cityRefl+=sheen*(1.-visibility)*(.1+grazing*.50)*vec3(.15,.202,.269)*groundAO;
      `:timber?`
      float peeling=texture2D(blemish,uvCity*vec2(2.31,.94)+.423).r;
      float chip=1.-smoothstep(.28,.435,peeling*.617+base.r*.383);
      vec3 cedar=vec3(.224,.119,.064);
      diffuseColor.rgb=mix(diffuseColor.rgb,cedar,chip*.692)*ratios*ratios;
      diffuseColor.rgb*=mix(.46,.933,smoothstep(.0,.64,cityPos.y))*(.51+.445*weathering);
      citySpec=.034+.064*rain;
      `:kind==='detail'?`
      diffuseColor.rgb*=mix(vec3(1.),ratios*ratios,1.17)*mix(.44,.94,smoothstep(.01,.6,cityPos.y));
      diffuseColor.rgb*=mix(.55,1.,smoothstep(.18,.552,wash));
      citySpec=.032;
      `:`
      vec2 uvWear=uvCity*.733+vec2(.11,.197);
      vec3 flake=texture2D(spall,uvWear).rgb;
      float streak=texture2D(blemish,uvCity*vec2(2.8,.29)).g;
      float erode=1.-smoothstep(.255,.552,flake.g*.73+wash*.27);
      float foot=1.-smoothstep(.02,.287+max(.0,1.2-weathering)*2.09,cityPos.y);
      float dirt=clamp((.55-streak)*2.17,.0,.52)*(.46+rain*.68);
      float chips=clamp(erode*(.75+foot*.61)+foot*.16,.0,1.);
      slope+=chips*(texture2D(spallNormal,uvWear).xy-.493)*3.;
      vec3 plaster=diffuseColor.rgb*ratios*ratios;
      vec3 exposed=flake*flake*vec3(1.27,1.37,1.63);
      diffuseColor.rgb=mix(plaster,exposed,chips*.782)*mix(.412,1.,smoothstep(.132,.532,wash));
      diffuseColor.rgb*=clamp((1.-dirt)*mix(.72+.28*weathering,.64,foot),.37,1.1);
      float ledge=1.-smoothstep(.0,.24,abs(mod(cityPos.y+.382,2.84)-.21));
      occl=mix(.66,1.,groundAO)*mix(1.,.844,ledge);
      occl=mix(occl,1.,smoothstep(1.9,5.24,cityPos.y));
      citySpec=.007+.042*rain;
      `)+`
      `+(kind==='detail'?'':`
      if(qualityTier>.5){
        float rangeFade=1.-smoothstep(1.47,6.12,length(vViewPosition));
        if(rangeFade>.0){
          // A separate, non-aligned scale keeps pores and grain readable at arm's length.
          vec2 uvMicro=uvCity*mat2(6.18,1.71,-1.71,6.18);
          vec3 reliefFine=texture2D(relief,uvMicro).rgb;
          float pores=texture2D(stain,uvMicro*.47).g;
          slope+=(reliefFine.xy-`+bias+`)*.48*rangeFade;
          diffuseColor.rgb*=1.+clamp((pores-.49)*.693,-.18,.18)*rangeFade;
        }
      }`)+`
      `+(kind==='white'||kind==='ochre'?`
      if(qualityTier>.5&&length(vViewPosition)<5.4&&abs(axisV.y)>.6){
        // Water follows narrow channels in the stucco. A second slower
        // signal breaks the trails into drops and pins them to the surface.
        vec2 gutter=uvCity*vec2(4.611,.312);
        float stream=texture2D(stain,gutter+vec2(.124,stormTime*.087)).g;
        float path=texture2D(blemish,gutter*vec2(1.672,.631)).g;
        float runner=smoothstep(.479,.614,stream)*smoothstep(.497,.611,path);
        runner*=1.-smoothstep(2.4,5.4,length(vViewPosition));
        runner*=smoothstep(.287,.562,wash);
        float channel=smoothstep(.494,.59,stream);
        slope.x+=runner*(channel-.51)*.379;
        slope.y+=runner*.071;
        rain=max(rain,runner);
        citySpec+=runner*.125;
        diffuseColor.rgb*=1.-runner*.162;
      }`:'')+`
      normal=normalize(normal+mat3(viewMatrix)*(axisU*slope.x+axisV*slope.y));
      `+(kind==='detail'||kind==='paving'?'':`
      if(qualityTier>.5&&length(vViewPosition)<17.){
        // Wet plaster picks up blurred nearby architecture and lamp colours.
        // Querying two points along the reflection vector avoids a cube render.
        vec3 R=normalize(reflect(-viewDir,normal)*mat3(viewMatrix));
        vec3 sky=textureLod(stormSky,vec2(atan(R.z,R.x)*.159+.344,.581+.222*R.y),3.14).rgb;
        vec3 overcast=mix(vec3(.147,.164,.19),sky*vec3(.33,.406,.547),smoothstep(.0,.44,R.y));
        float highlight=pow(max(0.,dot(R,normalize(vec3(.919,.462,.397)))),9.);
        overcast+=highlight*vec3(.79,.361,.112);
        vec3 city=mix(vec3(.014,.019,.027),overcast,smoothstep(-.34,.067,R.y));
        for(int i=1;i>=0;i--){
          vec3 probe=cityPos+R*(i==0?2.36:7.91);
          vec4 wall=textureLod(rooftops,probe.xz/96.+.5,.0);
          float cover=step(.02,wall.r)*(1.-smoothstep(-.41,.84,probe.y-wall.r*16.));
          city=mix(city,wall.gba*vec3(.107,.124,.159),cover);
        }
        float glow=texture(lanternVolume,(cityPos+R*.784)*vec3(1./96.,1./8.,1./96.)+vec3(.5,0.,.5)).r;
        city+=glow*glow*vec3(1.42,.51,.139);
        float glancing=pow(max(0.,1.-dot(viewDir,normal)),3.);
        float film=(.014+.103*rain+.149*glancing)*(.25+.75*smoothstep(.33,.66,grit));
        cityRefl+=city*film*(1.-smoothstep(10.,17.,length(vViewPosition)));
      }`)+`

    `).replace('#include <opaque_fragment>',`
      vec3 sunRay=mat3(viewMatrix)*normalize(vec3(.919,.462,.397));
      vec3 halfVector=normalize(sunRay+viewDir);
      float spec=pow(clamp(dot(normal,halfVector),.0,1.),44.);
      vec3 energy=reflectedLight.directDiffuse/max(diffuseColor.rgb,vec3(.012));
      outgoingLight*=occl;
      outgoingLight+=cityRefl+citySpec*spec*energy*(qualityTier>.5?.34:2.35);
      outgoingLight+=localPower*diffuseColor.rgb*vec3(1.,.394,.114);
      #include <opaque_fragment>
    `);
    finishEdges(shader,{
      tier:'qualityTier',radius:timber?'.008':kind==='detail'?'.006':'.019',
      height:kind==='paving'?'.0038*base.g*(1.-puddle)':'.0012*(grit+base.g)',
      metal:'0.',roughness:kind==='paving'?'.67-.39*sheen+.09*(wash-.47)':'.75-.27*rain+.19*(wash-.51)',
      sun:'vec3(.919,.462,.397)',wear:timber?'.36*wash':'.47*grit'
    });
  };
  return mat;
}

function signage(random,maps,dm) {
  const g=sheet(2048),pages={};
  let index=0;
  const ivory='#ddd3be',sand='#c69a68',blue='#2d505e',red='#d44924',ink='#423531';
  const tile=(key,c)=>{
    g.resetTransform();
    const x=index%4*512,y=Math.floor(index/4)*256;
    pages[key]=[x/2048,1-(y+256)/2048];
    g.translate(x,y);
    if(c){g.fillStyle=c;g.fillRect(0,0,512,256);}
    index++;
  };
  function text(str,x,y,size,fill=ivory,max=490,font='Brand, Arial'){
    g.fillStyle=fill;g.font=size+'px '+font;g.textAlign='center';g.textBaseline='alphabetic';
    const m=g.measureText(str);g.fillText(str,x,y+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)*.5,max);
  }
  function star(x,y,r){
    g.beginPath();
    for(let i=0;i<16;i++){
      const radius=i%2?r*.62:r;
      g.lineTo(x+C(i*PI/8)*radius,y+S(i*PI/8)*radius);
    }
    g.closePath();g.fill();
  }
  function border(c){
    g.strokeStyle=c;g.lineWidth=4;g.strokeRect(9,9,494,238);
    g.strokeRect(17,17,478,222);
    for(const x of [37,475])for(const y of [37,219]){
      g.fillStyle=c;star(x,y,16);
    }
  }
  tile('target');g.save();g.translate(256,0);g.scale(1.76,1);
  text('A',0,128,323,red,206);g.restore();
  for(const s of [-1,1]){
    tile('mark'+s);
    text('A',s===1?138:374,128,302,red,175);
    g.save();if(s===-1){g.translate(512,0);g.scale(-1,1)}
    g.fillStyle=red;g.beginPath();
    for(const [x,y] of [[225,93],[341,93],[341,25],[475,122],[341,224],[341,158],[225,158]])g.lineTo(x,y);
    g.closePath();g.fill();g.restore();
  }
  // Sparse paint losses make the route signs read as worn stencil marks.
  g.save();g.resetTransform();g.globalCompositeOperation='destination-out';
  for(let i=0;i<1784;i++){
    const u=(i*173.23)%1536,v=(i*59.361)%256;
    g.fillStyle='rgba(0,0,0,.92)';g.fillRect(u,v,1.112+S(i*.68)*.83,1.023+C(i*.049)*.82);
  }
  g.restore();
  tile('cassette',ivory);
  text(dm?'AZUR':'KASBAH',256,83,145,blue);
  text('C A S A B L A N C A',256,181,48,ink);
  for(const [id,title,sub,bg] of [
    ['caf','مقهى البحر','CAFÉ  DE  LA  MER','#155976'],
    ['spices','سوق التوابل','MARCHÉ  AUX  ÉPICES','#a2431c'],
    ['hotel',dm?'فندق الأزرق':'دار القصبة',dm?'HÔTEL  AZUR':'MAISON  KASBAH','#0b6666'],
    ['boul','مخبزة','BOULANGERIE','#226775'],
    ['cafe','الشاي والنعناع','THÉ  À  LA  MENTHE','#b66a24'],
    ['gate','باب القصبة','BAB  EL  KASBAH',blue],
    ['range','ميدان الرماية','П О Л И Г О Н',ink],
  ]){
    tile(id,bg);border(sand);
    text(title,256,84,86,ivory,388,"'Noto Kufi Arabic', 'Noto Sans Arabic', Arial, sans-serif");
    text(sub,256,187,57,ivory,423,id==='range'?'Cond, Arial':'Brand, Arial');
  }
  tile('mosaic',ivory);
  for(let i=-1;i<=8;i++)for(let j=-1;j<=4;j++){
    const x=i*64+32,y=j*64+32;
    g.fillStyle=(i+j)%2?blue:'#188174';star(x,y,31);
    g.fillStyle=ivory;star(x,y,18);
    g.fillStyle=blue;star(x,y,10);
    g.fillStyle='#bc7e25';star(x-32,y-32,21);
  }
  for(const c of ['#ad3123','#125370']){
    tile('rug'+(c==='#ad3123'?0:1),c);border(ivory);
    g.fillStyle=sand;
    for(let i=0;i<7;i++){
      const x=59+i*65;
      g.fillRect(x-9,127-9,18,18);
      star(x,67,13);star(x,189,13);
    }
    for(const [j,x] of [127,256,385].entries()){
      g.fillStyle=j%2?'#8f2220':blue;star(x,128,62);
      g.fillStyle=ivory;star(x,128,49);
      g.fillStyle=ink;star(x,128,37);
      g.fillStyle=sand;star(x,128,21);
    }
  }
  tile('slats',ink);
  g.drawImage(maps.shutter.image,0,0,512,256);
  for(let j=0;j<3;j++){
    tile('lane'+j,blue);border(ivory);text('0'+(j+1),256,127,245,ivory,425);
  }
  for(let k=0;k<4;k++){
    tile('crack'+k);
    g.strokeStyle='rgba(60,40,30,.82)';g.lineJoin='round';
    function fissure(x,y,dx,dy,size,steps){
      let dir=1;
      g.lineWidth=size;g.beginPath();
      for(let j=0;j<steps;j++){
        g.moveTo(x,y);dir=-dir;
        x+=dx+dir*random()*16;y+=dy+(random()-.5)*9;
        if(x<6||x>506||y<7||y>248)break;
        g.lineTo(x,y);
        if(random()>.72&&size>1.3){g.stroke();fissure(x,y,dir*random()*7,4,size*.53,12);g.lineWidth=size;g.beginPath();}
      }
      g.stroke();
    }
    fissure(151+random()*183,3,(random()-.5)*7,5,2.4,48);
  }
  tile('poster','#e2c197');
  g.fillStyle='#258386';g.fillRect(18,18,476,155);
  g.fillStyle='#ffd688';g.beginPath();g.arc(240,88,48,0,TAU);g.fill();
  g.fillStyle='#964429';g.beginPath();g.moveTo(18,174);g.lineTo(170,69);g.lineTo(218,109);g.lineTo(296,84);g.lineTo(494,173);g.fill();
  text('M A R O C',256,212,59,ink);
  tile('linen','#eee9db');
  tile('meter','#d1c2a8');
  g.fillStyle=ink;g.fillRect(22,36,468,113);
  text('0 4 8 3 2 7',256,96,98,ivory,428,'Mono,monospace');
  text('N° 273   ·   220V    10A   ·   kWh',256,198,43,ink,459,'Mono,monospace');
  tile('grid','#271e1a');
  for(let i=0;i<3;i++)for(let j=0;j<2;j++){
    const u=87+i*168,v=66+j*124;
    g.fillStyle='#504437';g.fillRect(u-68,v-44,136,88);
    g.strokeStyle='#736757';g.lineWidth=7;g.strokeRect(u-68,v-45,135,90);
    for(let k=0;k<4;k++){
      g.fillStyle=ink;g.fillRect(u-59,v-36+k*19,118,11);
      g.fillStyle='#857869';g.fillRect(u-59,v-24+k*19,118,3);
    }
  }
  if(dm){
    for(const [id,title,sub,bg] of [
      ['marina','ميناء الأزرق','PORT AZUR','#194d56'],
      ['market','سوق الحرير','SOUK DE LA SOIE','#812e27'],
      ['station','محطة الشمال','GARE DU NORD','#2d4260'],
      ['plaza','ساحة النجوم','PLACE DES ASTRES','#634030'],
      ['beacon','منارة','PHARE  •  06','#843d29']
    ]){
      tile(id,bg);border('#cfac64');
      text(title,256,84,86,ivory,388,"'Noto Kufi Arabic', 'Noto Sans Arabic', Arial, sans-serif");
      text(sub,256,181,64,ivory,438);
    }
    tile('clock');
    g.save();g.translate(256,128);g.scale(2,1);
    g.fillStyle='#352920';g.beginPath();g.arc(0,0,125,0,TAU);g.fill();
    g.fillStyle='#ede1af';g.beginPath();g.arc(0,0,111,0,TAU);g.fill();
    g.fillStyle='#37241a';
    for(let i=0;i<60;i++){
      g.rotate(TAU/60);g.fillRect(-1.72,89,3.44,i%5?7:17);
      if(i%5===0)g.fillRect(-4,82,8,17);
    }
    g.rotate(.764);g.fillRect(-3,-93,6,112);g.rotate(-1.511);g.fillRect(-5,-66,10,78);
    g.beginPath();g.arc(0,0,9,0,TAU);g.fill();g.restore();
    if(index>32)throw new Error('Sign atlas overflow');
  }
  const texture=new T.CanvasTexture(g.canvas);
  texture.anisotropy=4;texture.colorSpace=T.SRGBColorSpace;
  return {texture,pages};
}

export async function createPort(scene,map,quality=true) {
  const {maps,modules}=await loadModules();
  const group=new T.Group();scene.add(group);
  const oldFog=scene.fog,oldBg=scene.background;
  scene.background=col(0x536273);
  const dm=!!map.dm;
  scene.fog=new T.FogExp2(dm?0x8895a4:0x949ba2,dm?.0141:.0155);
  const detail={value:quality?1:0},clock={value:0};
  skies(group,maps,clock,detail);
  const sun=new T.DirectionalLight(0xffbc82,3.26);
  sun.position.set(53.3,26.8,23.05).multiplyScalar(dm?1.46:1);
  const reach=dm?55:34;
  Object.assign(sun.shadow.camera,{left:-reach,right:reach,top:reach,bottom:-reach,near:3,far:dm?173:120});
  sun.shadow.camera.updateProjectionMatrix();sun.shadow.mapSize.set(4096,4096);
  sun.shadow.normalBias=dm?.029:.021;sun.shadow.bias=-.00015;sun.shadow.radius=1.2;
  const hemi=new T.HemisphereLight(0xadc9ef,0x93949c,.827);
  group.add(hemi,sun,sun.target);
  const awnings=[],vents=[];
  let seed=127;
  const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  const pick=a=>a[Math.floor(rand()*a.length)];
  const W=map.width*.5,D=map.depth*.5;
  const baked=terrain(map),atlas=signage(rand,maps,dm);
  const bulbs=batch(),lamps=[];
  Object.assign(baked,{clock,image:{value:null},fade:{value:0},projection:{value:new T.Matrix4()}});
  const wall=batch(),brick=batch(),fine=batch(),back=batch(),labels=batch(),ground=batch();
  const matFine=surface('detail',maps,baked,detail);
  const wood=batch(),cargo=batch();
  const cloth=batch(),palms=batch(),boats=batch(),wire=batch(),pendants=batch();
  const clothWeights=[],palmWeights=[],boatOrigins=[],wireWeights=[],pendantWeights=[];
  const floor=surface('paving',maps,baked,detail);
  quad(ground,[-W-3,0,-D-5],[-W-3,0,D+5],[W+.99,0,D+5],[W+.99,0,-D-5],0xa0988d);
  const paving=finish(group,ground,floor,false,true);
  const palette={
    sand:col(SAND),carving:col(WHITE),gold:col(0xc89144),iron:col(IRON),edge:col(0xb19674),
    glass:col(0x213644),shadow:col(0x221d1a),timber:col(0x94613c),wood:col(0xc49366),
    palm:col(0x26301f),young:col(0x636337),leaf:col(0x3f4925),bark:col(0x4c3624),
  };
  function prefab(name,x,y,z,w=1,h=1,d=1,a=0,paint=BLUE,b=fine){
    palette.paint=col(paint);palette.tint=col(paint).multiplyScalar(.56);
    for(const {geometry,material} of modules[name]){
      const timber=['wood','timber','paint','tint'].includes(material.name);
      const frond=name==='Palm'&&material.name!=='bark';
      const dst=frond?palms:timber?name==='Crate'?cargo:wood:b;
      put(dst,geometry,palette[material.name],x,y,z,w,h,d,a);
      if(frond){
        const p=geometry.attributes.position;
        for(let i=0;i<p.count;i++){
          const radius=Math.hypot(p.getX(i)-.59,p.getZ(i));
          palmWeights.push(Math.min(1,radius*radius*.093),0);
        }
      }
    }
    if(fine.i.length>126000)finish(group,fine,matFine);
  }
  function curtain(name,x,y,z,w,h,a,tone=0xffffff){
    const [u,v]=atlas.pages[name];
    const c=col(tone),cols=Math.ceil(w*16),rows=Math.ceil(h*9);
    for(let j=0;j<=rows;j++){
      for(let i=0;i<=cols;i++){
        const s=i/cols,t=j/rows,n=cloth.p.length/3,offset=(s-.5)*w;
        cloth.p.push(x+C(a)*offset,y+(t-.5)*h,z-S(a)*offset);
        cloth.u.push(u+.001+s*.248,v+.001+t*.123);
        cloth.n.push(S(a),0,C(a));cloth.c.push(c.r,c.g,c.b);
        clothWeights.push((1.-t)*Math.min(h,1.),offset+.33*x+.14*z);
        if(i<cols&&j<rows)cloth.i.push(n,n+1,n+1+cols+1,n,n+1+cols+1,n+cols+1);
      }
    }
  }
  function label(name,x,y,z,w,h,a=0){
    if(name.startsWith('rug')&&y>2.8){
      curtain(name,x,y,z,w,h,a);
      return;
    }
    const [u,v]=atlas.pages[name],n=labels.p.length/3;
    for(const [s,t] of [[0,0],[1,0],[1,1],[0,1]]){
      const offset=(s-.5)*w;
      labels.p.push(x+C(a)*offset,y+(t-.5)*h,z-S(a)*offset);
      labels.u.push(u+.001+s*.248,v+.001+t*.123);
      labels.n.push(S(a),0,C(a));
    }
    labels.i.push(n,n+1,n+2,n,n+2,n+3);
  }
  function panel(x,z,a){
    const at=(u,y,v)=>[x+C(a)*u+S(a)*v,y,z-S(a)*u+C(a)*v];
    return {
      at,a,
      box:(u,y,v,w,h,d,c,b=fine)=>box(b,...at(u,y,v),w,h,d,c,a),
      prop:(key,u,y,v,w=1,h=w,d=w,c=BLUE)=>prefab(key,...at(u,y,v),w,h,d,a,c),
      label:(key,u,y,v,w,h)=>label(key,...at(u,y,v),w,h,a),
      line:(p,q,r,c)=>rod(fine,at(...p),at(...q),r,c)
    };
  }
  function overhead(p,u,y,w,depth){
    const l=p.at(u-w*.5,y,0),r=p.at(u+w*.5,y,depth);
    awnings.push({x:(l[0]+r[0])*.5,z:(l[2]+r[2])*.5,
      w:Math.abs(r[0]-l[0]),d:Math.abs(r[2]-l[2]),h:y});
  }
  function canopy(p,u,y,w,depth,tint){
    overhead(p,u,y,w,depth);
    const n=Math.max(7,Math.floor(w*3)|1);
    const v=w/n;
    for(let i=0;i<n;i++){
      const a=u-w/2+i*v,b=a+v,c=i%2?tint:0xe9d7ac;
      const lip=y-depth*.24;
      quad(fine,p.at(a,y,.02),p.at(a,lip,depth),p.at(b,lip,depth),p.at(b,y,.02),c,true);
      const drop=.225+S(i*2.7)*.019;
      curtain('linen',...p.at((a+b)*.5,lip-drop*.5,depth),v+.001,drop,p.a,c);
    }
    p.box(u,y,.06,w+.115,.102,.127,WOOD);
    for(const s of [-1,1]){
      const x=u+s*(w*.5-.07);
      p.line([x,y-.83,.0],[x,y-depth*.24-.049,depth],.049,IRON);
    }
  }
  // Bougainvillea uses its own seed: adding leaves must not rearrange the city.
  const foliage=batch();
  const bud=new T.SphereGeometry(1,4,3);
  let blossomSeed=1793;
  const blossom=()=>((blossomSeed=blossomSeed*48271%2147483647)/2147483647);
  function flowers(p,u,y,v,w,drop,planter=true){
    if(planter){
      p.box(u,y-.117,v,w+.15,.259,.297,0xa4482c,cargo);
      p.box(u,y-.041,v,w+.176,.068,.343,0xb96a4a);
      p.box(u,y-.021,v,w+.108,.045,.268,DARK);
    }

    // Clusters are assembled from scanned periwinkle leaves, each growing
    // outwards along its own stem. A separate seed preserves facade layout.
    function leaflet(x,h,z,t,depth,size,floral=false){
      const a=blossom(), wt=floral?.93:.51;
      const tint=floral?col(.0).setRGB(1.47,.344,.284):col(.0).setRGB(.618,.728,.708);
      tint.multiplyScalar(.743+.581*blossom());
      let [l,b,r,d]=floral?[146,124,271,251]:a<.32?[103,59,190,103]:a<.68?[297,31,387,75]:[280,334,384,391];
      const at=(u,v)=>p.at(x+(C(t)*u+S(t)*v)*size,h+(S(t)*u-C(t)*v)*size,z+size*(u*depth+v*.32));
      quad(foliage,at(0,0),at(0,wt*.5),at(1,wt*.5),at(1,0),tint);
      foliage.u.push(l,512-(b+d)*.5,l,512-d,r,512-d,r,512-(b+d)*.5);
      quad(foliage,at(0,-wt*.5),at(0,0),at(1,0),at(1,-wt*.5),tint);
      foliage.u.push(l,512-b,l,512-(b+d)*.5,r,512-(b+d)*.5,r,512-b);
    }
    const count=Math.floor((dm?3.55:5.1)*w)+2;
    for(let i=0;i<count;i++){
      const n=(i/(count-1)-.5)*w;
      const length=(.37+.73*blossom())*drop;
      let stem=[u+n,y-.032,v-.119];
      const steps=Math.ceil((dm?4:6)*length)+2;
      for(let j=0;j<=steps;j++){
        const s=j/steps;
        const x=u+n+S(i+s*4)*.117,h=y+.105-length*s,z=v+Math.min(.175,s*.86)+C(s*5+i)*.047;
        p.line(stem,[x,h,z],.012,0x53512b);stem=[x,h,z];
        const radius=.138+blossom()*.135;
        for(let l=0;l<5;l++){
          const a=TAU*(l+blossom()*.72)/5;
          leaflet(x,h,z,a,blossom()*.921,radius*(1.-s*.47));
          if(blossom()<.212)leaflet(x+C(a)*radius*.422,h+S(a)*radius*.422,z+.1,a,.24,.059+.045*blossom(),true);
        }
      }
    }
  }
  function balcony(p,u,y,paint,bazaar){
    overhead(p,u,y,2.1,.864);
    p.prop('Balcony',u,y,.065,1,1,1,paint);
    if(rand()<.49){
      const cover=rand()>.5?'rug0':'rug1';
      if(!bazaar)p.label(cover,u,y+.33,.832,1.12,.969);
    }
    if(rand()<.59)p.prop('Urn',u+.76,y,.39,.86,.84,.86,pick([0xa2432c,0xc57850,BLUE]));
  }
  function shop(p,u,w,c,title){
    p.box(u,1.042,.035,w-.19,2.10,.066,DARK);
    p.label('slats',u,1.09,.075,w-.29,2.03);
    for(const s of [-1,1]) {
      p.box(u+s*(w*.5-.106),1.11,.102,.19,2.22,.184,c);
      p.box(u+s*(w*.5-.106),.234,.137,.236,.47,.222,SAND);
    }
    p.box(u,2.47,.111,w,.878,.211,BEAM);
    p.label(title,u,2.47,.223,Math.min(w-.086,2.95),.788);
    canopy(p,u,2.91,w+.06,1.11,c);
    p.box(u,2.556,.921,w*.65,.062,.105,col(0xffd69a).multiplyScalar(2.42),bulbs);
    lamps.push([...p.at(u,2.35,.8),.611,3.861]);
  }
  const hotGlass=col(0xffbb75).multiplyScalar(5.45);
  function lantern(p,x,y){
    p.box(x,y+.048,.033,.146,.31,.069,IRON);
    p.box(x,y+.13,.179,.048,.045,.36,IRON);
    p.line([x,y-.061,.044],[x,y+.127,.221],.028,0x514539);
    p.box(x,y,.328,.186,.271,.175,hotGlass,bulbs);
    lamps.push([...p.at(x,y-.04,.481),.774,3.91]);
    p.box(x,y-.231,.328,.067,.145,.061,IRON);
    p.box(x,y+.209,.328,.131,.066,.131,0x675336);
    p.box(x,y-.209,.328,.109,.04,.109,0x675336);
    p.box(x,y+.231,.328,.067,.145,.061,IRON);
    p.box(x,y+.085,.328,.198,.018,.189,IRON);
    p.box(x,y-.085,.328,.198,.018,.189,IRON);
    for(const s of [-1,1]){
      p.box(x,y+s*.152,.328,.235,.06,.221,IRON);
      p.box(x+s*.092,y,.431,.027,.311,.031,IRON);
      p.box(x+s*.092,y,.244,.019,.306,.026,IRON);
      p.line([x,y+.089,.429],[x+s*.076,y,.429],.008,0x9d7139);
      p.line([x+s*.076,y,.429],[x,y-.089,.429],.008,0x9d7139);
    }
  }
  const solid=(x,y,z)=>map.blocks.some(o=>x>o.x-o.w*.5&&x<o.x+o.w*.5&&z>o.z-o.d*.5&&z<o.z+o.d*.5&&o.h>y);
  function shutter(p,u,y,scale,sy,paint,variation){
    if(variation===0){
      p.box(u,y+.70*sy,.067,1.17*scale,1.514*sy,.115,SAND,brick);
      p.box(u,y+.70*sy,.141,.982*scale,1.31*sy,.083,DARK);
      for(const s of [-1,1]){
        p.box(u+s*.241*scale,y+.70*sy,.184,.441*scale,1.29*sy,.081,paint,wood);
        for(let i=0;i<10;i++)p.box(u+s*.241*scale,y+(.188+i*.115)*sy,.228,.341*scale,.035*sy,.034,paint,wood);
      }
      p.box(u,y+.025,.154,1.347*scale,.107,.342,STONE,brick);
    }else if(variation===1){
      p.box(u,y+.71*sy,.064,1.04*scale,1.437*sy,.112,STONE,brick);
      p.box(u,y+.72*sy,.117,.863*scale,1.246*sy,.034,0x223337);
      for(let j=0;j<7;j++)p.box(u+(j-3)*.131*scale,y+.72*sy,.168,.026,1.305*sy,.033,IRON);
      for(let j=0;j<3;j++)p.box(u,y+(.27+.427*j)*sy,.174,.863*scale,.034,.033,IRON);
      p.box(u,y+.025,.14,1.343*scale,.109,.311,WHITE,brick);
    }else p.prop('Shutter',u,y,.038,scale,sy,.82,paint);
  }

  // Condensation drifts off the warm grates in the rain.
  function grate(p,u,v,width=.683,warm=false){
    p.box(u,.003,v,width,.009,.394,0x291e18);
    for(let i=0;i<11;i++)p.box(u+(i-5)*width*.087,.011,v,width*.036,.013,.356,0x675749);
    for(const s of [-1,1]){
      p.box(u+s*width*.465,.012,v,.031,.01,.346,0x594638);
      p.box(u,.012,v+s*.184,width,.01,.031,0x786355);
    }
    p.box(u,.015,v,width*.892,.015,.022,0x5c4d42);
    if(warm)vents.push([...p.at(u,-.064,v),.611]);
  }
  // Exposed telecom and rainwater pipes on the older corner houses.
  function utilities(p,n,h,boxAt){
    const pipe=0x5c5348;
    p.line([n,.14,.133],[n,h-.29,.133],.089,pipe);
    p.line([n,h-.29,.133],[n,h-.154,.018],.091,pipe);
    p.line([n,.15,.133],[n,.12,.19],.105,IRON);
    const pipeFoot=p.at(n,0,.365);
    if(!solid(pipeFoot[0],.1,pipeFoot[2]))grate(p,n,.365,.494,Math.sin(pipeFoot[0]*2.061+pipeFoot[2])>.013);
    for(let i=.381;i<h-.312;i+=1.289){
      p.box(n,i,.108,.174,.046,.128,IRON);
      p.box(n,i,.172,.12,.039,.037,0x948773);
    }
    const l=n+boxAt*.143,b=1.858;
    p.box(l+boxAt*.099,b,.112,.326,.428,.133,0x615247);
    p.box(l+boxAt*.099,b,.195,.276,.329,.046,0x897a62);
    p.box(l+boxAt*.099,b+.078,.22,.212,.109,.024,0x262528);
    p.label('meter',l+boxAt*.099,b+.078,.234,.188,.089);
    p.box(l+boxAt*.099,b-.042,.223,.201,.017,.024,0x45352b);
    p.box(l+boxAt*.194,b-.095,.223,.041,.046,.026,0x65402c);
    for(const s of [-1,1]){
      p.box(l+boxAt*.099+s*.122,b+.143,.222,.015,.016,.018,IRON);
      p.box(l+boxAt*.099+s*.122,b-.137,.222,.015,.016,.018,IRON);
      p.box(l+boxAt*.099+s*.069,b-.257,.149,.032,.109,.034,0x494138);
    }
    p.box(l+boxAt*.04,b-.097,.233,.021,.036,.027,IRON);
    for(let j=0;j<3;j++){
      const d=j*.056;
      p.line([l+boxAt*d,b+.132,.127],[l+boxAt*d,2.638+d,.127],.019,IRON);
      p.line([l+boxAt*d,2.638+d,.127],[l+boxAt*(.169+d),2.802+d,.136],.019,IRON);
      for(let m=0;m<8;m++){
        const pt=(i)=>[l+boxAt*(.169+d+i*.191),2.802+d-S(i*PI/8)*(.026+.038*j),.136];
        p.line(pt(m),pt(m+1),.019,IRON);
      }
    }
    p.box(l+boxAt*1.781,2.863,.073,.161,.192,.14,pipe);
    p.box(l+boxAt*1.781,2.863,.144,.123,.14,.021,IRON);
  }
  function facade(o,p,length,side,paint,trim){
    const {x,z,h}=o;
    const south=map.site&&o.z+o.d*.5===15&&side===0;
    const entry=south&&o.x===-5.5;
    const bazaar=south&&o.x===5.75;
    const north=map.site&&side===2&&o.z-o.d*.5===-16&&x===-2.2;
    const courtyard=map.site&&o.x===.75&&side===0;
    const siteWall=map.site&&o.x===-5.25&&side===1;
    const floors=Math.max(1,Math.round((h-.15)/2.84));
    const slots=Math.max(1,Math.floor(length/(dm?3.14:2.667)));
    const span=length/slots;
    if(length<1.6)return;
    if(dm&&(Math.abs(p.at(0,1,.6)[0])>W||Math.abs(p.at(0,1,.6)[2])>D))return;
    const accent=paint===WHITE||paint===0xece7d7||rand()<.31;
    if(accent){
      p.box(0,.398,.018,length-.022,.803,.047,trim,wall);
      p.box(0,.856,.026,length-.025,.05,.058,trim);
    }
    const sign=pick(['caf','spices','hotel','boul','cafe']);
    for(let i=0;i<slots;i++){
      const u=(i-(slots-1)*.5)*span;
      const free=(y,v=.41)=>!solid(...p.at(u,y,v));
      if(free(1.63)){
        const awning=(dm&&o.z===27&&side===0&&i===1)||(bazaar&&i===1)||(x<-10&&rand()<.37&&length>3.1&&!south);
        const dir=entry&&i===1||courtyard&&i===0||north&&i===0||siteWall&&i===1;
        if(dir){
          const marker=entry||courtyard?'mark1':north?'mark-1':'target';
          p.label(marker,entry?u-.188:u,1.67,.08,Math.min(span-.17,marker==='target'?1.77:1.946),1.319);
        }else if(awning&&span>2.36&&free(2.4,1.31)){
          shop(p,u,Math.min(span-.29,3.54),bazaar?RED:pick([BLUE,TEAL,RED]),bazaar?'caf':sign);
        }else if((i===0&&rand()<.57)||entry||bazaar){
          const scale=Math.min(1.035,span/2.36);
          p.prop('Door',u,.012,.044,scale,1,1,entry?BLUE:trim);
          if(span>2.82)lantern(p,u+(rand()>.5?-1:1)*1.163,2.19);
          if(rand()<.38)p.label('mosaic',u,2.82,.06,2*scale,.212);
        }else{
          if(span>1.91)shutter(p,u,1.05,.97,1,trim,Math.abs((x*13+z*4.3+i*8.14+side*3.48)|0)%3);
          if(span>2.59&&rand()<.36)p.label('poster',u+span*.387,1.18,.074,.46,.64);
        }
        if(rand()<.55&&i===0&&!dir)p.label('crack'+Math.floor(rand()*4),u+span*.31,1.53,.054,span*.28,1.08);
        if((entry||bazaar)&&i===0)p.label('crack2',u-1.14,2.19,.06,.86,1.09);
      }
      for(let j=1;j<floors;j++){
        const y=3.12+(j-1)*2.77;
        const inArcade=dm&&map.archways.some(a=>a.covered&&Math.abs(a.x-p.at(u,y,.5)[0])<a.w*.5&&Math.abs(a.z-p.at(u,y,.5)[2])<a.d*.5)||map.site&&j===1&&((x===-5.5&&side===1)||(x===5.75&&side===3));
        if(!free(y+.85)||inArcade)continue;
        const hasBalcony=span>2.33&&((entry&&i===1)||(bazaar&&i===0&&j===1)||rand()<(dm?.159:.235))&&free(y+.22,.801);
        const hasWindow=span>1.64&&rand()<.86;
        if(hasBalcony||hasWindow||south){
          const variant=hasBalcony?3:entry?0:bazaar?1:Math.abs((x*13+z*3.82+i*7.37+j*4.2+side)|0)%4;
          shutter(p,u,y+(hasBalcony?.142:.58),Math.min(1,span/2.1),hasBalcony?1.31:1,trim,variant);
          if(hasBalcony){
            balcony(p,u,y,trim,bazaar);
            if(entry)flowers(p,u-.204,y+1.013,.775,1.422,.73);
            else if(bazaar)p.label('rug0',u,y+.339,.836,1.219,.91);
            else if(blossom()<.42)flowers(p,u+.157,y+.844,.695,1.213,.835);
          }
          else if(j===1&&rand()<.22&&span>=2.19)canopy(p,u,y+2.19,1.95,.58,trim);
        }else{
          for(const s of [-1,0,1])p.box(u+s*.317,y+1.286,.035,.15,.46,.06,DARK);
        }
        if(rand()<.55)p.label('crack'+Math.floor(rand()*4),u-.751,y+.789,.056,.682,.94);
        if(!hasBalcony&&hasWindow&&j===1&&blossom()<.31)flowers(p,u,y+.607,.21,.89,.534);
      }
    }
    if(floors>1){
      p.box(0,2.988,.065,length-.052,.113,.132,SAND,brick);
      if(rand()<.48||south){
        const n=Math.floor(length/.445);
        for(let i=0;i<n;i++)p.box((i-(n-1)*.5)*.445,h-.324,.116,.095,.152,.28,BEAM);
      }
    }
    const older=length>4.7&&h>4.11&&Math.sin(x*.76+side+z*2.35)>.26;
    if(entry||bazaar||older){
      const offset=bazaar?length*.5-.451:entry?.145:length*.5-.339;
      if(!solid(...p.at(offset,2.01,.26)))utilities(p,offset,h,bazaar||!entry?-1:1);
    }
    if(length>2.8&&rand()<.53&&!entry&&!bazaar&&!older){
      const offset=length*.5-.279;
      p.box(offset,1.61,.086,.073,3.21,.09,0x765540);
      p.box(offset,1.886,.142,.326,.385,.207,0x67696a);
      p.box(offset,1.93,.268,.181,.122,.04,IRON);
      p.box(offset,3.19,.087,.113,.11,.13,IRON);
    }
  }
  function house(o){
    const {x,z,w,h,d,color}=o;
    const paint=color===0xf1dfbc?WHITE:color===0xe6cfac?0xece7d7:color;
    const trim=(paint===WHITE||x===-5.5)?BLUE:pick([TEAL,SEA,BLUE,BLUE,0x824227,0x376d74]);
    box(wall,x,h*.5,z,w-.001,h,d-.001,paint);
    box(brick,x,.136,z,w+.15,.272,d+.15,STONE);
    box(brick,x,h-.132,z,w+.222,.166,d+.222,WHITE);
    box(wall,x,h-.012,z,w+.169,.078,d+.169,paint);
    if(rand()<.75){
      box(wall,x,h+.19,z,w-.143,.39,d-.143,paint);
      box(brick,x,h+.42,z,w+.012,.066,d+.012,SAND);
    }
    if(w>3&&d>3&&rand()<.755){
      const y=h+.411;
      box(wall,x+.37,y+.45,z-.476,w*.484,.9,d*.44,paint);
      box(brick,x+.37,y+.91,z-.476,w*.484+.14,.12,d*.44+.14,WHITE);
      box(wall,x-.491,y+.83,z-.22,.434,1.63,.406,SAND);
      box(brick,x-.491,y+1.682,z-.22,.57,.119,.55,STONE);
      box(fine,x-.491,y+1.764,z-.22,.312,.061,.335,IRON);
      if(Math.cos(x*7.425+z*2.554)>.51)vents.push([x-.491,y+1.671,z-.22,1.29]);
      if(rand()>.36){
        box(fine,x,y+1.65,z,.042,3.01,.042,IRON);
        for(let j=0;j<4;j++)box(fine,x,y+3.09-.162*j,z,.86+j*.157,.027,.02,IRON);
      }
    }
    for(let j=0;j<4;j++){
      const a=j*PI*.5,len=j%2?d:w,r=(j%2?w:d)*.5;
      if(len>1.6)facade(o,panel(x+S(a)*r,z+C(a)*r,a),len,j,paint,trim);
    }
  }
  function archway(o){
    const {x,z,w,d,h,covered}=o;
    const r=w*.5,cy=2.73,ry=1.914,cap=cy+ry;
    box(wall,x,(h+cap)*.5,z,w+.006,h-cap,d,covered?WHITE:SAND);
    box(brick,x,h-.023,z,w+.268,.166,d+.323,WHITE);
    if(covered)box(brick,x,h-.224,z,w+.215,.083,d+.178,STONE);
    const segments=23;
    for(const s of [-1,1]){
      const zz=z+s*d*.5,at=(a,t,dz=0)=>[x+s*C(a)*(r+t),cy+S(a)*(ry+t),zz+dz*s];
      for(let j=0;j<segments;j++){
        const a=j*PI/segments,b=(j+1)*PI/segments;
        const A=at(a,0),B=at(b,0);
        quad(wall,A,[A[0],cap,zz],[B[0],cap,zz],B,covered?WHITE:SAND);
        const outer=.251+(j===11?.145:0),c=j%2?STONE:SAND;
        quad(brick,at(a,0,.065),at(a,outer,.065),at(b,outer,.065),at(b,0,.065),c);
        quad(fine,at(a,.257,.069),at(a,.293,.069),at(b,.293,.069),at(b,.257,.069),covered?BLUE:TEAL);
        quad(brick,A,at(a,0,.076),at(b,0,.076),B,c);
        if(s>0)quad(wall,A,at(a,0,-d),at(b,0,-d),B,0xc3a17c,true);
      }
      for(const t of [-1,1]){
        const px=x+t*(r+.196);
        box(brick,px,cy*.5,zz,.394,cy,.249,WHITE);
        box(brick,px,cy-.109,zz,.545,.251,.407,SAND);
        box(brick,px,.349,zz,.49,.701,.37,STONE);
        box(fine,px,cy-.30,zz,.427,.051,.362,BLUE);
      }
      if(dm&&!covered){
        const p=panel(x,zz,s>0?0:PI);
        p.box(0,h-.411,.111,2.364,.764,.207,BEAM);
        p.label(x>10?'beacon':'plaza',0,h-.411,.218,2.249,.664);
        for(const t of [-1,1])lantern(p,t*(r-.18),3.88);
      }
      if(covered){
        const p=panel(x,zz,s>0?0:PI);
        p.box(0,h-.366,.078,2.01,.713,.162,BEAM);
        p.label(dm?z>0?'marina':x<-15?'market':'station':'gate',0,h-.366,.171,1.906,.614);
        for(const t of [-1,1]){
          p.label('mosaic',t*r*.717,h-.56,.026,1.028,.544);
          lantern(p,t*(r-.312),4.09);
        }
      }
    }
    if(covered) {
      // A hanging lantern marks the arcade without blocking sightlines.
      box(fine,x,4.319,z,.031,.62,.031,IRON);
      box(bulbs,x,3.98,z,.287,.376,.28,hotGlass);
      lamps.push([x,3.889,z,1.42,5.36]);
      for(const s of [-1,1]){
        box(fine,x,3.98+s*.196,z,.391,.078,.392,IRON);
        for(const t of [-1,1])box(fine,x+.144*t,3.98,z+.144*s,.031,.386,.033,IRON);
      }
      for(let j=0;j<3;j++){
        const zz=z+(j-1)*Math.min(d*.423,2.88);
        for(let i=0;i<segments;i++){
          const a=i*PI/segments,b=(i+1)*PI/segments;
          const at=(theta,dy,dz)=>[x+C(theta)*(r-dy),cy+S(theta)*(ry-dy),zz+dz];
          quad(brick,at(a,.108,.13),at(a,.023,.13),at(b,.023,.13),at(b,.108,.13),SAND,true);
          quad(brick,at(a,.108,-.13),at(a,.023,-.13),at(b,.023,-.13),at(b,.108,-.13),SAND,true);
          quad(brick,at(a,.108,.13),at(a,.108,-.13),at(b,.108,-.13),at(b,.108,.13),STONE,true);
        }
      }
      for(const t of [-1,1]){
        const p=panel(x+t*r,z,-t*PI*.5);
        for(const s of [-1,0,1]){
          p.label('mosaic',s*2,.594,.062,1.995,.52);
          if(s!==0)lantern(p,s*2.35,2.71);
        }
      }
    }
  }
  function stall(o){
    const {x,z,w,d,h,color}=o,a=w<d?PI*.5:0,len=Math.max(w,d),width=Math.min(w,d);
    const p=panel(x,z,a);
    p.box(0,h/2,0,len-.045,h-.025,width-.074,WOOD,cargo);
    p.box(0,2.319,0,len*.68,.059,.089,col(0xffd284).multiplyScalar(2.61),bulbs);
    lamps.push([...p.at(0,2.287,0),.56,3.001]);
    for(const s of [-1,1]){
      p.box(0,h-.059,s*width/2,len,.15,.09,BEAM);
      for(const t of [-1,1])p.box(t*(len*.5-.095),1.398,s*(width*.5-.091),.102,2.811,.115,BEAM);
      for(let i=0;i<5;i++)p.box(0,.152+.178*i,s*(width*.5-.024),len-.03,.158,.036,i%2?0x926540:0x9e734d,cargo);
    }
    canopy(panel(x-S(a)*width*.61,z-C(a)*width*.61,a),0,3.045,len+.21,width*1.22,color);
    for(let j=0;j<5;j++){
      const u=(j-2)*len*.181;
      p.box(u,h+.026,0,len*.163,.089,width*.665,BEAM);
      const c=pick([0x777e47,RED,0xbd6e1d,0xc0a248]);
      for(let i=0;i<6;i++){
        const px=u+(rand()-.5)*.388,pz=(rand()-.5)*.688;
        put(fine,bud,col(c),...p.at(px,h+.104,pz),.093,.088,.097,a);
        put(fine,bud,col(c).multiplyScalar(.82),...p.at(px+.093,h+.116,pz+.118),.071,.079,.081,a);
      }
    }
    p.label('rug1',-.24,.554,width*.5+.066,1.74,.81);
  }
  // Waterfront landmarks use the same metre-scale collision boxes as the
  // simulator. The armillary's brass rings have open gaps above solid cover.
  const metal=batch(),cisterns=batch();
  const bronze=0xca9253,patina=0x45736c,slate=0x243b45;
  function shape(dst,geo,color,x,y,z,angle=0){
    put(dst,geo,col(color),x,y,z,1,1,1,angle);
    geo.dispose();
  }
  function round(dst,x,y,z,rt,rb,h,c,s=24){
    shape(dst,new T.CylinderGeometry(rt,rb,h,s),c,x,y,z);
  }
  function band(dst,x,y,z,r,thick,c,tilt=PI/2,yaw=0){
    shape(dst,new T.TorusGeometry(r,thick,6,44).rotateX(tilt),c,x,y,z,yaw);
  }
  function compass(x,y,z){
    shape(metal,new T.SphereGeometry(.504,24,16),bronze,x,y,z);
    for(let i=0;i<5;i++){
      const tilt=i===1?.26:i===2?-.23:PI/2;
      const yaw=i*1.491;
      band(metal,x,y,z,1.3+i*.118,.054,bronze,tilt,yaw);
    }
    band(metal,x,y,z,1.74,.083,patina,.672,.815);
    band(bulbs,x,y,z,1.744,.019,col(0xffbe6f).multiplyScalar(3.41),.727,.815);
    for(let i=0;i<32;i++){
      const a=i*TAU/32;
      const p=panel(x+C(a)*1.69,z+S(a)*1.69,PI/2-a);
      p.box(0,y+.031,0,.033,i%4?.132:.296,.059,0x927951,metal);
    }
    for(const s of [-1,1]){
      const pt=[x+s*.764,y+s*1.82,z+.315*s];
      rod(metal,[x,y,z],pt,.113,bronze);
      shape(metal,new T.SphereGeometry(.151,12,8),bronze,...pt);
    }
    round(metal,x,y-1.42,z,.148,.294,1.628,bronze);
    round(metal,x,y-2.03,z,.431,.694,.331,slate);
    round(metal,x,y-2.244,z,.791,.88,.132,bronze);
    lamps.push([x,y-.21,z,2.1,5.6]);
  }
  function landmark(o){
    const {x,z,w,h,d,kind,color}=o;
    if(kind==='monument'||kind==='planter'||kind==='pool'){
      box(brick,x,h*.435,z,w-.051,h*.87,d-.051,WHITE);
      box(brick,x,.094,z,w+.044,.188,d+.044,STONE);
      box(wall,x,h-.213,z,w,.149,d,color);
      const orb=kind==='monument';
      for(let j=0;j<4;j++){
        const a=j*PI*.5,r=j%2?w*.5:d*.5,len=j%2?d:w;
        const p=panel(x+S(a)*r,z+C(a)*r,a);
        p.box(0,h-.065,-.127,len+.051,.133,.336,SAND,brick);
        p.box(0,.27,.005,len,.053,.034,patina);
        if(orb){
          p.box(0,1.234,.021,3.892,1.45,.063,patina,metal);
          p.box(0,1.237,.065,3.757,1.31,.048,bronze,metal);
          p.label('plaza',0,1.247,.097,3.638,1.201);
          for(const s of [-1,1]){
            p.box(s*2.087,1.135,.038,.297,1.885,.141,WHITE,brick);
            p.box(s*2.087,1.249,.121,.092,1.614,.06,bronze,metal);
          }
          p.box(0,2.079,.054,len,.084,.085,bronze,metal);
          p.box(0,.472,.054,len,.084,.085,bronze,metal);
          p.box(0,2.171,.074,2.058,.047,.094,col(0xffbb78).multiplyScalar(3.04),bulbs);
          lamps.push([...p.at(0,1.911,.283),.266,2.91]);
        }else{
          const n=Math.max(1,Math.floor(len/1.53));
          for(let k=0;k<n;k++)p.label('mosaic',len*((k+.5)/n-.5),h*.497,.034,len/n-.035,.267);
        }
      }
      if(orb){
        box(wall,x,h-.126,z,w-.36,.251,d-.36,STONE);compass(x,h+2.356,z);
      }else if(kind==='planter'){
        box(fine,x,h-.158,z,w-.37,.102,d-.37,DARK);
        palm(x,z,1.24,h-.233);
        for(let i=0;i<4;i++){
          const a=i*PI/2;
          flowers(panel(x+S(a)*(w*.5-.31),z+C(a)*(d*.5-.31),a),0,h,.046,1.37,.36,false);
        }
      }else{
        box(cisterns,x,h-.095,z,w-.459,.022,d-.459,0x45697c);
        round(brick,x,h+.031,z,.127,.237,.274,STONE);
        round(metal,x,h+.216,z,.343,.142,.159,bronze);
      }
      return true;
    }
    if(kind==='observatory'){
      box(wall,x,h*.5,z,w,h,d,color);
      for(const y of [.184,3.24,6.58,h-.621,h-.153])box(brick,x,y,z,w+.324,.184,d+.324,WHITE);
      for(let i=0;i<4;i++){
        const a=i*PI*.5,r=i%2?w*.5:d*.5;
        const p=panel(x+S(a)*r,z+C(a)*r,a);
        p.prop('Door',0,.044,.08,1.19,1.12,1,patina);
        for(const s of [-1,1]){
          p.box(s*3.393,5,.066,.451,10,.324,SAND,brick);
          p.box(s*3.393,5,.271,.11,10,.054,patina,metal);
          shutter(p,s*2.28,1.144,1,1,patina,1);
          lantern(p,s*1.356,2.358);
          p.label('mosaic',s*2.017,8.07,.062,.61,2.247);
          p.box(s*2.642,4.963,.094,.341,3.03,.256,WHITE,brick);
        }
        for(const j of [-1,0,1]){
          const u=j*1.587;
          p.box(u,4.892,.055,1.394,2.645,.163,WHITE,brick);
          p.box(u,4.892,.152,1.163,2.422,.089,slate);
          p.box(u,4.892,.214,.084,2.431,.115,bronze,metal);
          for(let k=0;k<4;k++)p.box(u,4.075+k*.544,.196,1.162,.057,.127,patina,metal);
        }
        p.label('clock',0,8.212,.17,2.819,2.819);
        band(metal,...p.at(0,8.212,.154),1.409,.119,bronze,0,a);
        for(let j=-5;j<=5;j++)p.box(j*.621,h-.529,.173,.153,.316,.231,patina,metal);
      }
      round(brick,x,h+.406,z,3.724,3.88,.8,SAND,32);
      round(metal,x,h+.826,z,3.869,3.819,.155,bronze,32);
      shape(metal,new T.SphereGeometry(3.639,36,14,0,TAU,0,PI/2),patina,x,h+.893,z);
      for(let i=0;i<14;i++){
        const a=i*TAU/14;
        const vertex=j=>[x+3.683*C(a)*C(j*PI/18),h+.876+3.688*S(j*PI/18),z+3.683*S(a)*C(j*PI/18)];
        for(let k=0;k<9;k++)rod(metal,vertex(k),vertex(k+1),.072,bronze);
      }
      prefab('Finial',x,h+4.397,z,2.11,2.43,2.11);
      return true;
    }
    if(kind==='beacon'){
      box(brick,x,1.821,z,w,3.642,d,WHITE);
      box(brick,x,3.689,z,w+.21,.181,d+.21,SAND);
      for(const j of [0,1,2,3]){
        const a=j*PI/2;
        const p=panel(x+S(a)*w*.5,z+C(a)*d*.5,a);
        if(j===0||j===2)p.prop('Door',0,.046,.023,1.13,1.1,1,RED);
        else p.label('beacon',0,1.837,.055,2.573,1.196);
        lantern(p,-1.49,2.71);
      }
      for(let j=0;j<5;j++)round(wall,x,4.428+1.4*j,z,2.105-(j+1)*.112,2.105-j*.112,1.403,j%2?0xa03b2e:WHITE);
      round(brick,x,10.72,z,2.117,1.57,.553,SAND);
      round(metal,x,11.027,z,2.169,2.183,.149,IRON);
      for(let j=0;j<18;j++){
        const a=j*TAU/18;
        box(metal,x+C(a)*2,11.574,z+S(a)*2,.061,1,.064,IRON);
        if(j%2===0)box(metal,x+C(a)*1.113,12.652,z+S(a)*1.113,.089,2.091,.089,slate);
      }
      for(const y of [11.499,12.013])band(metal,x,y,z,2.033,.041,IRON);
      round(metal,x,11.564,z,1.249,1.31,1.12,RED);
      round(bulbs,x,12.87,z,1.025,1.025,1.53,col(0xffcb74).multiplyScalar(4.66));
      round(metal,x,14.01,z,.196,1.53,.81,patina);
      round(metal,x,15.134,z,.021,.081,1.64,IRON);
      return true;
    }
    return false;
  }

  for(const o of map.blocks){
    const {x,z,w,d,h,kind,color,mat}=o;
    if(dm&&landmark(o))continue;
    if(kind==='building'){house(o);continue}
    if(kind==='stall'){stall(o);continue}
    if(kind==='screen'){
      const row=h/8;
      for(let i=0;i<8;i++)box(fine,x,(i+.5)*row,z,w,row-.005,d,[0x97633f,0xa77750,0x986c4a][i%3]);
      for(const s of [-1,1]){
        const edge=x+s*(w/2-.082);
        box(fine,edge,h/2,z,.131,h,d+.06,0x563f2e);
        box(fine,edge,.045,z,.167,.09,d+.45,0x44372e);
        for(let i=0;i<8;i++)
          box(fine,edge,(i+.5)*row,z,.033,.032,d+.07,0x372f2c);
      }
      for(const s of [-1,1]){
        box(fine,x,h*.77,z+s*d*.5,.46,.151,.012,0xc19354);
        box(fine,x,h*.77,z+s*(d*.5+.007),.381,.032,.009,0x482d20);
      }
      continue;
    }
    if(kind==='crate'){
      const count=h>2?2:1,step=h/count;
      for(let i=0;i<count;i++){
        if(mat==='metal'){
          box(fine,x,(i+.5)*step,z,w-.011,step-.04,d-.011,color);
          for(const t of [-1,1]){
            box(fine,x,(i+.5)*step+t*(step/2-.078),z,w,.134,d,0x284956);
            for(const s of [-1,1])box(fine,x+t*(w*.5-.078),(i+.5)*step,z+s*(d*.5-.078),.181,step,.183,0x315e6e);
          }
          for(let j=0;j<4;j++){
            const a=j*PI*.5;
            const p=panel(x+S(a)*w*.5,z+C(a)*d*.5,a);
            p.box(0,(i+.5)*step,.024,.35,.152,.057,IRON);
            p.box(0,(i+.5)*step,.068,.229,.077,.037,STONE);
            p.label('cassette',-.231,(i+.704)*step,.019,.355,.175);
          }
        }else {
          prefab('Crate',x,i*step,z,w,step,d,i%2?PI*.5:0);
          for(let j=0;j<4;j++) {
            const a=j*PI*.5,p=panel(x+S(a)*w*.5,z+C(a)*d*.5,a);
            for(const t of [-1,1]){
              const u=t*w*.414;
              p.box(u,(i+.5)*step,.025,.048,step-.04,.022,0x524f44);
              p.box(u,(i+.43)*step,.038,.071,.089,.021,0x302a24);
              p.box(u,(i+.908)*step,.047,.048,.077,.034,0x3e3027);
            }
            if(j%2===0)p.label('cassette',-.249,(i+.702)*step,.008,.328,.153);
          }
        }
      }
      continue;
    }
    if(kind==='door'){
      box(brick,x,h*.5,z,w,h,d-.16,STONE);
      const a=z>0?PI:0,p=panel(x,z>0?z-.425:z+.425,a);
      p.prop('Door',0,.01,0,2.55,1.363,1.6,map.site?0x704022:BLUE);
      p.box(0,h,-.356,w+.075,.16,d+.24,SAND,brick);
      continue;
    }
    if(kind==='wall'){
      box(brick,x,h*.5,z,w,h,d,color);
      box(wall,x,h-.071,z,w+.114,.18,d+.114,WHITE);
      const length=Math.max(d,w);
      for(let i=.55;i<length;i+=1.36){
        const delta=i-length*.5;
        box(wall,x+(w>d?delta:0),h+.301,z+(w<d?delta:0),.63,.591,.687,SAND);
      }
    }else{
      box(brick,x,h*.5,z,w,h,d,color);
      box(brick,x,h-.075,z,w+.122,.151,d+.122,SAND);
      box(brick,x,.132,z,w+.057,.265,d+.057,STONE);
    }
  }
  for(const a of map.archways||[])archway(a);

  // Supplies and transit gates share one draw for the illuminated pads and
  // one for the solid cases. A uniform timer array avoids per-frame rebuilds.
  function resources(){
    const inventory=batch(),inventoryID=[],pads=batch(),padID=[];
    const data={value:new Float32Array(16)},pulse={value:0};
    const azure=col(0x64e7fa).multiplyScalar(1.7);
    function pad(x,y,z,a,size,tint,id,vertical){
      const offset=pads.p.length/3;
      for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
        if(vertical)pads.p.push(x+C(a)*size*u,y+size*v,z-S(a)*size*u);
        else pads.p.push(x+size*u,y,z-size*v);
        pads.u.push(u,v);pads.c.push(tint.r,tint.g,tint.b);padID.push(id);
      }
      pads.i.push(offset,offset+1,offset+2,offset,offset+2,offset+3);
    }
    for(const [id,p] of map.pickups.entries()){
      const med=p.type==='health';
      const tint=col(med?0x3befb9:0xffae44).multiplyScalar(2.17);
      const shell=med?0x385d54:0x73522e;
      pad(p.x,.032,p.z,0,.723,tint,id,false);
      round(metal,p.x,.012,p.z,.493,.539,.024,slate);
      const part=(x,y,z,w,h,d,c)=>box(inventory,x,y,z,w,h,d,c);
      const width=med?.552:.643;
      part(0,0,0,width,.366,.291,shell);
      part(0,.162,0,width+.022,.057,.322,0x293535);
      part(0,.227,0,.221,.039,.061,0x283336);
      for(const s of [-1,1]){
        part(.091*s,.194,0,.036,.089,.056,0x213035);
        part(s*(width*.5-.041),.004,0,.056,.383,.318,0x1e2b30);
        part(.0,-.153,.148*s,width-.047,.021,.022,tint);
        if(med){
          part(0,.008,s*.153,.204,.069,.023,tint);
          part(0,.008,s*.154,.069,.204,.024,tint);
        }else for(const i of [-1,0,1]){
          part(.084*i,-.013,s*.153,.047,.135,.018,tint);
          part(.084*i,.066,s*.153,.027,.039,.018,tint);
        }
      }
      const start=inventoryID.length;
      for(let j=start;j<inventory.p.length/3;j++){
        inventoryID.push(id);
        inventory.u.push(p.x,p.z);
      }
    }
    for(const p of map.portals){
      const a=p.yaw+PI;
      const frame=panel(p.x,p.z,a);
      const [x,y,z]=frame.at(0,1.521,-.922);
      pad(p.x,.032,p.z,a,1.294,azure,14,false);
      pad(x,y,z,a,1.432,azure,15,true);
      round(metal,p.x,.012,p.z,1.103,1.144,.022,slate);
      band(metal,x,y,z,1.424,.131,bronze,0,a);
      band(metal,x,y,z,1.315,.096,slate,0,a);
      band(bulbs,x,y,z,1.245,.025,azure,0,a);
      for(let i=0;i<16;i++){
        const theta=TAU*i/16;
        frame.box(1.414*C(theta),y+1.414*S(theta),-.814,.126,.126,.144,patina,metal);
        frame.box(1.414*C(theta),y+1.414*S(theta),-.734,.063,.063,.031,azure,bulbs);
      }
      for(const s of [-1,1]){
        frame.box(1.108*s,.306,-.925,.39,.61,.566,slate,metal);
        frame.box(1.108*s,.491,-.925,.41,.109,.579,bronze,metal);
      }
    }
    for(const [geo,ids,caseMesh] of [[pads,padID,false],[inventory,inventoryID,true]]){
      const material=new T.ShaderMaterial({
        uniforms:{seconds:clock,cycles:data,pulse,clouds:{value:maps.grime}},
        vertexColors:true,transparent:!caseMesh,depthWrite:caseMesh,
        side:caseMesh?T.FrontSide:T.DoubleSide,
        vertexShader:`
          uniform float seconds,cycles[16];
          attribute float slot;
          varying vec2 coord;
          varying vec3 hue;
          varying float id,charge;
          void main(){
            id=slot;charge=cycles[int(slot)];coord=uv;hue=color;
            vec3 p=position;
            ${caseMesh?`
            if(charge>0.){gl_Position=vec4(0.,0.,2.,1.);return;}
            vec2 dir=normalize(cameraPosition.xz-uv+vec2(.0001));
            float a=atan(dir.x,dir.y)+sin(seconds*2.08+id)*.36;
            mat2 rot=mat2(cos(a),-sin(a),sin(a),cos(a));
            p.xz=rot*p.xz+uv;
            p.y+=.576+.057*sin(seconds*2.056+id);
            vec3 n=normal;n.xz=rot*n.xz;
            if(max(hue.r,max(hue.g,hue.b))<1.)hue*=.47+.74*max(0.,dot(n,normalize(vec3(.58,.68,.41))));
            `:''}
            gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
          }`,
        fragmentShader:`
          uniform float seconds,pulse;
          uniform sampler2D clouds;
          varying vec2 coord;
          varying vec3 hue;
          varying float id,charge;
          void main(){
            ${caseMesh?'gl_FragColor=vec4(hue,1.);':`
            float r=length(coord);
            if(r>1.)discard;
            float a=atan(coord.y,coord.x);
            if(id>14.5){
              vec2 pos=vec2(1.33*r-seconds*.27,a*.31831+seconds*.071+.35*r);
              float foam=texture2D(clouds,pos).g+texture2D(clouds,pos*1.5-seconds*.1).r-.87;
              float edge=smoothstep(.57,.98,r);
              float spiral=pow(.5+.5*cos(a*3.+r*13.-seconds*2.41+foam*2.),3.)*.45;
              vec3 gate=vec3(.007,.037,.067)+hue*(max(.0,foam)*.56+edge*.65+spiral*r+pulse);
              gl_FragColor=vec4(gate,.85+.14*edge);
            }else{
              float mark=step(.73,fract((a+seconds*.286)*3.81972));
              float glow=.062/(.06+abs(r-.665));
              float core=1.-smoothstep(.017,.041,abs(r-.665));
              float rim=1.-smoothstep(.012,.036,abs(r-.764));
              float disk=.172*(1.-r)+glow*.311+core*.676+rim*mark;
              if(charge>0.){
                float fill=step(fract(a*.15915494+.25),1.-charge);
                disk*=.053+.26*fill;
              }
              gl_FragColor=vec4(hue*disk,min(1.,disk*1.85));
            }`}
            #include <colorspace_fragment>
          }`
      });
      material.forceSinglePass=true;
      const mesh=finish(group,geo,material,false,false);
      mesh.geometry.setAttribute('slot',new T.Float32BufferAttribute(ids,1));
      mesh.frustumCulled=false;mesh.userData.ignoreHits=true;
      if(!caseMesh)mesh.renderOrder=3;
    }
    return (dt,g)=>{
      pulse.value*=Math.exp(-dt*5.7);
      if(!g)return;
      for(const ev of g.events||[])if(ev.type==='portal')pulse.value=1.2;
      if(g.pickups)for(let i=0;i<g.pickups.length;i++)data.value[i]=g.pickups[i].cooldown/BALANCE.timers.pickup;
    };
  }
  const rewards=dm?resources():null;

  if(dm){
    const verdigris=new T.MeshStandardMaterial({vertexColors:true,metalness:.18,roughness:.43});
    verdigris.onBeforeCompile=shader=>{
      shader.uniforms.corrosion={value:maps.patina};
      shader.uniforms.pitting={value:maps.grime};
      shader.vertexShader='varying vec3 brassPos;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\nbrassPos=position;');
      shader.fragmentShader='varying vec3 brassPos;uniform sampler2D corrosion,pitting;\n'+shader.fragmentShader
        .replace('#include <normal_fragment_maps>',`
          vec2 uvPatina=vec2(brassPos.x+brassPos.z*.76,brassPos.y+brassPos.z*.25);
          float stains=texture2D(corrosion,uvPatina*.781).g;
          float grit=texture2D(pitting,uvPatina*1.28).g;
          float oxide=1.-smoothstep(.294,.446,stains*.67+grit*.33);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.039,.118,.089),.869*oxide);
          diffuseColor.rgb*=clamp(.24+grit*1.47,.347,1.22);
          roughnessFactor=clamp(roughnessFactor+.227*oxide+.286*(grit-.5),.23,.86);
        `);
    };
    finish(group,metal,verdigris);
    const basins=new T.MeshPhongMaterial({vertexColors:true,shininess:62,specular:0x9ab0b9});
    basins.onBeforeCompile=shader=>{
      shader.uniforms.seconds=clock;
      shader.uniforms.ripple={value:maps.grime};
      shader.vertexShader='varying vec3 basinPos;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\nbasinPos=position;');
      shader.fragmentShader='varying vec3 basinPos;uniform float seconds;uniform sampler2D ripple;\n'+shader.fragmentShader
        .replace('#include <normal_fragment_maps>',`
          float a=texture2D(ripple,basinPos.xz*.431+seconds*vec2(.031,.01)).g;
          float b=texture2D(ripple,basinPos.xz*.714-seconds*.019).g;
          normal=normalize(normal+mat3(viewMatrix)*vec3(a-.48,0.,b-.48));
          diffuseColor.rgb*=.79+.41*a;
          float rippleAngle=max(0.,dot(normal,normalize(vViewPosition)));
          diffuseColor.rgb+=vec3(.088,.13,.159)*(.64+.36*a)*(1.-rippleAngle);
        `);
    };
    finish(group,cisterns,basins,false,true);
  }

  // The asymmetrical skyline and seafront make each end of the district distinct.
  function tower(x,z,height,k){
    const len=2.98*k;
    box(wall,x,height*.5,z,len,height,len,0xc68a60);
    for(const y of [height-3.63*k,height-1.11*k,height-.16*k]){
      box(brick,x,y,z,len+.425*k,.176*k,len+.425*k,WHITE);
      box(brick,x,y-.123*k,z,len+.276*k,.072*k,len+.276*k,STONE);
    }
    for(let i=0;i<4;i++){
      const a=i*PI/2,r=len*.5;
      const p=panel(x+S(a)*r,z+C(a)*r,a);
      p.label('mosaic',0,height-.655*k,.037,len-.21,.64*k);
      for(const s of [-1,0,1]){
        p.box(s*.784*k,height-2.37*k,.061,.535*k,1.71*k,.16,WHITE,brick);
        p.box(s*.784*k,height-3.21*k,.116,.671*k,.092*k,.32,STONE,brick);
        p.box(s*.784*k,height-1.526*k,.113,.616*k,.093*k,.238,STONE,brick);
        p.box(s*.784*k,height-2.37*k,.218,.019*k,1.31*k,.042,BEAM);
        for(let j=0;j<7;j++)p.box(s*.784*k,height-(1.863+j*.168)*k,.211,.226*k,.037*k,.034,BEAM);
        p.box(s*.784*k,height-2.37*k,.146,.278*k,1.28*k,.11,DARK,back);
        p.box(s*1.229*k,height+.18*k,.036,.331*k,.431*k,.239*k,SAND,brick);
        p.box(s*1.229*k,height+.404*k,.036,.228*k,.094*k,.191*k,STONE,brick);
      }
    }
    for(let i=0;i<4;i++){
      const a=i*PI/2,r=len*.2655;
      const p=panel(x+S(a)*r,z+C(a)*r,a);
      p.label('mosaic',0,height+1.273*k,.097,len*.444,.31*k);
      for(const s of [-1,0,1]){
        p.box(s*.418*k,height+.568*k,.052,.317*k,.772*k,.147,SAND,brick);
        p.box(s*.418*k,height+.545*k,.134,.178*k,.668*k,.043,DARK);
        p.box(s*.418*k,height+.226*k,.153,.279*k,.082*k,.109,WHITE,brick);
      }
      p.box(0,height+1.053*k,.05,len*.556,.062*k,.17,WHITE,brick);
      p.box(0,height+1.572*k,.06,len*.54,.131*k,.112,SAND,brick);
      for(let j=-4;j<=4;j++)p.box(j*.178*k,height+1.474*k,.059,.046*k,.165*k,.197,BEAM);
    }
    box(wall,x,height+.833*k,z,len*.531,1.69*k,len*.531,WHITE);
    box(back,x,height+1.692*k,z,len*.6,.141*k,len*.6,TEAL);
    for(let i=0;i<12;i++){
      const theta=i*PI/6;
      for(let j=1;j<=6;j++){
        const end=(l)=>[x+.829*k*C(theta)*C(l*PI/12),height+1.739*k+.815*k*S(l*PI/12),z+.829*k*S(theta)*C(l*PI/12)];
        rod(fine,end(j-1),end(j),.029,0x967848);
      }
    }
    const dome=new T.SphereGeometry(1,24,12);
    put(fine,dome,col(TEAL),x,height+1.739*k,z,.824*k,.812*k,.824*k);
    dome.dispose();
    prefab('Finial',x,height+2.434*k,z,k,k,k,0,BLUE,back);
  }
  tower(-W-3,-6,16.9,1.21);
  tower(-3.87,-D-5,13.4,1.09);
  tower(8.17,D+6.6,15.2,1.13);
  function skyline(x,z,a){
    const p=panel(x,z,a),h=rand()*6.41+4,w=4+rand()*2.7;
    const c=pick([SAND,0xc38d63,WHITE,0xe09973,0xf4d4a9]);
    p.box(0,h/2,0,w,h,4,c,wall);
    p.box(0,h,0,w+.15,.21,4.2,WHITE,back);
    p.box(-.38,h+.52,-.72,w*.52,1.11,1.91,c,back);
    for(let i=-1;i<=1;i++){
      p.box(i*w*.266,h-1.591,2.025,.756,1.245,.067,pick([DARK,BLUE,TEAL]),back);
      p.box(i*w*.266,h-1.591,2.073,.051,1.245,.056,WHITE,back);
      p.box(i*w*.266,h-1.313,2.08,.756,.055,.056,WHITE,back);
      p.box(i*w*.266,h-.921,2.087,.907,.116,.178,WHITE,back);
      p.box(i*w*.266,h-2.248,2.111,.876,.099,.242,WHITE,back);
    }
  }
  for(const s of [-1,1]){
    for(let i=dm?-8:-6;i<(dm?9:5);i++){
      const x=i*5.2;
      if(Math.abs(x+(s<0?4:-8))>2.65)skyline(x,s*(D+5+rand()*2),s>0?PI:0);
    }
    if(!map.site&&!dm||s<0)for(let i=dm?-8:-5;i<(dm?9:6);i++)skyline(s*(W+4.4+rand()*3),i*5.089,s<0?PI*.5:-PI*.5);
  }
  if(dm){
    // The customs pier lies beyond the sea wall. Braced hoists and lamps
    // are legible above the skyline, even from the far side of the district.
    for(const [z,yaw] of [[22,.713],[-31,-.362]]){
      const p=panel(54,z,yaw);
      const oxide=0x6a4835,derrick=0xb17a39;
      p.box(0,-1.62,0,9,.78,15,0x64544b,back);
      for(const s of [-1,1])for(const t of [-1,1]){
        p.line([s*2.35,-1.61,t*2.75],[s*.96,6.42,t*1.04],.328,oxide);
        p.line([s*2.35,-1.61,t*2.75],[-s*.96,6.42,t*1.04],.11,oxide);
      }
      p.box(0,6.53,0,4,.46,5.63,oxide,back);
      p.box(0,7.24,-1.11,3.737,1.31,2.77,derrick,back);
      p.box(1.33,7.827,1.022,1.24,2.087,1.927,0x26373e,back);
      p.box(1.33,8.885,1.022,1.43,.144,2.068,oxide,back);
      for(const s of [-1,1]){
        p.line([0,8.031,-1.09],[s*.916,12.803,-1.72],.178,derrick);
        p.line([s*.91,12.764,-1.72],[s*.488,15.92,12.11],.042,IRON);
        p.line([s*.91,12.764,-1.72],[s*.729,7.94,-2.14],.042,IRON);
        const point=(i)=>[s*(.96-.034*i),7.51+i*.6833+(i%2?.466:-.466),1+i*.928];
        p.line([s*.96,7.044,1],[s*.552,15.244,12.136],.174,derrick);
        p.line([s*.96,7.976,1],[s*.552,16.176,12.136],.174,derrick);
        for(let i=0;i<12;i++)p.line(point(i),point(i+1),.116,derrick);
        p.line([s*.516,15.61,12.05],[s*.144,5.34,12.05],.045,IRON);
      }
      p.box(0,15.722,12.061,1.477,1.04,.69,oxide,back);
      p.box(0,16.377,12.061,.28,.266,.281,col(0xff511c).multiplyScalar(5.),bulbs);
      p.box(0,5.303,12.05,.566,.597,.38,derrick,back);
    }
  }
  if(map.site||dm){
    // The sea and small fishing boats visible from the corniche.
    const wakes=[];
    const water=new T.Mesh(new T.PlaneGeometry(280,512),new T.ShaderMaterial({
      uniforms:{time:{value:0},waves:{value:maps.grime},vessels:{value:wakes}},vertexShader:`
        varying vec3 v;
        void main(){v=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(v,1.);}
      `,
      fragmentShader:`
        varying vec3 v;
        uniform float time;
        uniform vec3 vessels[4];
        uniform sampler2D waves;
        void main(){
          float dist=distance(v,cameraPosition);
          float fog=smoothstep(29.,104.,dist);
          vec3 viewDir=normalize(v-cameraPosition);
          vec2 uv=v.xz*vec2(.072,.029);
          float w=texture2D(waves,uv+time*vec2(.028,-.0046)).g;
          float chop=texture2D(waves,uv*2.07-time*vec2(.031,.005)).r;
          vec2 slopes=vec2(w*1.68+chop-1.304,w-chop);
          vec3 N=normalize(vec3(slopes.x*.613,1.,slopes.y*.621));
          vec3 R=reflect(viewDir,N);
          float zenith=max(.0,dot(R,normalize(vec3(.919,.462,.397))));
          float sparkle=pow(zenith,315.);
          float rim=pow(zenith,16.);
          float reflection=smoothstep(-.02,.41,R.y);
          vec3 sky=mix(vec3(.174,.234,.321),vec3(.112,.118,.145),reflection)+rim*vec3(.535,.263,.093);
          vec3 sea=mix(vec3(.036,.073,.09),sky,.41+.313*smoothstep(-.06,.08,R.y));
          sea+=sparkle*vec3(3.21,1.841,.792);
          vec2 toward=normalize(viewDir.xz);
          for(int i=0;i<4;i++){
            vec2 d=v.xz-vessels[i].xy;
            float depth=-dot(d,toward);
            float lateral=abs(dot(vec2(d.y,-d.x),toward)+slopes.y*depth*.67);
            float hull=smoothstep(2.91,4.87,length(d)/vessels[i].z);
            float shadow=(1.-smoothstep(1.81,2.7,lateral/vessels[i].z))*
              (1.-smoothstep(1.,13.,abs(depth)/vessels[i].z));
            sea*=mix(.48,1.,hull)*(1.-shadow*.61);
          }
          vec3 horizon=mix(vec3(.269,.303,.332),vec3(.53,.371,.244),pow(zenith,7.));
          gl_FragColor=vec4(mix(sea,horizon,fog),1.);
          #include <colorspace_fragment>
        }`
    }));
    water.rotation.x=-PI*.5;water.position.set(W+140,-1.7,0);
    water.userData.ignoreHits=true;group.add(water);group.userData.water=water;
    for(let i=0;i<7;i++){
      const x=W+16+rand()*23,z=(i-3)*14+rand()*7,k=rand()+.39;
      if(i===1||i===3||i===6)continue;
      const atZ=-z*1.33-(i===2?9.72:0);
      const t=panel(x,atZ,1.37*S(i*5.25)+.391);
      const size=i===5?1.44:k;
      wakes.push(new T.Vector3(x,atZ,size));
      const b=(u,y,v,w,h,d,c)=>t.box(u*size,y*size-1.70,v*size,w*size,h*size,d*size,c,boats);
      const line=(u,y,v,w,h,d,r,c)=>rod(boats,t.at(u*size,y*size-1.70,v*size),t.at(w*size,h*size-1.70,d*size),r*size,c);
      const tint=i%2?0x72362b:0x18414c;
      b(0,.307,0,6.51,.849,2.41,tint);
      for(const s of [-1,1]){
        for(let j=0;j<3;j++){
          const w=3.25+j*.79,v=1.19-j*.39,a=.78+j*.189;
          const pt=(u,y,v)=>t.at(u*size,y*size-1.70,s*v*size);
          quad(boats,pt(w,.02,v),pt(w,a,v),pt(w+.79,a+.189,v-.39),pt(w+.79,.02,v-.39),tint,true);
          line(w,a,v,w+.79,a+.189,v-.39,.086,WHITE);
        }
        line(-3.2,.829,s*1.18,3.291,.829,s*1.18,.092,WHITE);
        line(-3.2,1.31,s*1.18,3.291,1.31,s*1.18,.043,IRON);
        for(let j=0;j<7;j++)b(-3.17+j*1.02,1.041,s*1.18,.039,.551,.041,IRON);
      }
      b(-.76,1.574,0,3.461,1.589,2.02,STONE);
      b(-.79,1.953,0,3.51,.585,2.05,0x233640);
      b(-.76,2.503,0,3.84,.184,2.252,WHITE);
      for(let j=0;j<6;j++)b(-2.488+j*.69,1.957,0,.071,.693,2.082,WHITE);
      b(-1.63,2.751,0,.756,1.22,.834,IRON);
      b(.596,4.35,0,.127,4.208,.113,BEAM);
      b(.596,5.812,0,.10,.079,2.19,IRON);
      b(.596,6.55,0,.217,.227,.221,WHITE);
      for(const s of [-1,1])line(.596,5.98,0,4.06*s,.94,0,.028,IRON);
      line(-2.148,2.553,0,-2.548,4.89,0,.061,IRON);
      b(-2.319,3.81,0,.611,.182,.416,STONE);
      for(let j=boatOrigins.length/2;j<boats.p.length/3;j++)boatOrigins.push(x,atZ);
    }
  }
  function palm(x,z,k,y=0){prefab('Palm',x,y,z,k,k,k,rand()*TAU)}
  if(dm){
    for(const [x,z,k] of [[-9.16,30.51,1.62],[8.46,30.22,1.39],[-5.48,38.18,1.73],
      [18.75,33.34,1.44],[-28.55,9.4,1.51],[-31.27,-7.16,1.39],[-11.26,-10.56,1.64],
      [-3.88,-14.31,1.62],[6.04,10.8,1.31],[38.78,-4.13,1.63],[38.85,22.26,1.42],
      [-37.81,-21.81,1.34],[9.21,-25.72,1.59],[20.86,3.7,1.53]])palm(x,z,k);
  }else if(map.site){
    for(const [x,z,k] of [[-13,22,1.41],[-23,13,1.67],[20,20,1.22],[23.43,12,1.33],[24,-3,1.73],
      [23.68,-17,1.32],[-13.65,-22,1.47],[-1.28,-13,1.29],[18.6,-12.1,1.36],[-13.87,4.05,1.23],[-22.59,-4,1.64],[-6.94,14.4,1.6],[10.61,12.76,1.14]])palm(x,z,k);
  }else{
    for(const [x,z,k] of [[-11.2,-4,1.31],[9.67,-4.21,1.26],[-8,-13.1,1.41],[8.93,13.96,1.26]])palm(x,z,k);
    const p=panel(0,-12,0);
    p.box(0,4.395,.478,4,.814,.189,WOOD);
    for(const s of [-1,1]){
      lantern(p,s*2.514,2.952);
      lantern(p,s*8.199,2.421);
    }
    p.label('range',0,4.395,.589,3.83,.738);
    flowers(p,6.12,3.291,.131,2.109,1.17,false);
    flowers(p,-8.512,3.251,.111,1.714,1.54,false);
    for(const [i,[x]] of map.defend.entries()){
      p.box(x,2.17,.291,1.64,1.097,.12,BEAM);
      p.label('lane'+i,x,2.17,.358,1.53,.968);
    }
  }
  function cable(p,q,sag,r=.027,banners=false) {
    const pt=t=>p.map((v,i)=>v+(q[i]-v)*t-(i===1?4*sag*t*(1-t):0));
    const steps=18;
    const dx=q[0]-p[0],dz=q[2]-p[2],len2=dx*dx+dz*dz;
    const phase=p[0]*1.51+p[1]*2.33;
    function tether(b,attr){
      for(let j=attr.length/2;j<b.p.length/3;j++){
        const t=((b.p[j*3]-p[0])*dx+(b.p[j*3+2]-p[2])*dz)/len2;
        attr.push(4*t*(1-t),phase);
      }
    }
    for(let i=0;i<steps;i++){
      const a=pt(i/steps),b=pt((i+1)/steps);
      rod(wire,a,b,r,IRON);
      if(banners&&i%2===0&&i!==0){
        const m=pt((i+.5)/steps);
        rand();
        if(i%4===0){
          box(wire,m[0],m[1]-.067,m[2],.062,.137,.061,IRON);
          put(pendants,bud,hotGlass,m[0],m[1]-.173,m[2],.065,.078,.065);
          lamps.push([m[0],m[1]-.18,m[2],.165,2.79]);
        }
      }
    }
    tether(wire,wireWeights);tether(pendants,pendantWeights);
  }
  if(dm){
    for(const [a,b,sag,lights] of [
      [[-9.65,7,30.73],[9.2,5.87,30.98],.62,false],
      [[-11.71,5.6,30.19],[8.33,6.8,32.33],1.22,true],
      [[-13.42,5.3,16.29],[14.13,5.61,18.42],1.84,true],
      [[-16.76,8.47,11.31],[-11.94,5.29,11.19],1.12,false],
      [[-33.41,5.64,17.92],[-21.45,7.19,13.76],1.79,true],
      [[-30.06,5.39,8.71],[-21.81,6.79,11.47],1.31,false],
      [[-31.62,5.65,8.86],[-21.84,6.87,11.47],1.54,false],
      [[-32.14,5.14,-7.38],[-36.19,5.45,-17.21],.95,true],
      [[-32.18,4.96,-7.18],[-36.04,5.11,-17.31],1.12,false],
      [[-17.16,4.83,-9.6],[-5.89,6.01,-13.21],.59,true],
      [[-25.37,8.74,-20.47],[-12.12,6.11,-24.94],1.43,false],
      [[-8.28,5.66,-24.83],[8.17,6.49,-24.77],1.42,true],
      [[19.94,5.42,-22.01],[15.07,7.41,-16.18],.88,false],
      [[12.6,5.91,7.92],[22.87,5.38,1.63],.92,false],
      [[20.56,5.77,26.82],[32.37,5.28,25.39],.76,true],
      [[27.7,5.55,-13.74],[35.2,8.14,-14.03],1.37,false],
      [[-10.87,8.55,2.73],[4.18,5.81,9.13],1.44,true],
      [[-10.93,8.84,2.97],[4.18,5.98,9.39],1.51,false]
    ])cable(a,b,sag,.025,lights);
    flowers(panel(-6.5,31,0),2.73,6.35,.221,1.38,1.22,false);
    flowers(panel(7.5,31,0),-3.49,6.24,.221,1.72,1.58,false);
    grate(panel(7.5,31,0),-3.84,.77,.758,true);
  }else if(map.site){
    const line=panel(5.75,15,0);
    grate(line,-2.083,.663,.88,true);
    grate(panel(.75,3.1,0),-1.833,.516,.832,false);
    grate(panel(-16.99,10,PI*.5),-1.747,.586,.748,true);
    line.line([-.8,6.453,.184],[2.75,6.453,.184],.018,IRON);
    for(const i of [-.8,2.75])line.line([i,6.453,0],[i,6.453,.207],.037,IRON);
    curtain('linen',...line.at(.86,5.972,.185),1.12,.96,0,0x927c6a);
    curtain('linen',...line.at(2.04,6.061,.185),.671,.785,0,0x3f6875);
    flowers(panel(-5.5,15,0),-2.27,5.94,.163,1.053,1.512,false);
    flowers(panel(5.75,15,0),-2.384,5.98,.139,1.294,1.063,false);
    flowers(panel(.75,3.1,0),2.394,3.263,.113,1.225,.711,false);
    flowers(panel(-3.3,-7,PI*.5),0,6.094,.13,2.11,1.4,false);
    flowers(panel(16.5,-1.7,0),1.2,6.174,.12,2.26,1.09,false);
    cable([-14.49,5.36,14.41],[-6.71,5.02,14.93],1.03,.024);
    cable([-7.96,5.63,14.95],[8.81,7.41,14.95],.79,.019);
    cable([-8.39,5.90,13],[8.63,6.08,10.36],.122,.029);
    cable([-17.21,3.16,8],[-8.23,5.42,8.48],.699,.028,true);
    cable([-20,5.81,-.51],[3.58,3.45,2.13],1.14,.026);
    cable([-20,5.62,-.53],[3.66,3.26,2.16],1.13,.021);
    cable([-11.85,4.51,4.63],[-13.55,3.28,-4.68],.88,.024,true);
    cable([-20.64,7.44,-8.13],[-5.47,5.89,-9.6],1.25,.04);
    cable([-9.91,4.84,-22.65],[8.61,4.82,-19.09],1.13,.027);
    cable([-9.95,4.75,-22.55],[8.41,4.89,-19.2],.87,.021);
    cable([9.11,5.81,3.11],[20.15,5.44,-4.11],1.85,.029);
    cable([9.19,5.03,3.11],[20.43,5.41,-4.16],1.41,.023);
    cable([-4.72,4.84,-5.18],[11.52,7.17,-10.9],1.52,.025,true);
    cable([9.34,4.87,-13.41],[9.43,4.91,-20.4],1.07);
  }else{
    grate(panel(0,-12,0),-6.586,1.112,1.263,true);
    grate(panel(8.875,-3,-PI*.5),1.817,.764,.734,true);
    const wall=panel(8.875,-3,-PI*.5);
    wall.box(1.817,.536,.098,1.014,.518,.095,IRON);
    wall.label('grid',1.817,.536,.152,.964,.474);
    wall.box(1.817,.827,.112,1.106,.037,.238,BEAM);
    curtain('rug1',5.31,5.42,-14.3,1.73,1.79,0);
    box(back,5.31,6.31,-14.3,2.02,.08,.105,BEAM);
    for(const s of [-1,1]){
      box(back,5.31+s*.909,6.31,-14.913,.049,.067,1.29,BEAM);
      box(back,5.31+s*.909,3.106,-14.825,.066,6.39,.068,BEAM);
    }
    cable([-10.88,5.39,1.16],[9.33,3.17,-1.74],.894,.026,true);
    cable([-11,5.89,-5.46],[9.38,3.17,-3.48],1.008);
  }
  // Wrack gathers in the lee of wall corners and at the foot of the arch.
  for(const block of map.blocks){
    if(block.kind!=='building'&&block.kind!=='wall'&&block.kind!=='pillar')continue;
    for(const s of [-1,1]){
      const x=block.x+(block.w*.5-.043)*s,z=block.z+block.d*.5;
      for(let j=0;j<14;j++){
        const u=x+(blossom()-.5)*2.34,v=z+.11+Math.pow(blossom(),2.49)*1.62;
        if(Math.abs(u)>W||Math.abs(v)>D||solid(u,.15,v))continue;
        const t=blossom()*TAU,r=blossom()*.086+.074;
        const at=(a,b)=>[u+r*(C(t)*a-S(t)*b),.005+Math.abs(b)*.012,v+r*(S(t)*a+C(t)*b)];
        const c=col(0xd99e6e).multiplyScalar(.69+blossom()*.71);
        quad(foliage,at(0,0),at(0,.61),at(1,.61),at(1,0),c);
        foliage.u.push(215,448,215,391,313,391,313,448);
      }
    }
  }
  bud.dispose();
  for(let i=0;i<foliage.u.length;i++)foliage.u[i]/=512;
  const leaves=finish(group,foliage,new T.MeshLambertMaterial({
    map:maps.periwinkle,vertexColors:true,alphaTest:.40,side:T.DoubleSide
  }));
  animate(leaves,'leaves',clock,detail);
  baked.lamps=lightField(lamps);
  baked.roofs=roofMap(map,awnings);
  const colored=()=>new T.MeshLambertMaterial({vertexColors:true});
  animate(finish(group,cloth,fabricMaterial(baked,atlas,maps)),'fabric',clock,detail,clothWeights);
  animate(finish(group,palms,colored()),'palms',clock,detail,palmWeights);
  animate(finish(group,boats,colored(),false,true),'boat',clock,detail,boatOrigins);
  animate(finish(group,wire,colored()),'wire',clock,detail,wireWeights);
  const lights=new T.MeshBasicMaterial({vertexColors:true});
  animate(finish(group,pendants,lights,false,false),'wire',clock,detail,pendantWeights);
  const glass=new T.MeshBasicMaterial({vertexColors:true});
  glass.onBeforeCompile=shader=>{
    shader.uniforms.pitting={value:maps.grime};
    shader.vertexShader='varying vec3 pane;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\npane=position;');
    shader.fragmentShader='varying vec3 pane;uniform sampler2D pitting;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
        vec2 st=vec2(pane.x+pane.z,pane.y);
        float salt=texture2D(pitting,st*4.221).g;
        float dust=texture2D(pitting,st*1.711).g;
        outgoingLight*=vec3(1.,.844,.646)*clamp((dust+salt)*1.47-.656,.24,1.275);
        #include <opaque_fragment>
      `);
  };
  finish(group,bulbs,glass,false,false);
  finish(group,wood,surface('cedar',maps,baked,detail));
  finish(group,cargo,surface('cedarX',maps,baked,detail));
  finish(group,wall,surface('ochre',maps,baked,detail));
  finish(group,brick,surface('white',maps,baked,detail));
  finish(group,fine,matFine);
  finish(group,back,new T.MeshLambertMaterial({vertexColors:true}),false,true);
  const decalMat=new T.MeshLambertMaterial({map:atlas.texture,alphaTest:.33});
  decalMat.onBeforeCompile=shader=>{
    shader.uniforms.rust={value:maps.patina};
    shader.uniforms.lanternVolume={value:baked.lamps};
    shader.vertexShader='varying vec3 decalPos;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n decalPos=position;');
    shader.fragmentShader='varying vec3 decalPos;uniform sampler2D rust;uniform highp sampler3D lanternVolume;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
        float patina=texture2D(rust,vec2(decalPos.x+decalPos.z,decalPos.y)*.45).g;
        float amount=texture(lanternVolume,decalPos*vec3(1./96.,1./8.,1./96.)+vec3(.5,.0,.5)).r;
        outgoingLight+=diffuseColor.rgb*amount*amount*vec3(2.9,1.13,.321);
        outgoingLight*=.166+1.47*patina;
        outgoingLight=mix(vec3(dot(outgoingLight,vec3(.24,.67,.09))),outgoingLight,.867);
        #include <opaque_fragment>
      `);
  };
  finish(group,labels,decalMat,false,true);
  const cityCulling=dm?sectors(group):null;
  const mirror=reflectionPass(scene,group,paving,baked);
  const squall=weather(group,baked,maps,vents);
  const flags=group.children.filter(o=>o.isMesh).map(o=>[o,o.castShadow,o.receiveShadow]);
  function setQuality(high){
    sun.castShadow=high;
    squall.setQuality(high);
    if(!high)baked.fade.value=0;
    detail.value=high?1:0;
    for(const [m,c,r] of flags){m.castShadow=c&&high;m.receiveShadow=r&&high}
    if(!high&&sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null}
  }
  setQuality(quality);
  return {
    group,lamps:baked.lamps,sun,
    reflect:mirror.reflect,
    update(dt,camera,g){
      cityCulling?.(camera,detail.value);
      rewards?.(dt,g);
      mirror.update(dt);
      squall.update(dt);
      if(group.userData.water)group.userData.water.material.uniforms.time.value+=dt;
    },
    setQuality,
    dispose(){
      group.removeFromParent();scene.fog=oldFog;scene.background=oldBg;
      const materials=new Set();
      group.traverse(o=>{if(o.isMesh){o.geometry.dispose();materials.add(o.material);if(o.customDepthMaterial)materials.add(o.customDepthMaterial)}});
      for(const m of materials)m.dispose();
      mirror.dispose();baked.roofs.dispose();baked.lamps.dispose();sun.dispose();atlas.texture.dispose();baked.ao.dispose();baked.marks.dispose();baked.shade.dispose();
    }
  };
}

// Shared lamp baking and wet-ground pass for the reactor hall.
export {lightField,reflectionPass}

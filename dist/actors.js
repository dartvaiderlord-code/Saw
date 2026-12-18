// Breakwater character rig. Local metre-scale pivots and geometry are built by art/unit.py.
import * as T from './lib/three.module.min.js'
import {GLTFLoader} from './lib/addons/loaders/GLTFLoader.js'
import {createViewmodel,poseTool} from './viewmodel.js'
import {eye as shotOrigin,hip as leanPivot,leanAngle} from './lean.js'
import {proneFit} from './prone.js'
import {releaseRig,updateRig,shockRig} from './ragdoll.js'
import {installationTool} from './device-tools.js'
import {createFlash,flash,pulse} from './flash.js'
import {groundY,fractureSystem} from './fracture.js'
import {weapons} from './balance.js'
import {duplet,hingeBarrels,serviceGrip,cartridgePose} from './duplet.js'
import {arsenal} from './arsenal.js'
import {kitLight,kitGLSL,fabricGLSL,unitLampGLSL} from './kit-light.js'

const {sin,cos,min,max,PI} = Math
const limit = (x,r=1)=>max(-r,min(r,x))
const damp = (a,b,f,dt)=>b+(a-b)*Math.exp(-f*dt)
const group=(root,x=0,y=0,z=0)=>{
  const o=new T.Group()
  root.add(o)
  o.position.set(x,y,z)
  return o
}
let cached
async function geometry(){
  const [gltf,pair]=await Promise.all([cached ||= new GLTFLoader().loadAsync(new URL('./assets/team.glb',import.meta.url).href),duplet()])
  const units=Object.fromEntries(gltf.scene.children.map(n=>[n.name,n.geometry]))
  return {...units,Gun10:pair.Field10,Feed10:pair.Feed10,Distant10:pair.Distant10}
}

// Field uniforms are shaded separately from the first-person kit. A compact
// per-vertex stream identifies the fabric, edge polish, articulated section and
// short-range occlusion baked by the Blender generator.
function fieldMaterial(){
  const mat=new T.MeshStandardMaterial({vertexColors:true,metalness:.1,roughness:1})
  const foe=mat.userData.foe={value:0}
  const hit=mat.userData.hit={value:0}
  const stains=mat.userData.stains={value:Array.from({length:8},()=>new T.Vector4(0,0,0,-1))}
  const gore=mat.userData.gore={value:1}
  const breach=mat.userData.breach={value:0}
  const torn=mat.userData.torn={value:new T.Vector4()}
  const phase=mat.userData.phase={value:0}
  const humidity=mat.userData.humidity={value:0}
  const blockers=mat.userData.blockers={value:Array.from({length:4},()=>new T.Vector4(0,0,0,0))}
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,kitLight,{humidity,blockers})
    shader.uniforms.unitEnemy=foe
    shader.uniforms.hitFlash=hit
    shader.uniforms.scars=stains
    shader.uniforms.blood=gore
    shader.uniforms.breach=breach
    shader.uniforms.torn=torn
    shader.uniforms.dyeLot=phase
    shader.vertexShader='attribute vec4 _paint; uniform float unitEnemy; uniform float dyeLot; varying vec4 vSurface; varying vec3 vLocal; varying vec3 lensNormal;\n'+shader.vertexShader.replace('#include <color_vertex>',`
      #include <color_vertex>
      vLocal=position;
      float m=_paint.x;
      lensNormal=normalMatrix*vec3(9.7*sign(position.x)*max(0.,abs(position.x)-.007),10.2*(position.y-.174),-1.);
      float zone=_paint.z;
      if(zone==1.&&mod(_paint.y,16.)>1.5)zone=15.;
      if(zone>=3. && determinant(mat3(modelMatrix))<0.)zone+=1.;
      vec3 tint=vec3(1.);
      if(m==2.)tint=mix(vec3(.16,.362,.511),vec3(.636,.224,.128),unitEnemy);
      if(m==4.)tint=mix(vec3(.222,.277,.315),vec3(.642,.557,.449),unitEnemy);
      if(m==5.)tint=mix(vec3(.351,.367,.292),vec3(.412,.333,.25),unitEnemy);
      if(m==6.)tint=mix(vec3(.292,.316,.329),vec3(.535,.483,.395),unitEnemy);
      if(m>3.5)tint*=1.+vec3(.07,.061,.043)*sin(dyeLot+m*3.);
      vColor.rgb=pow(vColor.rgb*tint,vec3(2.12));
      vSurface=vec4(m,mod(_paint.y,2.),zone,_paint.w/255.);
    `)
    shader.fragmentShader=`
      ${kitGLSL}
      ${fabricGLSL}
      uniform float hitFlash,blood,dyeLot,breach,humidity;
      uniform vec4 blockers[4];
      float jointShadow(vec3 p,vec3 n,vec4 occluder){
        vec3 delta=occluder.xyz-p;
        float d2=max(dot(delta,delta),.0001);
        float radius2=occluder.w*occluder.w;
        float influence=clamp(radius2/d2-.065,0.,1.);
        float facing=clamp(.39+.88*dot(delta,n)*inversesqrt(d2),0.,1.);
        return 1.-influence*facing*.81;
      }
      uniform vec4 torn;
      uniform vec4 scars[8];
      varying vec4 vSurface;
      varying vec3 vLocal; varying vec3 lensNormal;
      float yarnHash(vec3 p){
        vec3 h=fract(p*vec3(.1031,.103,.0973));
        h+=dot(h,h.yxz+33.33);
        return fract((h.x+h.y)*h.z);
      }
      float dyeNoise(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        vec3 b=vec3(i,dyeLot);
        return mix(mix(yarnHash(b),yarnHash(b+vec3(1.,0.,0.)),f.x),
              mix(yarnHash(b+vec3(0.,1.,0.)),yarnHash(b+vec3(1.,1.,0.)),f.x),f.y);
      }
      // The ballistic coating reflects a procedural sky, roofline, windows,
      // aerials and hanging cables in world space with a warm grazing tint.
      vec3 coatedLens(vec3 N,vec3 V,vec3 materialTone,float rain){
        vec3 R=normalize((vec4(reflect(-V,N),0.)*viewMatrix).xyz);
        float angle=atan(R.x,R.z);
        vec2 uv=vec2(angle,R.y);
        float cloud=dyeNoise(uv*vec2(4.,8.))*.65+dyeNoise(uv*vec2(7.,19.))*.35;
        float grazing=pow(1.-clamp(dot(N,V),0.,1.),2.);
        float sunset=pow(max(0.,dot(R,kitSun)),19.);
        vec3 lower=vec3(.039,.011,.006)*(.52+.38*cloud);
        vec3 sky=mix(vec3(.114,.049,.021),vec3(.036,.024,.044),smoothstep(.0,.49,R.y));
        sky*=.29+.98*cloud;
        sky+=vec3(.27,.094,.021)*sunset;
        vec3 result=mix(lower,sky,smoothstep(-.075,.008,R.y));
        float block=(angle+.011)*5.3;
        float id=floor(block);
        float seed=yarnHash(vec3(id,2.,4.));
        float high=.025+seed*.225;
        float door=fract(block);
        high+=.032*step(.6,door)*step(door,.73)*step(.32,seed);
        high+=.085*step(abs(door-.34),.009)*step(.57,seed);
        float wall=smoothstep(-.125,-.102,R.y)*(1.-smoothstep(high-.003,high+.003,R.y));
        vec3 shadowed=vec3(.011,.005,.006)*(.35+seed);
        shadowed+=vec3(.079,.029,.01)*sunset*step(.69,door);
        result=mix(result,shadowed,wall);
        vec2 p=vec2(block*4.,(high-R.y)*11.);
        vec2 pane=abs(fract(p)-.5);
        float window=(1.-smoothstep(.13,.185,pane.x))*(1.-smoothstep(.148,.235,pane.y));
        float lit=smoothstep(.72,.86,yarnHash(vec3(floor(p),15.)));
        result+=wall*window*lit*vec3(.493,.145,.019);
        float line=abs(R.y-.176+.059*cos(4.7*angle));
        result*=.48+.52*smoothstep(.0012,.004,line);
        float glint=pow(max(0.,dot(R,kitSun)),330.);
        result+=kitSunTint*glint*.81;
        result+=vec3(.085,.012,.014)*grazing;
        result+=materialTone*.14;
        result+=vec3(.109,.065,.037)*rain;
        return result;
      }
    `+shader.fragmentShader
     .replace('#include <roughnessmap_fragment>',`
       #include <roughnessmap_fragment>
       float sizeF=length(fwidth(vLocal));
       float detail=1.-smoothstep(.00045,.0045,sizeF);
       float grain=mix(.5,yarnHash(floor(vLocal*1300.)),.24+.76*detail);
       float metal=1.-step(.4,abs(vSurface.x-1.));
       float scratch=step(.994,grain)*metal;
       float edgeWear=metal*vSurface.y*smoothstep(.53,.98,grain);
       vec2 uv=vec2(dot(vLocal,vec3(.82,.32,-.64)),dot(vLocal,vec3(-.14,.91,.46)));
       float wear=dyeNoise(uv*55.);
       float textile=step(3.5,vSurface.x)*step(vSurface.x,6.5);
       float cord=0.;
       if(textile>.5){
         // Printed areas span broad colour patches and fibres that pick up
         // dye differently along the grain of the cloth.
         float fleck=dyeNoise(uv*97.+wear*1.17);
         float fabric=dyeNoise(uv*12.)*.55+dyeNoise(uv*29.)*.24+wear*.09+fleck*.12;
         cord=ripstop(uv,sizeF);
         diffuseColor.rgb*=.842+.25*fleck+.29*cord;
         vec3 pattern=mix(vec3(.4,.42,.37),vec3(.98,1.,1.),smoothstep(.325,.361,fabric));
         pattern=mix(pattern,vec3(1.33,1.21,1.08),smoothstep(.62,.648,fabric));
         pattern=mix(pattern,vec3(.41,.37,.31),smoothstep(.742,.757,fabric));
         diffuseColor.rgb*=mix(vec3(1.),pattern,vSurface.x==5.?.22:.78);
       }
       float meshZone=floor(vSurface.z+.5);
       if(meshZone==1.&&breach>.5){
         float aperture=length((vLocal.xy-vec2(0.,.215))/vec2(.13,.14));
         float lip=aperture+.094*(wear-.51)+.018*(grain-.5);
         if(lip<1.)discard;
         float ragged=1.-smoothstep(.98,1.12,lip);
         float soaked=1.-smoothstep(1.09,1.55,lip+.17*wear);
         diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.39,.047,.03),soaked);
         diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.136,.008,.003)*(.4+grain),ragged);
         roughnessFactor=mix(roughnessFactor,.385,soaked);
       }
       if(meshZone==15.)meshZone=1.;
       if(meshZone>=3.&&meshZone<15.&&blood>.5){
         float cut=meshZone<9.?(mod(meshZone,2.)>.5?torn.y:torn.x):(mod(meshZone,2.)>.5?torn.w:torn.z);
         if(cut>.5){
           float y=vLocal.y;
           float d=meshZone<5.?min(abs(y-.04),abs(y+.398)):
                   meshZone<7.?abs(y-.039):
                   meshZone<9.?1.:
                   meshZone<11.?min(abs(y-.056),abs(y+.314)):
                   meshZone<13.?min(abs(y-.033),abs(y+.254)):abs(y-.008);
           float bloodLine=d+.037*(wear-.49)+.01*grain;
           float seep=1.-smoothstep(.014,.093,bloodLine);
           diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.61,.054,.018),seep);
           diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.166,.006,.003)*(.32+.82*grain),1.-smoothstep(.009,.029,bloodLine));
           roughnessFactor=mix(roughnessFactor,.33,seep);
         }
       }
       float yarn=(sin(dot(uv,vec2(2510.,132.)))*sin(dot(uv,vec2(72.,2900.))))*(1.-smoothstep(.0005,.003,sizeF));
       float visibility=.12+.88*pow(max(vSurface.w,.0),1.31);
       roughnessFactor=min(roughnessFactor,mix(.89,.5,metal)+.19*(grain-.5)-scratch*.24);
       diffuseColor.rgb*=visibility*(.82+.15*grain+.21*wear+.1*yarn);
       diffuseColor.rgb+=vec3(.126,.123,.114)*(scratch+edgeWear);
       roughnessFactor-=.09*edgeWear;
       float woven=step(7.5,vSurface.x);
       if(woven>.5){
         float band=step(8.5,vSurface.x);
         vec2 knitUV=vec2(vLocal.x+.24*vLocal.z,vLocal.y-.18*vLocal.z);
         float fray=dyeNoise(knitUV*vec2(187.,318.));
         float diagonal=sin(dot(knitUV,vec2(510.,370.))+fray*.51);
         float herringbone=sin(dot(knitUV,vec2(597.,-530.))+.55*diagonal);
         float nap=sin(knitUV.x*1825.)*cos(knitUV.y*1940.+2.3*diagonal);
         float detailed=1.-smoothstep(.0008,.0032,sizeF);
         float chambray=.78+.49*fray+.33*grain;
         float denim=.75+.21*herringbone*diagonal*(.3+.7*detail)+.28*nap*detailed;
         diffuseColor.rgb*=chambray*denim;
         diffuseColor.rgb*=mix(1.,.79+.41*smoothstep(.27,.59,dyeNoise(knitUV*78.)),band);
         diffuseColor.rgb*=mix(1.,1.-.41*smoothstep(.79,.98,diagonal),band);
         roughnessFactor=.987;
       }
       if(meshZone>=3. && meshZone<9.){
         // Ground grime is strongest along the sole, then fades into the gaiter.
         float dirt=(meshZone>6.5?.7:(meshZone>4.5?.24:.08))*wear;
         diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.074,.05,.031),dirt*.68);
       }
       float upward=smoothstep(.15,.83,dot(normalize(vNormal),viewMatrix[1].xyz));
       float wet=humidity*visibility*(.48+.52*upward);
       float dusting=wet*upward*smoothstep(.57,.87,wear+.4*(grain-.5))*max(0.,-kitClimate);
       wet*=kitClimate<-.5?.32:1.;
       diffuseColor.rgb*=1.-wet*(.061+.21*max(textile,woven));
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.56,.64,.71),dusting*.42);
       roughnessFactor=mix(roughnessFactor,.24+.34*max(textile,woven),wet*.71);
       for(int j=0;j<8;j++){
          vec4 wound=scars[j];
          if(abs(wound.w-meshZone)>.1)continue;
          vec3 q=vLocal-wound.xyz;
          float d=length(q);
          if(d>.094)continue;
          float fiber=dyeNoise(uv*164.);
          float edge=d*(.73+.44*fiber+.28*wear);
          float dampness=(1.-smoothstep(.024,.068,edge))*blood;
          vec3 soaked=mix(diffuseColor.rgb*vec3(.55,.085,.044),vec3(.135,.006,.003),.64);
          diffuseColor.rgb=mix(diffuseColor.rgb,soaked,dampness);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.193,.129,.072),(.45+.42*grain)*(1.-smoothstep(.010,.015,edge)));
          diffuseColor.rgb*=mix(.044,1.,smoothstep(.007,.011,edge));
          roughnessFactor=mix(roughnessFactor,.41,dampness);
       }
     `)
     .replace('#include <metalnessmap_fragment>',`
       #include <metalnessmap_fragment>
       metalnessFactor=(.04+metal*.49)*(1.-dusting);
     `)
     .replace('#include <normal_fragment_maps>',`
       #include <normal_fragment_maps>
       // The tangent directions come from the projected cloth surface.
       // No additional normals atlas or UV seam is required.
       float drape=(.11*wear+.115*cord+.11*yarn+.058*(grain-.5))*max(textile,woven);
       vec3 surfaceX=normalize(dFdx(vViewPosition)+vec3(1.e-10));
       vec3 surfaceY=normalize(dFdy(vViewPosition)+vec3(1.e-10));
       normal=normalize(normal+surfaceX*dFdx(drape)+surfaceY*dFdy(drape));
     `)
     .replace('#include <opaque_fragment>',`
       float fresnel=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
       vec3 sky=mix(vec3(.16,.12,.086),vec3(.18,.235,.29),clamp(.5+.5*normal.y,0.,1.));
       outgoingLight+=diffuseColor.rgb*(vSurface.x==2.?.26:.068);
       outgoingLight+=sky*(fresnel*.42+.058)*mix(.13,1.,metal);
       if(abs(vSurface.x-7.)<.1){
         vec3 N=normalize(lensNormal);
         float droplets=humidity*smoothstep(.72,.94,grain);
         outgoingLight=coatedLens(N,normalize(vViewPosition),diffuseColor.rgb,droplets);
       }else if(vSurface.x>7.5){
         outgoingLight=mix(outgoingLight,outgoingLight-reflectedLight.directSpecular-reflectedLight.indirectSpecular,.84);
         outgoingLight+=diffuseColor.rgb*fresnel*.14;
       }
       ${unitLampGLSL}
       vec3 unitN=mat3(transpose(viewMatrix))*normal;
       vec3 skylight=mix(vec3(.129,.099,.085),vec3(.232,.28,.36),.5+.5*unitN.y);
       outgoingLight+=fibreRim(diffuseColor.rgb,skylight,fresnel,visibility,wet)*max(textile,woven);
       if(blockers[0].w>.0){
         float shade=1.;
         if(meshZone!=1.)shade*=jointShadow(kitPoint,unitN,blockers[0]);
         if(meshZone!=2.)shade*=jointShadow(kitPoint,unitN,blockers[1]);
         if(meshZone!=11.)shade*=jointShadow(kitPoint,unitN,blockers[2]);
         if(meshZone!=12.)shade*=jointShadow(kitPoint,unitN,blockers[3]);
         outgoingLight*=max(.34,shade);
       }
       outgoingLight+=vec3(.095,.044,.026)*hitFlash;
       #include <opaque_fragment>
     `)
  }
  return mat
}

// Distant intact uniforms are rigidly skinned in one draw. Keep the actual
// animated hierarchy as the source for hit locations, equipment and effects.
// Far meshes use shared geometry, baked fabric tints and one palette per rig.
const joints=['Body','Head','Thigh','Shin','Boot','Sleeve','Forearm','Hand',
              'Thigh','Shin','Boot','Sleeve','Forearm','Hand']
function distantUniform(models,team,helmet){
  const pos=[],nrm=[],rgb=[],bones=[],indices=[],kit=[]
  const dye=team?[[.636,.224,.128],[.642,.557,.449],[.412,.333,.25],[.535,.483,.395]]:
                 [[.16,.362,.511],[.222,.277,.315],[.351,.367,.292],[.292,.316,.329]]
  for(let id=0;id<joints.length;id++){
    const g=models['Far'+(id===1&&!helmet?'Raider':joints[id])]
    const {position:p,normal:n,color:c,_paint:m}=g.attributes
    const base=pos.length/3,mirror=id>=2&&id<=7
    for(let i=0;i<p.count;i++){
      pos.push(p.getX(i),p.getY(i),p.getZ(i))
      nrm.push(n.getX(i),n.getY(i),n.getZ(i))
      bones.push(id)
      kit.push(m.getY(i)>>4)
      const fabric=m.getX(i)
      const tone=fabric===2?dye[0]:fabric>=4&&fabric<=6?dye[fabric-3]:null
      const ao=.32+.68*m.getW(i)/255
      const light=ao*(fabric===2?1.12:fabric<4?.97:.87)
      rgb.push(light*(c.getX(i)*(tone?.[0]??1))**2.12,
               light*(c.getY(i)*(tone?.[1]??1))**2.12,
               light*(c.getZ(i)*(tone?.[2]??1))**2.12)
    }
    for(let j=0;j<g.index.count;j+=3){
      indices.push(base+g.index.getX(j),base+g.index.getX(j+(mirror?2:1)),base+g.index.getX(j+(mirror?1:2)))
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('normal',new T.Float32BufferAttribute(nrm,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geo.setAttribute('loadTier',new T.Uint8BufferAttribute(kit,1))
  geo.setAttribute('jointNo',new T.Uint8BufferAttribute(bones,1))
  geo.setIndex(indices)
  geo.boundingSphere=new T.Sphere(new T.Vector3(0,.92,0),1.25)
  return geo
}
function crowdRig(r,own){
  const {base,body,limbs:l,head}=r
  const bones=[body,head,l.ll,l.lk,l.lt,l.la,l.lf,l.lh,l.rl,l.rk,l.rt,l.ra,l.rf,l.rh]
  const tier=new T.Vector2()
  const palette=bones.map(()=>new T.Matrix4())
  const material=own(new T.MeshLambertMaterial({vertexColors:true}))
  material.onBeforeCompile=shader=>{
    shader.uniforms.equipment={value:tier}
    shader.uniforms.unitBones={value:palette}
    Object.assign(shader.uniforms,kitLight)
    shader.fragmentShader=kitGLSL+shader.fragmentShader.replace('#include <opaque_fragment>',`
      ${unitLampGLSL}
      #include <opaque_fragment>
    `)
    shader.vertexShader='attribute float jointNo,loadTier;uniform vec2 equipment;uniform mat4 unitBones[14];\n'+shader.vertexShader
      .replace('#include <beginnormal_vertex>',`
        #include <beginnormal_vertex>
        mat4 pose=unitBones[int(jointNo)];
        objectNormal=mat3(pose)*objectNormal;
      `)
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        if(loadTier==4.){
          transformed=(transformed-vec3(0.,.363,.116))*(vec3(1.)+vec3(.194,.34,.28)*(equipment.y-2.))+vec3(0.,.363,.116);
          if(equipment.y==0.)transformed=vec3(0.);
        }else if(loadTier>equipment.x)transformed=vec3(0.);
        transformed=(pose*vec4(transformed,1.)).xyz;
      `)
  }
  const skin=new T.Mesh(body.geometry,material)
  skin.visible=false
  base.add(skin)
  function apply(geometry){
    if(!!geometry!==skin.visible){
      skin.visible=!!geometry
      for(const b of bones)b.layers.mask=geometry?0:1
    }
    if(!geometry)return
    skin.geometry=geometry
    tier.set(r.vest,r.pack)
    // Current matrices are relative to the actor's position. No inversion of
    // a distant world transform and no bone texture update is necessary.
    for(let i=0;i<bones.length;i++){
      const b=bones[i]
      if(b.matrixAutoUpdate)b.updateMatrix()
      palette[i].copy(b.matrix)
      const joint=i<2?0:(i-2)%3
      if(i)palette[i].premultiply(palette[joint?i-1:0])
    }
  }
  return apply
}

// A ram-air canopy. Each cell has lower and upper skins, open intakes,
// reinforced ribs, steering lines and two webbing risers. All cords and
// cells share one draw, including the moving trailing edge.
function canopyGeometry(far){
  const pos=[],rgb=[],idx=[]
  const V=T.Vector3,steps=far?3:6,n=far?5:13,cells=11
  const colours=new Map()
  function vertex(p,c,v){
    let tone=colours.get(c)
    if(!tone){tone=new T.Color(c);colours.set(c,tone)}
    rgb.push(tone.r*v,tone.g*v,tone.b*v)
    pos.push(p.x,p.y,p.z)
    return pos.length/3-1
  }
  function quad(a,b,c,d,flip=false){
    if(flip)idx.push(a,c,b,a,d,c)
    else idx.push(a,b,c,a,c,d)
  }
  const fibre=0x9a9677,hem=0x252928,straps=0x414338,warning=0xd79038
  function line(a,b,width,c,sides=3){
    const from=pos.length/3
    const axis=new V().subVectors(b,a).normalize()
    const tangent=new V(abs(axis.x)>.8?0:1,abs(axis.x)>.8?1:0,0).cross(axis).normalize()
    const normal=new V().crossVectors(axis,tangent)
    for(let i=0;i<sides;i++){
      const d=tangent.clone().multiplyScalar(width*cos(i*2*PI/sides)).addScaledVector(normal,width*sin(i*2*PI/sides))
      vertex(a.clone().add(d),c,1)
      vertex(b.clone().add(d),c,1)
      const l=from+2*i,h=from+2*((i+1)%sides)
      quad(l,h,h+1,l+1)
    }
  }
  const abs=Math.abs
  function section(i,u,t,face){
    const a=2*(i+u)/cells-1,theta=a*1.04
    const chord=1-.172*a*a
    const arc=.06+.30*sin(PI*t**.68)
    const normal=sin(PI*u)
    const belly=(.176*(1-t)+.131*sin(PI*t)+.101*normal*(1-t*t))*face
    const y=6.27+arc+.184*t+belly*chord
    const curvature=(y-1.6)*sin(theta)
    return new V(curvature,1.6+(y-1.6)*cos(theta),(t-.46)*2.87*chord+.175*a*a)
  }
  function top(i,u,t,f){return section(i,u,t,f)}
  for(let i=0;i<cells;i++){
    const band=Math.abs(i-5)
    for(const f of [-1,1]){
      const offset=pos.length/3
      for(let j=0;j<=steps;j++)for(let k=0;k<=n;k++){
        const u=j/steps,t=k/n
        const stripe=abs(t-(.31+band*.063+u*.026))<.095
        let paint=band===5?0x273136:band===4?0xb64823:band===3?0xddbd86:band%2?0x405148:0x506057
        if(stripe&&band<3)paint=band===0?0xd37433:0x242d2b
        if(k===n)paint=0x202827
        const v=vertex(section(i,u,t,f),paint,(.69+.31*sin(PI*u))*(f>0?1:.89))
        if(j&&k)quad(v-n-2,v-n-1,v,v-1,f<0)
      }
    }
    for(const u of i===cells-1?[0,1]:[0]){
      const side=i===0||u===1?hem:0x6a6b55
      for(let k=0;k<=n;k++){
        const f=k/n,upper=section(i,u,f,1),lower=section(i,u,f,-1)
        const v=vertex(lower,side,.7)
        vertex(upper,side,.94)
        if(k)quad(v-2,v,v+1,v-1)
        if(!far&&k>0){
          line(section(i,u,(k-1)/n,1),upper,.007,hem)
          line(section(i,u,(k-1)/n,-1),lower,.005,hem)
        }
      }
      const s=i+u<cells/2?-1:1
      const knot=new V(s*.322,2.38,-.024)
      const split=new V(s*(.29+abs((i+u)/cells-.5)*1.78),3.12,.032)
      if(!far){
        line(knot,split,.0045,fibre)
        for(const t of [.125,.443,.812])line(split,section(i,u,t,-1),.0062,fibre)
        if(i===0||u===1)line(new V(s*.319,1.96,-.185),section(i,u,1,-1),.006,warning)
      }else if(i%2===0||u===1){
        line(knot,section(i,u,.25,-1),.014,fibre)
        line(knot,section(i,u,.81,-1),.014,fibre)
      }
    }
    if(!far){
      for(let j=1;j<=steps;j++){
        const a=(j-1)/steps,b=j/steps
        line(top(i,a,0,1),top(i,b,0,1),.009,hem)
        line(top(i,a,0,-1),top(i,b,0,-1),.008,hem)
        line(top(i,a,1,1),top(i,b,1,1),.008,hem)
      }
    }
  }
  for(const s of [-1,1]){
    for(const z of [-.082,.091]){
      const harness=new V(s*.134,1.381,z)
      const knob=new V(s*.293,1.953,z-.073)
      line(harness,knob,.019,straps,5)
      line(knob,new V(s*.322,2.38,-.024),.014,straps,4)
      if(!far)line(knob,knob.clone().add(new V(.02*s,.091,0)),.021,warning,6)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geo.setIndex(idx);geo.computeVertexNormals()
  return geo
}
function canopyMaterial(){
  const m=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  const pose=m.userData.sail={value:new T.Vector4(0,1,0,0)}
  m.onBeforeCompile=shader=>{
    shader.uniforms.flight=pose
    shader.vertexShader='uniform vec4 flight;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float raised=smoothstep(1.48,4.0,position.y);
      float tip=abs(position.x)*.238;
      float trailing=smoothstep(-.4,1.48,position.z);
      float bank=flight.z*position.x;
      float ripple=sin(position.x*4.3+flight.x*6.6+position.z*2.7)*.033;
      transformed.y+=raised*(ripple*(.09+trailing)+bank*.095-.172*abs(bank)*trailing);
      transformed.x+=raised*(flight.z*.613+sin(flight.x*1.59)*.1);
      transformed.y+=raised*.23*tip*(1.-flight.y);
      transformed.x*=mix(.083,1.,flight.y);
      transformed.z*=mix(.11,1.,flight.y);
      transformed.y=1.42+(transformed.y-1.42)*min(1.,.04+flight.y*1.83);
      transformed.z+=raised*(.26*sin(flight.x*.84)+flight.w);
    `)
  }
  return m
}

export async function createActors(scene,camera){
  const [models,fpModels]=await Promise.all([geometry(),arsenal()])
  const crowd=group(scene)
  const weaponScene=new T.Scene()
  const weaponCamera=new T.PerspectiveCamera(54,1,.019,3)
  const resources=[]
  function own(r){resources.push(r);return r}
  const {flareGeo,flareMats}=createFlash(own)
  const blob=own(new T.CircleGeometry(.57,12))
  blob.rotateX(-PI/2)
  const colors=[]
  for(let i=0;i<blob.attributes.position.count;i++)colors.push(0,0,0,i===0?.85:0)
  blob.setAttribute('color',new T.Float32BufferAttribute(colors,4))
  const shade=own(new T.MeshBasicMaterial({transparent:true,depthWrite:false,vertexColors:true}))
  const light=new T.DirectionalLight(0xffedd3,2.7)
  light.position.set(-2,3,1)
  const rim=new T.DirectionalLight(0xcce3fe,2.15)
  rim.position.set(1,2,-3)
  const flashLight=new T.PointLight(0xff8536,0,1.3,1.3)
  weaponScene.add(light,rim,new T.HemisphereLight(0xfff8eb,0xe5ccac,1.62),flashLight)
  function piece(parent,name,mat,x=0,y=0,z=0){
    const mesh=new T.Mesh(models[name],mat)
    mesh.position.set(x,y,z)
    parent.add(mesh)
    return mesh
  }
  // Distinct meshes are cloned at their current pose on detachment. Fragments do
  // not participate in hit detection and are scoped to their owner's round.
  const pieces=group(scene)
  const {fragments,animateFragments,wound,detach,torso,bodyShape}=fractureSystem(pieces,models,own)
  const V=T.Vector3, Q=T.Quaternion
  const downAxis=new V(0,-1,0),yAxis=new V(0,1,0)
  const rotation=new Q(),align=new Q(),tmp=new V()
  const point=new V(),pole=new V(),delta=new V(),unit=new V(),joint=new V(),local=new V()
  // Solve the elbow from shoulder, palm and an outward pole vector.
  const vertical=new V(),planar=new V(),pivotHeight=new V()
  function arms(arm,forearm,s,handX,handY,handZ,bent,relax,fall){
    point.set(handX,handY,handZ)
    delta.copy(point).sub(arm.position).clampLength(.059,.644)
    const length=max(.001,delta.length())
    unit.copy(delta).divideScalar(length)
    pole.set(s*(.55+bent*.28),-.87,.55+relax*.14)
    pole.addScaledVector(unit,-pole.dot(unit)).normalize()
    const upper=.299, lower=.313
    const mid=min(upper,max(.05,(upper*upper-lower*lower+length*length)/(2*length)))
    const spread=Math.sqrt(max(.00009,upper*upper-mid*mid))*(1-relax*.74)
    // When the hand comes down, solve the remaining elbow swivel on its
    // circle of reach. This keeps both sleeves on the near side of the floor.
    if(fall>.01){
      const body=arm.parent
      vertical.copy(yAxis).applyQuaternion(align.copy(body.quaternion).invert())
      const center=vertical.dot(pivotHeight.copy(arm.position).addScaledVector(unit,mid))+body.position.y
      vertical.addScaledVector(unit,-vertical.dot(unit))
      const reach=vertical.length()*spread
      if(reach>.0001){
        vertical.normalize()
        planar.crossVectors(unit,vertical)
        const height=limit((.068-center)/reach)
        planar.multiplyScalar(s*Math.sqrt(max(0,1-height*height)))
        planar.addScaledVector(vertical,height)
        pole.lerp(planar,fall).normalize()
      }
    }
    joint.copy(unit).multiplyScalar(mid).addScaledVector(pole,spread)
    const len=joint.length()
    arm.quaternion.setFromUnitVectors(downAxis,unit.copy(joint).normalize())
    arm.scale.set(s,len/.3,1)
    forearm.position.set(0,-.3,0)
    local.copy(delta).sub(joint).applyQuaternion(align.copy(arm.quaternion).invert()).divide(arm.scale)
    forearm.scale.y=local.length()/.312
    forearm.quaternion.setFromUnitVectors(downAxis,local.normalize())
  }
  const ray=new T.Raycaster(),enter=new V(),dir=new V(),scarPoint=new V()
  function garmentImpact(r,event){
    const tag=event.zone, side=tag[0], L=r.limbs
    const chosen=tag==='body'?[r.body]:tag==='head'?[r.head]:
      tag.endsWith('a')?[L[tag],L[side+'f'],L[side+'h']]:[L[tag],L[side+'k'],L[side+'t']]
    r.base.updateWorldMatrix(true,true)
    dir.set(event.dx??-sin(r.actor.yaw),event.dy??0,event.dz??-cos(r.actor.yaw)).normalize()
    enter.set(event.x,event.y,event.z).addScaledVector(dir,-.48)
    ray.set(enter,dir)
    ray.far=1.5
    const hits=ray.intersectObjects(chosen,false)
    const slot=r.mat.userData.stains.value[r.scar++%8]
    let part=hits[0]?.object
    if(part){
      scarPoint.copy(hits[0].point)
      part.worldToLocal(scarPoint)
    }else{
      // The hitboxes deliberately include some empty space for moving joints.
      // Anchor grazing impacts at the nearest vertex of the credited part.
      let nearest=Infinity
      for(const mesh of chosen){
        const p=mesh.geometry.attributes.position
        local.set(event.x,event.y,event.z)
        mesh.worldToLocal(local)
        for(let i=0;i<p.count;i++){
          const d=tmp.fromBufferAttribute(p,i).distanceToSquared(local)
          if(d<nearest){nearest=d;part=mesh;scarPoint.copy(tmp)}
        }
      }
    }
    r.lastWound={event,node:part,local:scarPoint.clone()}
    const index=part.geometry.attributes._paint.getZ(0)
    slot.set(scarPoint.x,scarPoint.y,scarPoint.z,index+Number(index>=3&&part.matrixWorld.determinant()<0))
  }

  const upperAxis=new V(0,-.377,-.02).normalize(), lowerAxis=new V(.005,-.34,.028).normalize()
  const bootPose=new T.Matrix4(),parentPose=new T.Matrix4(),mirrorBoot=new V()
  const hip=new V(),ankle=new V(),stretch=new V(),qUpper=new Q(),footSpin=new Q(),footEuler=new T.Euler()
  const mix=(a,b,t)=>a+(b-a)*t
  const smooth=t=>(t=min(1,max(0,t)),t*t*(3-2*t))
  // Drive the gait with measured travel. On contact, remember each boot's
  // world-space landing position and toe angle until that leg is lifted.
  // This keeps the supporting foot in place during strafes, turns and bursts.
  function advanceGait(r,a,dx,dz,dt){
    const speed=Math.hypot(dx,dz)/max(.0001,dt)
    const moving=a.alive&&!a.dummy&&!a.vault&&!a.airborne
    const travel=moving&&speed<10?Math.hypot(dx,dz):0
    const pace=moving?min(8.4,travel>0?speed:a.speed||0):0
    // Keep planted feet tied to real displacement while torso mass catches up.
    // Acceleration produces a forward push; braking produces a shoulder check.
    const accel=limit((pace-r.pace)/3.75)
    r.launch=damp(r.launch,accel,14,dt)
    r.pace=damp(r.pace,pace,10,dt)
    const walk=min(1,pace/3.15)
    r.rush=smooth((r.pace-2.42)/5.39)
    r.bound=smooth((r.pace-2.17)/2.25)
    r.bank=damp(r.bank,limit(r.rotary*.23)*r.rush,8,dt)
    // Very small corrections are taken up at the hip. Only a deliberate
    // turn lifts a boot. Store the turn in world space across +/-pi.
    const twistError=Math.atan2(sin(a.yaw-r.footYaw),cos(a.yaw-r.footYaw))
    if(!moving||travel>.001||a.rope){
      r.footYaw=a.yaw
      r.pivotTime=0
    }else if(Math.abs(twistError)>.39&&r.pivotTime<=0){
      r.pivotTime=.41
      r.pivotLead=twistError>0?-1:1
    }
    r.pivotTime=max(0,r.pivotTime-dt)
    if(r.pivotTime>0)r.footYaw+=twistError*(1-Math.exp(-dt*13))
    r.hipLag=moving?limit(r.footYaw-a.yaw-2*PI*Math.round((r.footYaw-a.yaw)/(2*PI)),.48):0
    const pivot=r.pivotTime>0?1:0
    const armed=!a.sprint&&!a.vault&&(a.target||r.shotAge<.42||a.burst>0)
    const sights=moving&&armed&&!a.reload&&!a.progress
    r.sight=damp(r.sight,sights?1:0,sights?17:10,dt)
    const rapid=moving&&!armed&&!a.reload&&!a.progress&&!a.stance
    const lowReady=.43*smooth((pace-1.82)/1.71)+.57*smooth((pace-3.57)/3.8)
    r.sprint=damp(r.sprint,rapid?lowReady:0,rapid?9:17,dt)
    r.air=damp(r.air,moving&&a.airborne&&!a.vault&&!a.flight?1:0,16,dt)
    r.vault=a.vault?.progress||0
    r.hurdle=envelope(r.vault,.01,.28,.66,1)
    r.landing=damp(r.landing,0,9,dt)
    if(a.airborne||a.vault)r.footL.lock=r.footR.lock=false
    r.turnStep=damp(r.turnStep,pivot,12,dt)
    r.walk=damp(r.walk,moving?walk:0,15,dt)
    const side=Math.abs(r.side)
    const lower=limit(Math.atan2(r.side*(r.forward<-.38?1:-1),max(.04,Math.abs(r.forward))),.83)
    r.twist=damp(r.twist,lower*r.walk-.046*r.rotary+.84*r.hipLag*(1-r.walk),11,dt)
    // A runner has two aerial phases per stride. Decrease ground contact
    // time as speed increases, rather than spinning the feet faster and
    // faster. Full sprint covers about 3.1 m in one left/right cycle.
    const cross=side*.105+max(0,-r.forward)*.10
    const cycleLength=(1-.22*r.kneel-.43*r.prone)*(1.12+.42*smooth(pace/3.15)+1.56*smooth((pace-2.83)/4.97))*(1-cross)
    const reach=(.286+.046*r.bound-.081*side-.039*max(0,-r.forward))*Math.sqrt(r.walk)
    r.support=min(.562,max(.194,2*reach/cycleLength))
    r.halfStep=.5*r.support*cycleLength
    // Keep alternating on a pivot or a stop so the feet can square up.
    let phase=travel/cycleLength+dt*r.turnStep*2.18
    if(!travel&&r.walk>.018)phase=max(phase,1.67*dt)
    r.gait=(r.gait+phase*2*PI)%(PI*2)
    if(!travel&&r.walk<.018&&r.turnStep<.04)r.footL.lock=r.footR.lock=false
    const stance=r.gait-PI*r.support
    r.stroke=cos(stance)
    r.swing=sin(stance)
    r.heave=cos(2*stance-.18)
    // Lag the upper body a little behind every foot strike.
    r.pump=damp(r.pump,cos(stance-.11),24,dt)
    if(a.weapon!==r.gunIndex){
      r.gunIndex=a.weapon
      r.swapAge=0
      r.shotAge=10
    }
    r.shotAge+=dt
    r.swapAge+=dt
  }
  function footTarget(r,s,walk,plant,trauma,t){
    const a=r.actor
    const foot=s<0?r.footL:r.footR
    const phase=(r.gait/(2*PI)+(s<0?.5:0))%1
    const turning=r.pivotTime>0&&walk<.07
    const turnU=min(1,max(0,(.41-r.pivotTime-(r.pivotLead===s?0:.194))/.216))
    const u=turning?turnU:max(0,(phase-r.support)/(1-r.support))
    const swing=sin(u*PI)
    const weight=max(walk,r.turnStep)*(1-t)
    const ang=(r.twist*(1-.44*Math.abs(r.side)*walk)+.33*r.hipLag*(1-walk))*(1-t),sn=sin(ang),cs=cos(ang)
    const width=(a.dummy?.139:.168-.026*walk-.044*r.rush+.051*Math.abs(r.side)*walk)+.014*r.stance+.031*plant
    const stagger=a.dummy?.024+.036*r.stance:(.109+.021*r.stance)*(1-.68*walk)+.091*plant
    const x0=s*(width*cs+stagger*sn),z0=s*(stagger*cs-width*sn)
    const idleYaw=ang-s*(.136+.071*plant)-.16*r.side*walk
    const step=r.halfStep*(1-t)
    const fx=r.side,fz=-r.forward
    const base=a.yaw,sb=sin(base),cb=cos(base)
    let x=x0,z=z0,yaw=idleYaw
    if(turning){
      if(!foot.turn){
        foot.turn={yaw:base+r.hipLag}
      }
      const target=foot.turn.yaw
      const lag=Math.atan2(sin(target-base),cos(target-base))*(1-smooth(turnU))
      const cs=cos(lag),sn=sin(lag)
      x=s*(width*cs+stagger*sn);z=s*(stagger*cs-width*sn)
      yaw=lag-s*.145
      foot.lock=false
    }else foot.turn=null
    if(!turning&&weight>.035&&!a.dummy&&t<.22){
      const onGround=phase<r.support
      const contact=step*(onGround?1-2*phase/r.support:-1)
      if(!foot.lock||r.sleeping||onGround&&!foot.stance){
        const lx=x0+contact*fx,lz=z0+contact*fz
        foot.x=a.x+cb*lx+sb*lz
        foot.z=a.z+cb*lz-sb*lx
        foot.yaw=base+idleYaw
        foot.lock=true
      }
      const dx=foot.x-a.x,dz=foot.z-a.z
      x=dx*cb-dz*sb
      z=dz*cb+dx*sb
      yaw=Math.atan2(sin(foot.yaw-base),cos(foot.yaw-base))
      if(!onGround){
        // Predict the next support point. Ease out of the planted position
        // and meet the moving pelvis with near-zero speed at heel strike.
        const remaining=2*step*(1-r.support)/r.support*(1-u)
        x=mix(x,x0+fx*(step+remaining),smooth(u))
        z=mix(z,z0+fz*(step+remaining),smooth(u))
        yaw=mix(yaw,idleYaw,smooth(u))
        // Fold heel behind the knee before driving it through for the
        // next stride. This removes the floating straight-legged recovery.
        const sweep=.109*r.bound*swing*cos(PI*u)
        x+=s*(.039+.024*r.rush)*swing-fx*sweep
        z-=fz*sweep
      }
      // Rapid reversals can invalidate a predicted foothold.
      const offset=Math.hypot(x-x0,z-z0)
      if(offset>.402){
        x=x0+(x-x0)*.402/offset
        z=z0+(z-z0)*.402/offset
      }
      const release=1-smooth(weight/.27)
      x=mix(x,x0,release)
      z=mix(z,z0,release)
      yaw=mix(yaw,idleYaw,release)
      // Leave room for the trailing knee in a lateral shuffle.
      const sideStep=Math.abs(r.side)*walk
      if(x*s<.093)x=mix(x,s*.093,sideStep)
      foot.stance=onGround
    }else foot.lock=false
    const flex=(.084+.079*r.bound+.071*r.rush)*walk+.058*r.turnStep
    const kick=sin(PI*smooth(u/.67))*.112*r.bound*max(0,r.forward)
    const toeOff=sin(PI*smooth(u/.51))
    const stanceU=phase/r.support
    const heelStrike=.155*(1-smooth(stanceU/.31))
    const toeLift=.268*smooth((stanceU-.71)/.29)
    const rocking=phase<r.support?heelStrike-toeLift:
      -.268*(1-smooth(u/.41))+.155*smooth((u-.59)/.41)
    const stridePitch=swing*(-.37*cos(u*PI)-.123-.215*r.bound)-.45*r.rush*toeOff
    // Approach on the heel, roll through a flat sole and push from the
    // forefoot. A backwards step reverses the timing of those contacts.
    const pitch=turning?-.14*swing:weight*((rocking+stridePitch)*r.forward-.091*swing*Math.abs(r.side))
    ankle.set(x,.104+flex*swing+kick*walk+.047*trauma,z)
    foot.swing=u;foot.swingHeight=swing
    foot.yawLocal=limit(yaw,1.32)
    return pitch
  }
  function legs(r,s,t,walk,plant,footDrop,trauma){
    const tag=s<0?'l':'r', {limbs:L,body}=r
    const leg=L[tag+'l'], knee=L[tag+'k'],boot=L[tag+'t']
    let pitch=footTarget(r,s,walk,plant,trauma,t)
    const rear=s>0?1:0
    let facing=(s<0?r.footL:r.footR).yawLocal
    const low=r.kneel*(1-footDrop)
    const prone=r.prone
    const rope=r.climb*(1-footDrop)
    const stroke=sin(r.crawl+s*PI*.5)
    if(low>.001){
      // A planted knee unfolds as the foot underneath resumes taking steps.
      const rest=low*(1-smooth(walk*1.74))
      ankle.x+=s*(rear?.002:.062)*low
      ankle.z+=.076*low
      ankle.z=mix(ankle.z,rear?.286:-.192,rest)
      ankle.y+=.037*rear*rest
      pitch-=.895*rear*rest
    }
    if(prone>.001){
      const bend=(.5+.5*stroke)*min(1,r.pace*1.64)*(1-t)
      ankle.x=mix(ankle.x,s*(.217+.113*bend+.089*t),prone)
      ankle.y=mix(ankle.y,.165+.076*bend,prone)
      ankle.z=mix(ankle.z,1.409-.138*bend-.064*rear,prone)
      pitch=mix(pitch,-1.13-.24*bend,prone)
      facing=mix(facing,-s*.31,prone)
      if(r.fit){
        const {ankle:target,f}=s<0?r.fit.left:r.fit.right
        tmp.fromArray(target).applyAxisAngle(yAxis,r.fit.angle)
        ankle.lerp(tmp,prone)
        facing+=prone*r.fit.angle
        pitch+=prone*.66*f
      }
    }
    if(rope>.001){
      const step=stroke*r.friction
      const lateral=s*(.211+.047*stroke)
      const forward=.682-.067*max(0,step)
      ankle.x=mix(ankle.x,lateral*r.hangZ-forward*r.hangX,rope)
      ankle.z=mix(ankle.z,-lateral*r.hangX-forward*r.hangZ,rope)
      ankle.y=mix(ankle.y,.437+(rear?-.039:.043)+.139*step,rope)
      pitch=mix(pitch,1.233,rope)
      facing=mix(facing,Math.atan2(r.hangX,r.hangZ)-s*.064,rope)
    }
    footDrop*=1-prone
    const goingSideways=Math.abs(r.side)
    // Fold the leading leg higher than the trailing leg. During a vault
    // both feet clear the ledge, followed by an asymmetric landing.
    const tuck=max(r.hurdle,r.air)*(1-t)
    if(tuck>.001){
      const leading=s===r.lead
      const lift=limit((r.actor.vy||0)*.087)
      const reach=leading?-.341:.213
      ankle.x=mix(ankle.x,s*.163+.147*r.hurdle,tuck)
      ankle.y=mix(ankle.y,leading?.396+.118*r.hurdle+.05*lift:.265+.17*r.hurdle-.059*lift,tuck)
      ankle.z=mix(ankle.z,reach+.044*lift-.13*r.hurdle,tuck)
      pitch+=tuck*(leading?-.21:-.68)
    }
    const fallDirection=r.collapse
    const sideOffset=.146*sin(PI*t)*(1.2-.4*s*r.fallSide)+.133*r.stance
    ankle.x=mix(ankle.x,s*(.168+.153*rear+sideOffset),footDrop)
    ankle.z=mix(ankle.z,(-.543-.118*rear+.061*s*r.stance)*fallDirection+.23*sin(PI*t),footDrop)
    if(r.landingPose?.tuck){
      ankle.z=mix(ankle.z,-.13*fallDirection,footDrop)
      ankle.x+=s*.13*footDrop
    }
    // Toe off, heel strike, then a different settling angle for a prone boot.
    const tip=fallDirection>0?1.39:-1.19
    const bank=fallDirection>0?.31+rear*.45:1.28+.17*rear
    footEuler.set(pitch+footDrop*tip+plant*rear*.39,facing*(1-footDrop)-s*.46*footDrop,
        s*(footDrop*bank+.907*prone),'YZX')
    footSpin.setFromEuler(footEuler)
    if(footDrop>0||pitch!==0||rear&&plant>.01){
      const floor=stretch.copy(yAxis).applyQuaternion(align.copy(footSpin).invert())
      const heel=.063*Math.abs(floor.x)+.103*Math.abs(floor.y)-.078*floor.z
      const toe=.056*Math.abs(floor.x)+.095*floor.y+.184*floor.z
      const support=max(heel,toe)+.002
      ankle.y=max(ankle.y,support)
      ankle.y=mix(ankle.y,support+.006,footDrop)+.069*sin(PI*footDrop)*rear
    }
    if(r.stairs&&prone<.1){
      const a=r.actor,dx=cos(a.yaw),dz=sin(a.yaw)
      const x=a.x+dx*ankle.x+dz*ankle.z,z=a.z+dx*ankle.z-dz*ankle.x
      const contact=r.game.ground(x,z,a.y+.364)
      // Sample the toe ahead of the ankle during swing so the leading foot
      // can clear a rising tread before the pelvis moves up.
      if(Math.abs(contact-a.y)<.4){
        const foot=s<0?r.footL:r.footR
        const az=a.yaw+facing
        const toe=r.game.ground(x-.157*sin(az),z-.157*cos(az),a.y+.365)
        const raise=limit(contact-a.y,.28)
        const crest=toe>contact&&toe-contact<.29?(toe-contact)*foot.swingHeight:0
        ankle.y+=raise+crest
      }
    }
    if(r.island&&t<.82&&tuck<.99){
      const elevation=r.slopeX*ankle.x+r.slopeZ*ankle.z
      ankle.y+=elevation*(1-tuck)*(1-footDrop)
      if(!footDrop&&tuck<.1)footSpin.premultiply(r.incline)
    }
    const pelvis=s*.135
    const facingLeg=r.twist*(1-footDrop)*.53
    leg.position.set(pelvis*cos(facingLeg),0,-pelvis*sin(facingLeg))
    hip.copy(leg.position).applyQuaternion(body.quaternion).add(body.position)
    delta.copy(ankle).sub(hip)
    const length=max(.001,delta.length())
    unit.copy(delta).divideScalar(length)
    pole.set(s*(.19+.45*plant+.34*goingSideways*walk+.26*trauma),.1,-1)
    pole.lerp(tmp.set(s*(rear?.335:.275),rear?-.627:.313,-.96),low)
    pole.lerp(tmp.set(s*.97,-.331,.091),prone)
    pole.lerp(tmp.set(s*.432,1,-.149),rope)
    pole.applyAxisAngle(yAxis,facing*(.71+.29*rope))
    pole.lerp(tmp.set(s*(.36+rear*.58),.88,-.11*fallDirection),footDrop)
    if(r.landingPose?.tuck&&fallDirection<0)pole.lerp(tmp.set(s*1.15,-.163,-.95),footDrop)
    pole.addScaledVector(unit,-pole.dot(unit)).normalize()
    const mid=length*.5+.013/length
    const rise=Math.sqrt(max(.00009,.3775**2-mid*mid))
    joint.copy(unit).multiplyScalar(mid).addScaledVector(pole,rise)
    if(prone>.01&&r.fit){
      const target=(s<0?r.fit.left:r.fit.right).knee
      joint.lerp(tmp.fromArray(target).applyAxisAngle(yAxis,r.fit.angle).sub(hip),prone)
    }
    const extent=joint.length()
    qUpper.setFromUnitVectors(upperAxis,unit.copy(joint).normalize())
    leg.quaternion.copy(body.quaternion).invert().multiply(qUpper)
    leg.scale.set(s,extent/.37753,1)
    local.copy(delta).sub(joint).applyQuaternion(align.copy(qUpper).invert()).divide(leg.scale)
    knee.scale.y=local.length()/.3412
    knee.quaternion.setFromUnitVectors(lowerAxis,local.normalize())
    // Transfer the exact world-space target through the (possibly stretched)
    // IK chain. Removing just its rotation would deform the shoe and make
    // the planted heel skate when the parent scale changes.
    body.updateMatrix();leg.updateMatrix();knee.updateMatrix()
    parentPose.multiplyMatrices(body.matrix,leg.matrix).multiply(knee.matrix).invert()
    bootPose.compose(ankle,footSpin,mirrorBoot.set(s,1,1))
    boot.matrixAutoUpdate=false
    boot.matrix.multiplyMatrices(parentPose,bootPose)
    boot.matrix.decompose(boot.position,boot.quaternion,boot.scale)
    boot.matrixWorldNeedsUpdate=true
  }
  // Pose recipes are in the remote weapon's coordinate system. Primary
  // shoulder contact, forward hand contact, feed grip and recoil differ.
  const rests=[0,.289,.289,.308,.293,.276,0,.219,.303,.264,.302]
  const grips=[[-.043,-.043,.011],[-.038,.003,-.218],[-.036,.01,-.245],
    [-.031,.003,-.346],[-.023,.014,-.359],[-.031,.016,-.291],
    [-.039,-.026,-.012],[-.024,-.017,-.167],[-.029,.025,-.327],[-.026,.018,-.196],[-.029,.024,-.335]]
  const feedPoints=[[-.03,-.092,.014],[-.036,-.129,-.159],[-.036,-.129,-.159],
    [-.067,-.095,-.149],[-.031,-.032,-.112],[-.031,-.123,-.168],
    [-.046,.048,-.073],[-.021,.119,.047],[-.023,.098,-.103],[-.025,.071,-.405],[-.035,.06,-.053]]
  const pullback=[.022,.032,.056,.038,.071,.042,.034,.021,.063,.078,.084]
  const flip=[.171,.079,.124,.091,.156,.086,.31,.06,.142,.133,.213]
  const underarm=new V(),feedCenter=new V(),handle=new V()
  const envelope=(t,a,b,c,d)=>smooth((t-a)/(b-a))*(1-smooth((t-c)/(d-c)))
  function weaponPose(r,hand,turn,lean,walk,plant,down,hitArm,hitChest){
    const {weapon,mechanism,actor:a}=r
    const i=a.weapon
    const age=r.shotAge
    const trigger=smooth((age+.006)/.024)*Math.exp(-max(0,age-.016)*(i===3?15:19))
    const recover=envelope(age,.034,.106,.114,.238)
    const recoil=trigger-.177*recover
    const pistol=i===0||i===6
    const p=a.reload?1-limit(a.reload/max(.001,a.reloadTime)):0
    const reload=i===4?r.pumpLoad:envelope(p,0,.16,.814,1)
    const stow=envelope(p,.15,.39,.455,.655)
    const pickup=i===4?r.pumpLoad:envelope(p,.071,.167,.705,.806)
    const rack=envelope(p,.696,.79,.825,.981)
    const cycle=i===4?envelope(age,.131,.279,.342,.506):0
    const sprint=r.sprint*(1-down)
    const sights=r.sight*(1-reload)*(1-down)
    const carry=(1-sights)*(1-down)
    const swap=1-smooth(r.swapAge/.32)
    const stride=r.pump,stroke=r.heave
    const sweep=r.swing*walk*(1-sights)*(1-reload)
    const bounce=-(.006*walk+.017*sprint)*stroke
    const inertia=(i===3||i===9?.57:i===4||i===8||i===10?.81:1)
    const drive=inertia*sprint
    const balance=hand*(.069+.051*(1-sights))
    const speedBias=i===3?.087:i===7?-.072:0
    const oneHand=!!(a.lost.la||a.lost.ra)
    const roll=hand*(.041+r.hurdle*.73+r.air*.115+.049*trigger-.037*sights+reload*(i===7?-.62:i===6?-.78:i===10?.31:.68)-.287*sprint+
      .093*stride*sprint+.25*hitArm+.067*cycle+oneHand*.135)+.028*stride*walk
    const bearing=balance-turn+hand*(.505*sprint+.244*reload+.19*swap-.34*r.hurdle)+.106*stride*drive+.062*sweep*drive
    const elevation=limit(a.pitch,.69)-.43*r.hurdle+.148*r.air+flip[i]*recoil-lean-.167*carry-.263*sprint-
        .62*plant-.27*hitArm-.053*hitChest-.112*cycle-.74*swap+
        (i===6?.21:i===4?.086:i===10?-.175:.154)*reload+.027*stroke*sprint
    weapon.rotation.set(elevation,bearing,roll,'YXZ')
    if(pistol){
      weapon.position.set(hand*(.038-.035*reload+.155*sprint),.695-.217*carry-.145*reload-.112*sprint+.096*stride*drive,
          -.517+.183*reload+.251*sprint-.149*stride*drive)
    }else{
      // Rotate around the heel of the stock. This keeps it against the
      // shoulder as the muzzle rises and the supporting elbow folds.
      weapon.position.set(0,-.015,-rests[i]).applyQuaternion(weapon.quaternion)
      weapon.position.x+=hand*(.119-.039*reload+.041*sprint+.012*speedBias)
      weapon.position.y+=.604+.054*sights-.079*carry-.09*reload-.087*sprint-.018*speedBias
      weapon.position.z+=-.084+.014*sights-.057*sprint-.037*reload
      if(i===9){weapon.position.x+=.121*hand;weapon.position.y+=.016}
    }
    weapon.position.x+=hand*(.041*hitArm+.187*r.hurdle)+.056*stride*drive-.02*sweep*drive
    weapon.position.y+=.014*trigger-.156*plant-.088*hitArm-.234*swap+bounce
    weapon.position.z+=pullback[i]*recoil+.078*down+.041*sweep*drive+.019*drive*r.launch+.018*cycle
    if(down<1&&(r.prone>.001||r.kneel>.001||r.climb>.001)){
      // The shoulder rolls under the stock in a low firing position. Solve
      // the rifle against the aim ray before mapping it back into spine space.
      const brace=r.prone*(1-down),low=r.kneel*(1-down),rope=r.climb*(1-down)
      const amount=brace+low+rope
      const toe=hand*(.052+.076*brace+.084*rope-.032*sights)
      const elevate=max(-.273*brace-.77*(1-brace),limit(a.pitch,1.18)-.102*carry-.27*plant+.11*reload+flip[i]*recoil-.091*swap)
      rotation.setFromEuler(footEuler.set(elevate,balance*.52+.141*reload*hand,roll+toe,'YXZ'))
      align.copy(r.body.quaternion).invert()
      tmp.set(0,-.012,pistol?-.436:-rests[i]).applyQuaternion(rotation)
      tmp.x+=hand*(pistol?.077:.145)
      tmp.y+=(brace*.305+low*.904+rope*1.36)/amount+.043*sights-.082*reload-.062*plant+.022*trigger
      tmp.z+=-.006+.071*reload+pullback[i]*recoil+.042*swap
      tmp.sub(r.body.position).applyQuaternion(align)
      weapon.position.lerp(tmp,amount)
      weapon.quaternion.slerp(rotation.premultiply(align),amount)
    }
    const scan=r.deviceKind==='emp'||r.deviceKind==='scan'
    if(r.tool>0){
      const clear=1-r.prone
      weapon.position.x+=hand*.118*r.tool
      weapon.position.y-=.109*clear*r.tool
      weapon.position.z+=.082*r.tool
      weapon.rotateX(-.491*r.tool*clear)
      weapon.rotateZ(hand*.357*r.tool)
      weapon.rotateY(-hand*.167*r.tool)
    }
    mechanism.position.set(0,0,0)
    mechanism.rotation.set(0,0,0)
    underarm.fromArray(grips[i])
    underarm.x*=hand
    feedCenter.fromArray(feedPoints[i])
    feedCenter.x*=hand
    if(i===0){
      const slide=envelope(age,0,.024,.044,.09)
      mechanism.position.z=.044*max(slide,envelope(p,.718,.802,.821,.869))
    }else if(i===8){
      const bolt=max(envelope(age,.16,.29,.446,.66),envelope(p,.07,.155,.748,.83))
      const pull=max(envelope(age,.21,.33,.41,.602),envelope(p,.114,.241,.694,.80))
      mechanism.rotation.z=bolt*1.08
      mechanism.position.set(.063*sin(bolt*1.08),.063*(1-cos(bolt*1.08)),.102*pull)
      feedCenter.y+=.063*stow
    }else if(i===9){
      mechanism.position.set(-.198*stow,.183*stow,-.423*stow)
      mechanism.rotation.y=.27*stow
      feedCenter.z+=.119*stow
    }else if(i===10){
      hingeBarrels(mechanism,p)
      const low=1-smooth((p-.365)/.18)
      feedCenter.x-=hand*.156*low
      feedCenter.y-=.226*low
      feedCenter.z+=.089*low-.043*smooth((p-.54)/.13)
      underarm.lerp(feedCenter,serviceGrip(p)).applyQuaternion(mechanism.quaternion).add(mechanism.position)
    }else if(i===4){
      mechanism.position.z=.122*cycle
      underarm.z+=mechanism.position.z
      if(a.reload){
        const reachDown=1-envelope(p,.035,.42,.64,.99)
        feedCenter.y-=.162*reachDown
        feedCenter.z+=.105*reachDown
        feedCenter.x-=.055*hand*reachDown
      }
    }else if(i===6){
      const open=envelope(p,.073,.194,.716,.815)
      const spin=hand*(smooth((p-.14)/.41)*2*PI+smooth(age/.11)*PI/3)
      // Turn around the cylinder axis, not the grip origin.
      mechanism.rotation.z=spin
      mechanism.position.set(-hand*.109*open+.049*sin(spin),.049*(1-cos(spin)),0)
      feedCenter.x-=hand*(.109*open+.044*stow)
      feedCenter.z+=.088*stow
    }else{
      // Travel down to the belt (up to clear a top-mounted feed), pause
      // during the hand-off and rock the replacement into its seating.
      const distance=envelope(p,.176,.364,.48,.673)
      const tilt=(i===5?.52:i===3?.16:i===7?-.147:.22)*distance
      const lift=i===7?.146*distance:i===3?-.282*distance:-.225*distance
      mechanism.rotation.set(tilt,-.17*distance*hand,.26*distance*hand,'YXZ')
      mechanism.position.set(-hand*(i===7?.12:.087)*distance,lift,.064*distance)
      feedCenter.applyQuaternion(mechanism.quaternion).add(mechanism.position)
    }
    if(i!==10)underarm.lerp(feedCenter,pickup)
    const pull=envelope(p,.752,.799,.823,.859)
    handle.set(-hand*.058,i===0?.077:.076,(i===4?-.374:i===0?-.029:-.118)+.094*pull)
    if(i!==4&&i!==6&&i!==10)underarm.lerp(handle,rack)
    underarm.applyQuaternion(weapon.quaternion).add(weapon.position)
    if(pistol&&sprint>0)underarm.lerp(tmp.set(-hand*.298,.191-.141*stride,-.118+.267*stride),sprint)
    if(r.hurdle>0){
      const u=r.vault
      underarm.lerp(tmp.set(-hand*.325,.193-.236*sin(PI*u),-.52+.79*u),r.hurdle)
    }
    // Feed the rope through the guide hand while climbing. Both hands
    // return to the rifle as the operator takes aim through a window.
    if(r.climb>.01)underarm.lerp(tmp.set(-hand*.13,.451,-.256),r.climb*(1-sights)*(1-reload))
    if(plant>0){
      const press=sin(r.clock*9)
      underarm.lerp(tmp.set(-hand*(.19+.061*cos(r.clock*7)),.052+.041*press,-.297+.052*press),plant)
    }
    if(r.prone>0){
      const reach=r.prone*(1-sights)*(1-reload)*(1-down)*min(1,r.pace*1.8)
      // Drag on alternate elbows during a crawl, keeping the rifle clear.
      underarm.lerp(tmp.set(-hand*.26,.773+.105*sin(r.crawl),-.244-.04*cos(r.crawl)),reach)
    }
    if(r.tool>0){
      const push=smooth((r.engage-.18)/.322)
      const hold=sin(r.engage*PI)
      const lift=r.action?limit(r.action.y-r.actor.y-r.body.position.y-.54,.439):.036
      const pushUp=r.deviceKind==='reinforce'?.206*sin(r.engage*PI*2):0
      const low=scan?.719:r.prone>.5?.97:.456+.68*lift-pushUp
      const far=scan?-.13:r.prone>.5?-.181:-.596+.074*(1-hold)
      tmp.set(-hand*.246,.127,-.218)
      tmp.lerp(local.set(-hand*(scan?.152:.147),low,far),push)
      underarm.lerp(tmp,r.tool)
    }
    r.magVisible=i===9?!!a.ammo||p>.418:!(a.reload&&i!==10&&i!==0&&i!==4&&i!==6&&i!==8&&p>.39&&p<.459)
    r.roll=roll
  }

  // Gear tiers are encoded in the upper bits of the mesh metadata so that
  // a damaged or unarmoured actor doesn't retain a floating magazine pouch.
  const outfits=new Map(),wingShapes=[]
  function outfit(name,opened,r){
    const source=bodyShape(name,opened)
    if(!r.island)return source
    const {vest,pack}=r
    const key=name+':'+Number(opened)+':'+vest+':'+pack
    if(outfits.has(key))return outfits.get(key)
    const geo=own(new T.BufferGeometry()),attr=source.attributes,meta=attr._paint
    for(const k in attr)geo.setAttribute(k,attr[k])
    const faces=[]
    for(let i=0;i<source.index.count;i+=3){
      const a=source.index.getX(i),tier=meta.getY(a)>>4
      if(tier===4?!pack:vest<tier)continue
      faces.push(a,source.index.getX(i+1),source.index.getX(i+2))
    }
    geo.setIndex(faces)
    if(pack>0&&pack!==2&&!opened){
      const p=attr.position.clone(),k=pack-2
      for(let j=0;j<p.count;j++)if((meta.getY(j)>>4)===4){
        p.setXYZ(j,p.getX(j)*(1+.194*k),.363+(p.getY(j)-.363)*(1+.34*k),.116+(p.getZ(j)-.116)*(1+.28*k))
      }
      geo.setAttribute('position',p)
    }
    outfits.set(key,geo)
    return geo
  }
  function loadout(r,a,flying,distance2){
    const {body,head}=r
    const bag=a.bag
    r.vest=r.island?(flying?1:bag?.vest||0):3
    r.pack=r.island?(flying?2:bag?.pack||0):2
    r.helmet=r.island?(bag?.helmet||0):(a.team?0:1)
    head.geometry=models[r.lod+(r.helmet?'Head':'Raider')]
    if(r.helmet>1&&!r.guard)r.guard=piece(head,'EarGuard',r.mat)
    if(r.helmet>2&&!r.visor)r.visor=piece(head,'GuardVisor',r.mat)
    if((flying||r.climb>.1)&&!r.harness)r.harness=piece(body,'DropHarness',r.mat)
    if(r.guard)r.guard.visible=r.helmet>1&&distance2<144
    if(r.visor)r.visor.visible=r.helmet>2&&distance2<144
    if(r.harness)r.harness.visible=(flying||r.climb>.1)&&distance2<625
    if(r.wing)r.wing.visible=false
  }
  function airPose(r,dt,quality,distance2){
    const {actor:a,head,body,limbs:l,weapon,shadow,base}=r
    const duration=.62
    const age=r.chuteTime,cloth=smooth(age/duration)
    const seated=smooth(age/.56)
    const wind=r.clock*4+a.id*3
    const roll=limit(.139*r.rotary,.78)
    const descent=limit(Math.abs(a.vy||0)/54)
    const swing=sin(wind*.52)*.052+sin(age*9)*Math.exp(-2.2*age)*.2
    weapon.visible=shadow.visible=false
    const openness=sin(cloth*PI)
    if(a.flight==='chute'){
      const lod=Number(distance2>900||!quality)
      const wing=wingShapes[lod] ||= own(canopyGeometry(lod===1))
      if(!r.wing){
        r.wing=new T.Mesh(wing,own(canopyMaterial()))
        base.add(r.wing)
      }
      r.wing.visible=true
      r.wing.geometry=wing
      r.wing.material.userData.sail.value.set(r.clock+a.id,cloth,roll,swing+openness*.54)
    }
    body.position.set(.103*roll,.934-.108*seated+.038*sin(wind*1.41)-.104*openness,.02+.12*swing)
    body.rotation.set(mix(-1.225-.295*descent+.054*sin(wind),.086+swing*.5,seated),
        -.036*r.rotary,.39*roll+.049*sin(wind*.81),'YXZ')
    head.position.set(0,.655,-.026)
    head.rotation.set(mix(.51+.06*sin(wind),-.043,seated)+.31*limit(a.pitch,.72),
        .13*roll+.058*sin(wind*.37),-.08*roll)
    for(const s of [-1,1]){
      const tag=s<0?'l':'r'
      const leg=l[tag+'l'],knee=l[tag+'k'],boot=l[tag+'t']
      const arm=l[tag+'a'],fore=l[tag+'f'],palm=l[tag+'h']
      leg.visible=!a.lost[tag+'l']
      arm.visible=!a.lost[tag+'a']
      const asym=s*(.084*sin(wind*1.33)+.12*roll+.05)
      leg.position.set(.134*s,0,0)
      leg.scale.set(s,1,1)
      leg.rotation.set(mix(.08+asym,.54+asym+.41*openness,seated),
          -.13*s,s*mix(.49+.077*sin(wind),.17,seated),'YXZ')
      knee.scale.y=1
      knee.rotation.set(mix(-.83-asym,-.79-asym*.31,seated),.036,.013)
      boot.matrixAutoUpdate=true
      boot.position.set(.005,-.34,.028)
      boot.scale.setScalar(1)
      boot.rotation.set(-.42+.37*seated-.072*sin(wind+2*s),-.09,.029)
      arm.position.set(.235*s,.558,-.018)
      // Let the hands find the brake toggles as the harness takes the load.
      point.set(s*(.313+.033*roll),1.959+s*.164*roll,-.165)
      point.sub(body.position).applyQuaternion(align.copy(body.quaternion).invert())
      const armX=mix(s*(.714+.034*sin(wind+s)),point.x,seated)
      const armY=mix(.821+.068*sin(wind+s),point.y,seated)
      const armZ=mix(-.095+.078*sin(wind+s),point.z,seated)
      arms(arm,fore,s,armX,armY,armZ,.8,0,0)
      palm.rotation.set(-.18+.63*seated,.18+.21*asym,s*.22)
      arm.castShadow=fore.castShadow=palm.castShadow=leg.castShadow=knee.castShadow=boot.castShadow=quality&&distance2<625
    }
    head.castShadow=body.castShadow=quality&&distance2<625
    head.visible=true
    for(const stump of Object.values(r.stumps))stump.visible=false
    // Reuse the same matrix palette for distant skydivers.
    if(r.lod&&!r.scar&&!(a.lost.ll||a.lost.rl||a.lost.la||a.lost.ra)){
      r.crowd ||= crowdRig(r,own)
      r.crowd(uniform(a.team,r.helmet>0))
    }else r.crowd?.(null)
  }

  // Both suspended and grounded hit poses drive the same physical pieces.
  function damagePose(g,r,physical,shotBy,opened,gore){
    const {actor:a,limbs,mat,head,stumps}=r
    mat.userData.hit.value=.37*r.flinch
    mat.userData.gore.value=gore?1:0
    if(physical&&gore)for(const event of r.events)if(!(event.zone==='head'&&r.headless)&&event.type==='hit'&&event.id>=0&&event.weapon!==-1&&event.cause!=='zone'&&
      (event.zone==='body'?!opened:limbs[event.zone]?.visible))garmentImpact(r,event)
    head.visible=!(gore&&r.headless)
    mat.userData.torn.value.set(Number(!limbs.ll.visible),Number(!limbs.rl.visible),
        Number(!limbs.la.visible),Number(!limbs.ra.visible))
    if(opened&&!r.marked.body){
      r.marked.body=true
      if(physical)detach(g,r,'body',shotBy)
    }
    for(const zone of ['head','la','ra','ll','rl']){
      const extra=opened&&r.secondary[zone]&&!a.lost[zone]
      const lost=zone==='head'?r.headless:a.lost[zone]||extra
      stumps[zone].visible=gore&&lost
      if(lost && !r.marked[zone]){
        r.marked[zone]=true
        if(gore&&physical)detach(g,r,zone,shotBy,extra)
      }
    }
  }
  const rigs=[],uniforms=[]
  const cameraBounds=new T.Frustum(),viewProjection=new T.Matrix4()
  const actorBounds=new T.Sphere(new T.Vector3(),1.42)
  function uniform(team,helmet){
    return uniforms[Number(team)*2+Number(helmet)] ||= own(distantUniform(models,team,helmet))
  }
  // A respawn can reuse the same actor. Keep its previous pose independently
  // of the simulation, with no AI, collision, bones or per-body materials.
  // Only poses inside the view need GPU slots. Batches grow in pages so the
  // no-expiry setting never has to evict a body to make room for another.
  const remains=[], pages=new Map(), reflected=new Map()
  const graveMats=[0,1].map(team=>{
    const material=own(fieldMaterial())
    material.userData.foe.value=team
    return material
  })
  const archive=group(crowd)
  let gameSeen=null,roundSeen=-1
  function preserve(r){
    const parts=[]
    const {base,body,limbs:l,weapon,stumps}=r
    base.updateWorldMatrix(true,true)
    function take(node,geo=node.geometry,onlyGore=false,plain=geo,material=graveMats[r.team]){
      const m=node.matrixWorld.clone()
      // Three's instanced draws have one front-face winding. Bake reflection
      // into the left mesh once, retaining a positive instance determinant.
      if(m.determinant()<0){
        if(!reflected.has(geo)){
          const copy=own(geo.clone())
          copy.scale(-1,1,1)
          const idx=copy.index.array
          for(let j=0;j<idx.length;j+=3){
            const tmp=idx[j];idx[j]=idx[j+1];idx[j+1]=tmp
          }
          reflected.set(geo,copy)
        }
        geo=plain=reflected.get(geo)
        m.scale(tmp.set(-1,1,1))
      }
      parts.push({m,material,geo,plain,onlyGore})
    }
    take(body,bodyShape('FarBody',r.ruptured),false,models.FarBody)
    if(r.ruptured)take(r.breach,r.breach.geometry,true,null,r.breach.material)
    take(r.head,models[r.helmet?'FarHead':'FarRaider'])
    if(r.headless)parts.at(-1).geo=null
    for(const tag of ['l','r']){
      const chain=(limb,ids,names)=>{
        const name=tag+limb
        if(r.lifetime[name])return
        for(let j=0;j<3;j++){
          take(l[tag+ids[j]],models['Far'+names[j]])
          if(r.secondary[name])parts.at(-1).geo=null
        }
      }
      chain('a','afh',['Sleeve','Forearm','Hand'])
      chain('l','lkt',['Thigh','Shin','Boot'])
    }
    for(const [key,node] of Object.entries(stumps)){
      if(r.lifetime[key]||r.secondary[key]||key==='head'&&r.headless)
        take(node,node.geometry,true,null,node.material)
    }
    if(weapon.visible)take(weapon,models['Distant'+r.gunIndex])
    take(r.shadow,blob,false,blob,shade)
    remains.push({at:r.deathTime,point:base.position.clone(),parts})
  }
  function updateArchive(g,life,gore){
    if(!remains.length&&!pages.size)return
    for(const pool of pages.values())for(const batch of pool)batch.count=0
    let n=0
    actorBounds.radius=1.84
    for(const record of remains){
      if(g.elapsed-record.at>=life)continue
      remains[n++]=record
      actorBounds.center.copy(record.point)
      if(!cameraBounds.intersectsSphere(actorBounds))continue
      for(const part of record.parts){
        if(part.onlyGore&&!gore)continue
        const geometry=gore?part.geo:part.plain
        if(!geometry)continue
        const key=geometry.id+':'+part.material.id
        let pool=pages.get(key)
        if(!pool){pool=[];pages.set(key,pool)}
        const size=64
        let batch=pool.find(mesh=>mesh.count<size)
        if(!batch){
          batch=own(new T.InstancedMesh(geometry,part.material,size))
          batch.frustumCulled=false
          batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
          batch.count=0
          pool.push(batch)
          archive.add(batch)
        }
        batch.setMatrixAt(batch.count++,part.m)
      }
    }
    remains.length=n
    for(const pool of pages.values())for(const batch of pool){
      batch.visible=batch.count>0
      if(batch.visible)batch.instanceMatrix.needsUpdate=true
    }
  }
  const tablet=poseTool(own,true),nailer=poseTool(own,false)
  const gripL=new V(),gripR=new V(),gripHome=new V(),mount=new V(),toolAxis=new Q()
  const liftShape=own(new T.BoxGeometry(.51,.051,.055))
  const liftPaint=own(new T.MeshStandardMaterial({color:0x494d4e,roughness:.38,metalness:.51}))
  function installation(r,g,a,hand){
    const {body,head}=r,job=a.install
    if(r.item)r.item.visible=false
    if(r.lift)r.lift.visible=false
    r.hold=0
    if(!job||!a.alive)return
    const s=min(1,max(0,(g.clock-job.start)/job.duration))
    const kind=job.kind,fixing=kind==='reinforce'
    const remote=kind==='scan'||kind==='emp'
    const floor=!remote&&job.normal.y>.8
    const hold=envelope(s,0,fixing?.067:.193,fixing?.922:.813,1)
    if(!hold)return
    r.hold=hold
    r.tools ||= new Map()
    if(!r.tools.has(kind)){
      const shape=installationTool(own,kind)
      body.add(shape)
      r.tools.set(kind,shape)
    }
    const item=r.item=r.tools.get(kind)
    const release=smooth((s-.125)/.093)
    // Both hands take the lower rail through the first pull. A right-left-
    // right pattern follows the three fastener sounds on the shared clock.
    const lift=smooth((s-.059)/.108)
    const stroke=t=>Math.sin(PI*smooth((s-t+.053)/.106))**2
    const tap=fixing?stroke(.23)+stroke(.51)+stroke(.81):stroke(.67)
    const line=envelope(s,.281,.451,.572,.745)
    const high=fixing?-.91+1.85*smooth((s-.14)/.677):0
    const place=smooth((s-.295)/.51)
    const load=fixing?(1-lift)*.63+.165*tap:floor?.72*place:remote?.076:.104*place
    const dip=hold*load*(1-r.prone)
    body.position.y-=dip*(.217-.128*r.kneel)
    body.rotation.x-=.502*dip
    body.rotation.y+=hand*hold*(fixing?.173*(line-.43):-.061)
    body.rotation.z+=hand*hold*(fixing?.053*Math.sin(s*PI*4):.021)
    head.rotation.x=mix(head.rotation.x,(floor?-.68:remote?-.346:fixing?.321*high-.23*(1-lift):-.16)-body.rotation.x*.64,hold)
    head.rotation.y=mix(head.rotation.y,.163*(line-.44)*hand+.016*Math.sin(37*s),hold)
    // Solve grips from a shared rigid prop, then move it to shoulder space.
    // Clamping the target lets an out-of-reach panel use a short reach pose.
    mount.copy(job.point).sub(tmp.set(a.x,a.y||0,a.z)).applyAxisAngle(yAxis,-a.yaw)
    gripHome.set(0,.556,0).applyQuaternion(body.quaternion).add(body.position)
    const reach=min(.545,max(.234,-mount.z-(fixing?.188:.087)+gripHome.z))
    const ahead=remote?.363:fixing?reach-.095+.085*tap:mix(.248,reach,place)
    const lateral=remote?.01:fixing?.172-.29*line:.039*hand+.21*limit(mount.x,.32)*place
    const elevation=remote?-.057:floor?-.123-.218*place:fixing?.293*high:limit(mount.y-gripHome.y,.279)*place
    const drop=(1-hold)*.337*(1-r.prone)
    tmp.set(hand*lateral,elevation-drop,-ahead)
    tmp.clampLength(.206,.563).add(gripHome)
    tmp.y=max(.163,tmp.y)
    if(fixing&&release<1){
      if(!r.lift){r.lift=new T.Mesh(liftShape,liftPaint);body.add(r.lift)}
      r.lift.visible=hold>.25&&release<.64
      gripL.copy(gripHome).add(local.set(0,-.262+.514*lift,-reach))
      gripL.y=max(.115,gripL.y)
      r.lift.position.copy(gripL).sub(body.position).applyQuaternion(toolAxis.copy(body.quaternion).invert())
      r.lift.quaternion.copy(toolAxis)
      tmp.lerp(gripL,1-release)
    }
    const pitch=remote?-.36:floor?-.254*(1-place):fixing?.094*high-.08*tap:-.105*(1-place)
    item.position.copy(tmp).sub(body.position).applyQuaternion(toolAxis.copy(body.quaternion).invert())
    item.rotation.set(pitch,(remote?-.179:fixing?.16-.23*line:.19*(1-place))*hand,
      hand*((fixing?-.079:-.132)*(1-place)+.022*tap*sin(g.clock*83)),'YXZ')
    item.quaternion.premultiply(toolAxis)
    item.visible=hold>.218&&(fixing?release>.27:remote||s<.857)
    const w=kind==='jammer'?.141:kind==='sensor'?.09:remote?.107:floor?.119:.136
    for(const side of [-1,1]){
      const grip=side>0?gripR:gripL,dominant=side===hand
      if(fixing){
        if(dominant)grip.set(side*.176*(1-release),-.077*release,.027*release)
        else grip.set(-hand*(.171+.204*release-.233*line),.018*release,-.036-.056*release)
      }else{
        const press=remote&&dominant?tap:0
        grip.set(side*(w-.034*press),-.021*side+.032*press,.032+.017*press)
      }
      grip.applyQuaternion(item.quaternion).add(item.position)
    }
  }
  function operative(){
    const base=group(crowd)
    const shadow=new T.Mesh(blob,shade)
    shadow.position.y=.018
    base.add(shadow)
    const mat=own(fieldMaterial())
    const body=piece(base,'Body',mat,0,.82)
    const head=piece(body,'Head',mat,0,.654,-.018)
    head.scale.set(1.022,.991,1.004)
    const limbs={head}
    for(const side of ['l','r']){
      const s=side==='l'?-1:1
      const upper=limbs[side+'l']=piece(body,'Thigh',mat,.135*s,0)
      upper.scale.x=s
      limbs[side+'k']=piece(upper,'Shin',mat,0,-.377,-.02)
      limbs[side+'t']=piece(limbs[side+'k'],'Boot',mat,.005,-.34,.028)
      const arm=limbs[side+'a']=piece(body,'Sleeve',mat,.239*s,.557,0)
      limbs[side+'f']=piece(arm,'Forearm',mat,0,-.30)
      limbs[side+'h']=piece(limbs[side+'f'],'Hand',mat,0,-.25)
    }
    const weapon=piece(body,'Gun1',mat,.109,.502,-.318)
    const mechanism=piece(weapon,'Magazine',mat)
    const bursts=flash(weapon,flareGeo,flareMats)
    const stumps={
      head:wound(body,0,.716,-.03,.081,.02,.071),
      la:wound(body,-.223,.557,.001,.031,.072,.076),
      ra:wound(body,.223,.557,.001,.031,.072,.076),
      ll:wound(body,-.103,-.029,.003,.087,.038,.104),
      rl:wound(body,.103,-.029,.003,.087,.038,.104),
    }
    return {base,body,head,limbs,weapon,mechanism,bursts,mat,shadow,stumps,breach:torso(body),step:0,kick:0,flinch:0,fall:0,fire:0}
  }
  const {firstPerson,lens}=createViewmodel({camera,weaponScene,weaponCamera,own,models:fpModels,flareGeo,flareMats,flash,pulse,flashLight})
  // Sample the sun path at the hands. In the covered market the metal loses
  // its warm highlight and picks up indirect light from the blue sky instead.
  const solar=new T.Vector3(),handPoint=new T.Vector3(),direction=new T.Vector3(),invView=new T.Quaternion(),outside=new T.Vector3(49,41,25)
  // Optional keyed collapse for Siege. Choose its direction and the landing
  // side of the weapon once. Neither keeps the operator's running velocity.
  function siegeFall(g,r,a,height,t,dt){
    const {base}=r
    if(!r.landingPose){
      const prone=r.prone>.5
      const side=prone&&Math.abs(r.fit?.angle)>.67?-Math.sign(r.fit.angle):a.lost.ra?-1:1
      const clear=(x,z)=>{
        point.set(a.x,height+.43,a.z)
        tmp.set(x,0,z).applyQuaternion(base.quaternion).add(point)
        const hit=g.wall?.(point,tmp)
        return !hit||hit.box?.kind==='step'
      }
      if(!prone&&!clear(0,r.collapse)&&clear(0,-r.collapse))r.collapse*=-1
      const tuck=!prone&&!clear(0,-r.collapse*.79)
      const gun=clear(side*.84,0)||!clear(-side*.84,0)?side:-side
      r.landingPose={gun,tuck,speed:max(0,-(a.vy||0))}
    }
    const plan=r.landingPose
    // Hold the authored pose on its original spot. If a whole section
    // beneath it opens, lower the pose vertically to the next floor.
    const y=height-r.airDrop
    let floor=g.ground?.(a.x,a.z,y+.03)??0
    if(y-floor>.22&&!plan.speed){
      for(const [x,z] of [[.21,0],[-.21,0],[0,.21],[0,-.21]]){
        const edge=g.ground?.(a.x+x,a.z+z,y+.03)??0
        if(Math.abs(edge-y)<.04){floor=y;break}
      }
    }
    if(y>floor+.001){
      r.airDrop=min(height-floor,r.airDrop+(plan.speed+4.905*dt)*dt)
      plan.speed+=9.81*dt
    }
    base.position.y=height-r.airDrop
    if(base.position.y>floor+.001)return false
    plan.speed=0
    // The same fixed tilt seats the whole silhouette and dropped gun
    // along a stair run. There is no per-joint contact solver in Siege.
    const stairs=g.map?.stairs?.find(b=>Math.abs(a.x-b.x)<b.w*.5&&
      Math.abs(a.z-b.z)<b.d*.5&&floor>b.y+.01&&floor<=b.high+.01)
    if(stairs){
      const rise=(stairs.high-stairs.y)/stairs.d*stairs.dir
      const tilt=smooth((t-.19)/.72)
      base.quaternion.premultiply(rotation.setFromAxisAngle(tmp.set(1,0,0),-Math.atan(rise)*tilt))
      base.position.y+=tilt*max(0,(stairs.y+stairs.high)*.5+rise*(a.z-stairs.z)+.115-floor)
    }
    return true
  }
  // A joint can occlude a different animated mesh. Four spheres cover
  // the plate carrier, head and forearms on the close rig, without an
  // extra render pass. Never use these approximations for hit detection.
  const crown=new V(),overhead=new V()
  function shadeRig(r,g,enabled,dt){
    const u=r.mat.userData,blocks=u.blockers.value
    if(!enabled){
      if(!kitLight.kitClimate.value)u.humidity.value=0
      blocks[0].w=0
      return
    }
    const {head,body,limbs:l}=r
    body.localToWorld(point.set(0,.39,-.025))
    blocks[0].set(point.x,point.y,point.z,.202)
    head.localToWorld(crown.set(0,.138,-.054))
    blocks[1].set(crown.x,crown.y,crown.z,head.visible?.144:0)
    l.lf.localToWorld(point.set(0,-.153,0))
    blocks[2].set(point.x,point.y,point.z,l.la.visible?.091:0)
    l.rf.localToWorld(point.set(0,-.153,0))
    blocks[3].set(point.x,point.y,point.z,l.ra.visible?.091:0)
    if(!kitLight.kitClimate.value){
      u.humidity.value=0
      return
    }
    // Stagger the overhead ray among visible actors. This is purely
    // visual and is refreshed even after moving between floors.
    if(r.exposureAt==null||g.elapsed>=r.exposureAt){
      overhead.copy(crown);overhead.y+=12
      r.exposed=g.wall?.(crown,overhead,1)?0:1
      if(r.exposureAt==null)u.humidity.value=.61*r.exposed
      r.exposureAt=g.elapsed+.21+.016*(r.actor.id%7)
    }
    u.humidity.value=damp(u.humidity.value,r.exposed,r.exposed?.73:.21,dt)
  }
  function update(g,dt,aim=0,quality=false){
    const island=g.mode==='br'
    const life=g.graphics?.corpseLife??45
    const drawDistance=g.graphics?.distance??(quality?800:400)
    const reset=gameSeen!==g||roundSeen!==g.round||g.cleanFx
    if(reset){
      remains.length=0
      gameSeen=g;roundSeen=g.round
    }
    const feed=g.reconView?.(g.view)
    const observer=feed||g.view
    weaponScene.visible=!(g.view.flight||g.view.vehicle||feed)
    if(feed&&lens)lens.aligned.value=0
    if(g.wall&&weaponScene.visible){
      const eye=shotOrigin(g.view)
      handPoint.set(eye.x-.45*sin(g.view.yaw),eye.y-.23,eye.z-.45*cos(g.view.yaw))
      direction.copy(camera.userData.sun||outside)
      solar.copy(handPoint).add(direction)
      const inShade=!!g.wall(handPoint,solar,1)
      light.position.copy(direction).applyQuaternion(invView.copy(camera.quaternion).invert())
      light.intensity=damp(light.intensity,inShade?.27:2.9,10,dt)
      rim.intensity=damp(rim.intensity,inShade?.97:1.88,10,dt)
    }
    for(const rig of rigs){
      rig.base.visible=false
      if(rig.events)rig.events.length=0
    }
    cameraBounds.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    // Bin once. A shotgun may generate many separate hit events, and each
    // tear appends more events while decoding the current set.
    for(const a of g.actors){
      const r=rigs[a.id] ||= operative()
      r.base.visible=false
      r.events ||= []
    }
    for(const e of g.events){
      if(e.type==='hit'||e.type==='kill')rigs[e.target]?.events.push(e)
      if(e.type==='shot'||e.type==='land'||e.type==='jump'||e.type==='vault'||e.type==='device')rigs[e.id]?.events.push(e)
    }
    const waves=g.events.filter(e=>e.type==='explode'||e.type==='device'&&(e.kind==='thermal'||e.kind==='breach'))
    const gore=g.gore!==false
    for(const a of g.actors){
      const r=rigs[a.id]
      const {base,body,head,limbs,weapon,mechanism,bursts,mat,shadow,stumps}=r
      if(a.disabled)continue
      const isView=a===g.view&&!feed
      const flying=a.alive&&(a.flight==='chute'||a.flight==='freefall')
      r.island=island
      r.game=g
      r.clock=g.elapsed
      const newLife=a!==r.actor || a.lost!==r.lifetime || (a.alive&&r.deathTime!=null)
      if(newLife){
        if(!reset&&r.deathTime!=null&&r.fall>0&&!r.expired&&g.elapsed-r.deathTime<life&&
           (g.mode==='range'||g.mode==='dm'))preserve(r)
        r.team=a.team
        r.exposureAt=null
        mat.userData.humidity.value=0
        mat.userData.blockers.value[0].w=0
        r.physics=null
        r.landingPose=null
        r.fit=null
        r.deathTime=null
        shadow.scale.setScalar(1)
        shadow.position.set(0,.018,0)
        r.expired=false
        r.crowd?.(null)
        bursts.userData.shot.x=1
        bursts.visible=false
        r.lifetime=a.lost
        r.kneel=r.prone=r.climb=r.crawl=r.transfer=r.friction=0
        r.handleAge=10
        r.held=r.engage=r.tool=r.aimBias=r.motionCarry=r.grab=0
        r.remote=r.build=r.tier=r.work=r.tap=0
        if(r.screen)r.screen.visible=false
        if(r.driver)r.driver.visible=false
        r.deviceKind=''
        r.action=null
        r.hangX=0
        r.hangZ=1
        r.stairOffset=0
        r.lastHeight=a.y||0
        r.stance=sin(a.id*5.13+g.round*.891)
        r.lastWound=null
        r.chuteTime=0
        r.landing=0
        r.air=0
        r.lead=a.id%2?1:-1
        r.incline=new Q()
        r.sourceWeapon=-1
        r.blast=false
        r.hitPoint=new V()
        r.airDrop=r.airTime=0
        r.still=null
        r.rise=0
        r.hitVector=null
        r.momentum=new V()
        r.hitSide=1
        r.secondary={}
        r.ruptured=false
        r.scar=0
        r.gait=a.id*2.176
        r.pace=r.rush=r.bound=r.pump=r.bank=r.launch=0
        r.zone=''
        r.impact=2
        r.impulse=0
        r.hitFore=r.collapse=1
        for(const m of mat.userData.stains.value)m.w=-1
        mat.userData.phase.value=2.754*a.id

        r.actor=a
        r.lastX=a.x
        r.lastZ=a.z
        r.footYaw=a.yaw;r.hipLag=r.pivotTime=0;r.pivotLead=1
        r.footL={lock:false}
        r.footR={lock:false}
        r.gunIndex=a.weapon
        r.pumpLoad=r.sprint=r.sight=r.twist=r.turnStep=0
        r.shotAge=r.swapAge=10
        r.lastHeading=a.yaw
        r.rotary=r.sideWeight=r.forceSide=r.skid=0
        r.fall=r.step=r.flinch=r.kick=r.fire=r.walk=r.plant=r.side=r.forward=0
        r.headless=false
        r.marked={}
        r.fallSide=1
        mat.userData.foe.value=a.team
        r.lod=null
      }
      if(!a.alive){
        r.deathTime??=a.diedAt??(g.elapsed-(a.deadFor||0))
        if(g.elapsed-r.deathTime>=life)r.expired=true
        if(r.expired&&!r.events.length)continue
      }
      const height=a.y||0
      r.chuteTime=a.flight==='chute'?r.chuteTime+dt:0
      if(a.vehicle||a.flight==='plane'){
        base.visible=false
        r.lastX=a.x;r.lastZ=a.z
        r.sleeping=true
        continue
      }
      const distance2=(a.x-observer.x)**2+(a.z-observer.z)**2+(height-r.airDrop-(observer.y||0))**2
      const physical=!island||distance2<105*105||isView
      if(r.physics)for(const wave of waves)if(shockRig(g,r.physics,wave))r.still=null
      if(island&&r.still&&distance2>drawDistance*drawDistance&&!r.events.length)continue
      if(island&&distance2>drawDistance*drawDistance&&!r.events.length&&a.alive){
        r.lastX=a.x;r.lastZ=a.z;r.sleeping=true
        continue
      }
      const threshold=(quality?(g.mode==='dm'?6.9:8.2):5.5)*(g.view.weapon===2||g.view.weapon===8?1+aim:1+.45*aim)
      const lod=distance2>threshold*threshold?'Far':''
      // Settled bodies keep their last solved matrices. A camera move across
      // the detail boundary or a change to the effects setting wakes them.
      // Deck destruction wakes even a settled body.
      if(r.physics&&r.physics.revision!==g.map?.revision){
        const p=r.physics
        if(g.mode==='siege'&&p.rest&&g.map.panels&&g.map.lastPanelChange===g.map.revision&&
          !g.map.panels.some(b=>b.lastRevision>p.revision&&
            Math.abs(b.x-p.pelvis.at.x)<b.w*.5+2.5&&Math.abs(b.z-p.pelvis.at.z)<b.d*.5+2.5&&
            p.pelvis.at.y>=b.low-2&&p.pelvis.at.y<=b.h+2)){
          p.revision=g.map.revision
        }else r.still=null
      }
      if(r.landingPose&&r.still?.revision!==g.map?.revision)r.still=null
      if(r.still&&!r.events.length){
        if(r.still.lod===lod&&r.still.gore===gore&&r.still.quality===quality){
          actorBounds.center.copy(base.position)
          actorBounds.radius=1.84
          base.visible=!isView&&cameraBounds.intersectsSphere(actorBounds)
          continue
        }
        r.still=null
      }
      if(lod!==r.lod){
        r.lod=lod
        head.geometry=models[lod+(a.team?'Raider':'Head')]
        for(const tag of ['l','r']){
          limbs[tag+'l'].geometry=models[lod+'Thigh']
          limbs[tag+'k'].geometry=models[lod+'Shin']
          limbs[tag+'a'].geometry=models[lod+'Sleeve']
          limbs[tag+'f'].geometry=models[lod+'Forearm']
          limbs[tag+'h'].geometry=models[lod+'Hand']
          limbs[tag+'t'].geometry=models[lod+'Boot']
        }
      }
      if(a.alive){
        r.headless=false
        r.marked.head=false
      }
      for(const zone of ['la','ra','ll','rl'])if(!a.lost[zone]&&!r.secondary[zone])r.marked[zone]=false
      const heading=sin(a.yaw),facing=cos(a.yaw)
      const dx=a.x-r.lastX,dz=a.z-r.lastZ
      const distance=Math.hypot(dx,dz)
      const yawStep=a.yaw-r.lastHeading
      r.lastHeading=a.yaw
      const ang=Math.atan2(sin(yawStep),cos(yawStep))
      r.rotary=damp(r.rotary,a.alive?limit(ang/max(dt,.0001),4.6):0,11,dt)
      r.sideWeight=damp(r.sideWeight,r.side*r.walk,6,dt)
      r.lastX=a.x;r.lastZ=a.z
      if(distance>max(.7,8*dt)){
        r.footYaw=a.yaw;r.pivotTime=0
        // A portal is a discontinuity, not a very long stride.
        r.footL.lock=r.footR.lock=false
        r.momentum.set(0,0,0)
      }else if(distance>.00001){
        r.side=damp(r.side,(dx*facing-dz*heading)/distance,11,dt)
        r.forward=damp(r.forward,-(dx*heading+dz*facing)/distance,11,dt)
      }
      if(a.alive){
        const scale=distance<=max(.7,8*dt)?.125/max(.0001,dt):0
        r.momentum.lerp(tmp.set(dx*scale,0,dz*scale),1-Math.exp(-11*dt)).clampLength(0,.39)
      }
      // Transition through a low brace rather than sliding the whole rig.
      // The anchor stays above the pelvis when the player looks along a wall.
      const dy=height-r.lastHeight
      r.lastHeight=height
      r.stairs=a.stance&&!a.rope&&a.alive&&!a.airborne&&g.map.stairs?.some(
        b=>Math.abs(b.x-a.x)<b.w*.5+.1&&Math.abs(b.z-a.z)<b.d*.5+.49)
      r.stairOffset=r.stairs&&Math.abs(dy)<.38?limit(r.stairOffset-dy,.17)*Math.exp(-22*dt):0
      if(a.alive){
        const k=newLife?1:1-Math.exp(-dt*16)
        r.fit=proneFit(a)
        const prior=r.prone+.49*r.kneel
        r.kneel+=((a.stance==='crouch'&&!a.rope?1:0)-r.kneel)*k
        r.prone+=((a.stance==='prone'&&!a.rope?1:0)-r.prone)*k
        r.climb+=((a.rope?1:0)-r.climb)*k
        if(a.rope){
          r.hangX=facing*a.rope.nx-heading*a.rope.nz
          r.hangZ=heading*a.rope.nx+facing*a.rope.nz
        }
        const climbSpeed=a.rope?Math.min(1,Math.hypot(dy,distance)/max(.0001,dt)*.57):0
        r.friction=damp(r.friction,climbSpeed,14,dt)
        r.transfer=newLife?0:damp(r.transfer,limit((r.prone+.49*r.kneel-prior)/max(.001,dt)*.174),16,dt)
        r.crawl+=min(.3,a.rope?Math.hypot(distance,dy):distance)*7.42
      }
      advanceGait(r,a,dx,dz,dt)
      r.plant=damp(r.plant,a.progress>0?1:0,17,dt)
      r.step+=a.speed*dt*3.13
      r.impact+=dt
      r.flinch=damp(r.flinch,0,15,dt)
      r.kick=damp(r.kick,0,18,dt)
      r.fire=max(0,r.fire-dt*18)
      let shotBy=null
      r.handleAge+=dt
      for(const e of r.events){
        if(e.type==='device'&&a.gadgetReady>(g.clock??g.elapsed)&&a.gadgetReady!==r.held){
          r.handleAge=0
          r.action=e
          r.deviceKind=e.kind==='charge'?(e.hard?'thermal':'breach'):e.kind
          r.held=a.gadgetReady
        }
        if(e.type==='land')r.landing=min(1,(e.speed||5)/8)
        if(e.type==='jump'||e.type==='vault')r.lead=sin(r.gait)>0?1:-1
        if(e.type==='shot'&&e.id===a.id){
          r.fire=1
          r.shotAge=0
          r.handleAge=10
          r.sight=1
          r.sprint=0
          r.kick=[.89,.59,1.29,.83,1.53,.76,1.31,.43,1.43,1.51,1.76][a.weapon]
        }
        if(e.type==='hit' && e.target===a.id){
          r.flinch=1
          r.zone=e.zone||'body'
          r.hitPoint.set(e.x??a.x,e.y??height+1,e.z??a.z)
          r.sourceWeapon=e.weapon??g.actors[e.id]?.weapon??-1
          r.blast=r.sourceWeapon===9||e.cause==='explosion'
          r.hitVector=new V(e.dx||0,e.dy||0,e.dz||0).normalize()
          r.impact=.017
          const pressure=r.blast?1.54:e.cause==='zone'?.38:e.weapon===10?1.32:e.weapon===4?1.17:1
          r.impulse=min(1.71,(.51+(e.damage||0)*.014)*pressure)*(a.dummy&&a.alive?.42:1)
          r.rise=r.blast?.146:r.sourceWeapon===8?.064:r.sourceWeapon===10?.053:r.sourceWeapon===4?.037:0
          r.hitFore=((e.dx||0)*heading+(e.dz||0)*facing)<0?-1:1
          r.collapse=r.hitFore
          r.forceSide=limit((e.dx||0)*facing-(e.dz||0)*heading)
          r.skid=r.side*r.walk
          shotBy=g.actors[e.id]
          r.fallSide=(e.x-a.x)*facing-(e.z-a.z)*heading>0?-1:1
          r.hitSide=-r.fallSide
        }
        if(e.type==='kill'&&e.target===a.id){
          shotBy=g.actors[e.id]
          // Continue in the direction of travel when a running actor falls.
          // Keep the visual slide within the nearest solid corner.
          if(r.blast||e.cause==='vehicle')r.momentum.addScaledVector(r.hitVector||tmp.set(0,0,0),r.blast?.74:.39).setY(0)
          if(r.momentum.lengthSq()>.001&&g.wall){
            point.set(a.x,height+.32,a.z)
            const surface=g.wall(point,tmp.copy(point).add(r.momentum),1)
            if(surface)r.momentum.multiplyScalar(max(0,surface.time-.21/r.momentum.length()))
          }
          if(e.id<0||e.weapon===-1||e.cause==='zone')continue
          if(e.zone==='head'&&(e.rupture??weapons[e.weapon]?.rupture))r.headless=true
          if(gore&&(r.blast||e.zone==='body'&&(e.damage??weapons[e.weapon]?.body)>=100)){
            // Purely visual losses. The authoritative per-zone damage and
            // lost flags remain those of the last simulation tick.
            r.ruptured=true
            r.secondary={la:true,ra:true,[r.fallSide>0?'ll':'rl']:true}
            if(r.blast)r.secondary.ll=r.secondary.rl=true
          }
        }
      }
      // The cooldown can last several seconds, while placing the payload
      // occupies one short motion. Retain the exact sighted attachment point.
      if(a.gadgetReady>(g.clock??g.elapsed)&&a.gadgetReady!==r.held){
        r.handleAge=0;r.deviceKind=a.gadget;r.held=a.gadgetReady;r.action=null
      }
      const fixing=r.deviceKind==='reinforce'
      r.engage=r.handleAge/(fixing?.674:.433)
      r.pumpLoad=a.weapon===4?damp(r.pumpLoad,a.reload?1:0,a.reload?21:30,dt):0
      r.tool=g.mode!=='siege'&&a.alive&&!a.reload?envelope(r.engage,0,.281,.638,1):0
      r.grab=r.tool*smooth((r.engage-.18)/.322)
      r.remote=damp(r.remote,a.alive&&a.reconId!=null?1:0,21,dt)
      r.work=1-((a.boardUntil??0)-g.elapsed)/1.18
      r.build=a.alive&&a.boardUntil>g.elapsed?envelope(r.work,0,.184,.87,1):0
      const stroke=smooth((r.work-.17)/.72)*3
      r.tier=.94-smooth((r.work-.27)/.49)*1.93
      r.tap=sin(PI*stroke)**4
      if(a.stance){
        // The upper spine follows the eyes first, then drags the shoulders
        // through the turn. Foot plants remain attached to the floor.
        r.aimBias=damp(r.aimBias,limit(r.rotary*.111,.38)*(1-r.sight),11,dt)
        r.motionCarry=damp(r.motionCarry,min(1,r.pace*.422)*(1-r.sight),12,dt)
      }
      actorBounds.radius=flying?6.1:r.prone>.05?2.04:1.55
      actorBounds.center.set(a.x,height-r.airDrop+(flying?3.5:.92),a.z)
      const offscreen=r.expired||!isView&&(island&&distance2>drawDistance*drawDistance||!cameraBounds.intersectsSphere(actorBounds))
      // Keep time, blend weights, firing and lifetime state current. Only the
      // bone solve can sleep. Visible injuries and new lives are never skipped.
      if(offscreen&&!a.dummy&&!newLife&&!r.events.length&&r.impact>1.6&&a.alive){
        base.position.set(a.x,a.y||0,a.z)
        base.rotation.y=a.yaw
        r.sleeping=true
        bursts.userData.shot.x=1
        continue
      }
      const opened=gore&&r.ruptured
      loadout(r,a,flying,distance2)
      body.geometry=outfit(lod+'Body',opened,r)
      r.breach.visible=opened
      mat.userData.breach.value=Number(opened)
      if(r.physics){
        // Keep the last physical transforms independent of the dormant
        // actor. A corpse can fall away from the original cell or floor.
        const still=updateRig(g,r,dt)
        actorBounds.center.copy(base.position)
        actorBounds.radius=1.84
        base.visible=!isView&&!r.expired&&(!island||distance2<=drawDistance*drawDistance)&&cameraBounds.intersectsSphere(actorBounds)
        for(const tag of ['l','r'])for(const joint of ['a','l']){
          const name=tag+joint
          limbs[name].visible=!a.lost[name]&&!(opened&&r.secondary[name])
        }
        damagePose(g,r,physical,shotBy,opened,gore)
        shadeRig(r,g,quality&&!lod&&base.visible,dt)
        if(still)r.still={lod,gore,quality}
        continue
      }
      if(isView&&!flying&&weaponScene.visible)firstPerson(a,r,dt,aim,g)
      base.visible=(!isView||flying)&&!offscreen
      base.position.set(a.x,height,a.z)
      base.rotation.set(0,a.yaw,0,'YXZ')
      if(flying){
        airPose(r,dt,quality,distance2)
        damagePose(g,r,physical,shotBy,false,gore)
        r.sleeping=true
        continue
      }
      shadow.visible=!(a.airborne||a.vault||a.rope)&&distance2<48*48
      r.slopeX=r.slopeZ=0
      r.incline.identity()
      if(island&&distance2<48*48&&g.map?.ground&&!a.airborne){
        const surface=g.map.ground
        if(Math.abs(surface(a.x,a.z)-height)<.15){
          const half=.265
          const gx=limit((surface(a.x+half,a.z)-surface(a.x-half,a.z))/(2*half),.66)
          const gz=limit((surface(a.x,a.z+half)-surface(a.x,a.z-half))/(2*half),.66)
          r.slopeX=gx*facing-gz*heading
          r.slopeZ=gz*facing+gx*heading
          r.incline.setFromUnitVectors(yAxis,tmp.set(-r.slopeX,1,-r.slopeZ).normalize())
        }
      }
      shadow.quaternion.copy(r.incline)
      r.fall=a.alive?0:min(1,r.fall+dt*((r.headless?1.69:1.42)+.117*r.stance))
      // Decide once per death. Toggling physics later must not reset a body
      // already lying on the floor or throw the weapon a second time.
      const siegeFallActive=!a.alive&&g.mode==='siege'&&(r.landingPose||g.graphics?.siegeRagdoll===false)
      const physicalFall=!a.alive&&!siegeFallActive&&physical&&!!g.nearby&&!!g.ground
      const t=physicalFall?0:r.fall
      if(siegeFallActive){
        if(siegeFall(g,r,a,height,t,dt)&&t===1)r.still={lod,gore,quality,revision:g.map?.revision}
      }else if(t>0){
        base.position.addScaledVector(r.momentum,1-(1-t)**3)
        if(island||height>0){
          // An elimination in freefall must continue down to the actual
          // heightfield even when that actor no longer receives input ticks.
          const floor=g.ground?.(base.position.x,base.position.z,height+.06)??groundY(g,base.position,height+.06)
          r.airTime+=dt
          r.airDrop=min(height-floor,max(0,-(a.vy||0))*r.airTime+4.905*r.airTime*r.airTime)
          base.position.y=max(floor,height-r.airDrop)
          if(t===1&&r.impact>1.8&&base.position.y<=floor+.001)r.still={lod,gore,quality}
          base.quaternion.multiply(align.identity().slerp(r.incline,smooth(t)))
        }else if(t===1&&r.impact>1.8)r.still={lod,gore,quality}
      }
      const down=smooth((t-.067)/.812)
      const buckle=smooth((t-.031)/.29)*(1-smooth((t-.41)/.36))
      const impact=sin(max(0,min(1,(t-.72)/.213))*PI)
      const settle=smooth((t-.732)/.246)
      const throwSide=r.forceSide*.16+r.skid*.082
      const walk=r.walk*(1-down)*(1-max(r.hurdle,r.air))
      const plant=r.plant*(1-down)
      const stride=r.stroke
      const bob=(1+r.heave)*(.016+.019*r.rush)*walk
      const leanIn=r.launch*(1-down)*(1-r.hurdle)
      const bank=r.bank*walk
      const torsion=(.043+.082*r.rush)*walk*r.swing
      const breath=sin(g.elapsed*2.7+a.id*.73)*(1-walk)*(1-down)
      const reload=a.weapon===4?r.pumpLoad:a.reload>0?sin(a.reload/a.reloadTime*PI):0
      const i=a.weapon
      const hand=a.lost.ra?-1:1
      const sight=r.sight*(1-down),sprint=r.sprint*(1-down)
      const lean=(a.dummy?-.045:-.092-.057*sight-.134*sprint-.075*leanIn-.261*r.hurdle-.085*r.air-.096*r.landing)+r.stance*.018
      const sway=walk*.028*stride-.042*bank+.017*r.sideWeight*(1-down)+.009*sprint*stride+.016*r.turnStep*stride
      const push=r.kick*(1-down)
      const leftLean=(a.lost.ll?1:0)-(a.lost.rl?1:0)
      const armLoad=(a.lost.la?1:0)-(a.lost.ra?1:0)
      const speed=(r.zone==='head'?26:r.zone==='la'||r.zone==='ra'?23:19)
      const force=sin(min(PI,r.impact*speed))*Math.exp(-r.impact*4)*r.impulse
      const release=sin(max(0,min(PI,(r.impact-.102)*12)))*Math.exp(-r.impact*7)*r.impulse
      const flinch=force-.68*release
      const hitHead=r.zone==='head'?flinch:0
      const hitChest=r.zone==='body'?flinch:0
      const hitLeg=r.zone==='ll'||r.zone==='rl'?flinch:0
      const hitArm=r.zone==='la'||r.zone==='ra'?flinch:0
      const deadY=(r.collapse>0?.222:.226)-(opened?.042:0)
      const pelvisY=(a.dummy?.814:.796)-.046*walk-.192*plant-.076*hitLeg-.018*sight-.015*r.turnStep-.146*r.landing-.071*r.hurdle
      const ground=mix(pelvisY,deadY,smooth((t-.034)/.68))-.054*buckle+impact*.044+sin(PI*t)*r.rise
      const twist=(a.dummy?0:-hand*(.097+.154*sight+.101*reload))*(1-down)
      const turn=twist+torsion+r.aimBias*.41+walk*stride*(.042+.052*sprint)-.028*r.rotary-.067*plant*hand
      const roll=r.fallSide*(.065*flinch+.18*hitArm+.116*hitLeg)-r.forceSide*.084*flinch+
          .329*r.hurdle+.059*r.air*r.lead+.012*r.rotary-.081*r.sideWeight-.057*hand*sight+.061*reload*hand
      const momentum=r.zone==='ll'||r.zone==='rl'?-.177:r.zone==='head'?.097:0
      const angleBias=r.blast?.241:r.sourceWeapon===10?.158:r.sourceWeapon===4?.136:r.sourceWeapon===8?-.077:0
      const angular=1.493*down+(-.118+momentum+angleBias)*buckle+.063*impact
      const fallLean=r.collapse*angular
      const brace=(leftLean*.065+armLoad*.043)*(1-down)*(a.dummy?.43:1)
      body.position.set(sway+r.fallSide*(.083*down+.019*buckle)+throwSide*down+.044*r.forceSide*flinch,
        ground-bob+.0039*breath,r.collapse*(.156*down+.059*buckle)+.018*hitChest+.012*push)
      body.rotation.set(lean*(1-down)+fallLean+r.hitFore*(.173*hitChest+.071*flinch)-.038*walk-.12*plant+.006*breath+.025*push,
        turn+r.fallSide*(.113*down+.194*flinch)+r.forceSide*.39*r.collapse*down,
        roll+r.fallSide*((.115+.205*r.stance)*down+.198*buckle)+.033*stride*walk+.014*r.stance-brace-.052*r.sideWeight+.088*bank,'YXZ')
      const low=r.kneel*(1-down),prone=r.prone,climb=r.climb*(1-down)
      const crawl=prone*min(1,r.pace*1.64)*(1-down)
      if(low>.001){
        body.position.lerp(tmp.set(sway,.362+.072*walk+.008*breath-.5*bob,.162-.056*walk),low)
        body.rotation.y*=1-.708*low
        body.rotation.z*=1-.4*low
        body.rotation.x=mix(body.rotation.x,-.353-.049*sight-.117*plant-.132*walk+.031*push,low)
      }
      if(prone>.001){
        const pull=crawl*cos(r.crawl)
        body.position.lerp(tmp.set(.04*pull,.203+.017*pull+.004*breath,.703+.032*pull),prone)
        body.rotation.x=mix(body.rotation.x,-1.418-.15*down+.012*breath+.024*push+.041*flinch,prone)
        body.rotation.y=mix(body.rotation.y,-.041*hand+.052*pull+.092*r.fallSide*down,prone)
        body.rotation.z=mix(body.rotation.z,.08*pull+.041*r.hitSide*flinch+.206*r.fallSide*down,prone)
      }
      if(climb>.001){
        const step=.045*r.friction*sin(r.crawl*2)
        body.position.lerp(tmp.set(-.178*r.hangX,.813+step,-.178*r.hangZ),climb)
        body.rotation.x=mix(body.rotation.x,.246*r.hangZ+.014*breath+.037*push,climb)
        body.rotation.y=mix(body.rotation.y,-.068*hand+.071*r.friction*cos(r.crawl),climb)
        body.rotation.z=mix(body.rotation.z,-.246*r.hangX+.029*sin(g.elapsed*3.1),climb)
      }
      if(r.tool>0){
        const press=r.grab*(1-prone)
        body.rotation.x-=.148*press
        body.rotation.y-=.161*hand*press
        body.position.y-=.066*press*(1-low)
      }
      if(a.stance&&a.alive){
        body.rotation.z+=.072*r.aimBias+.047*r.motionCarry*r.side
        body.position.z+=.011*walk*r.stroke-.013*r.launch
      }
      const device=max(r.remote,r.build)
      if(device>.01){
        body.rotation.x-=(.085*r.remote+.174*r.tap*r.build)*(1-prone)
        body.rotation.y+=.184*r.build*(1-prone)*(.6-r.tap)
        body.position.y-=.039*r.tap*r.build*(1-prone)
      }
      body.position.y+=r.stairOffset
      head.position.x=a.dummy?0:hand*(.024+.027*sight)*(1-down)
      head.position.z=-.018-.059*sight-.032*sprint
      head.position.y=.654-.023*sight
      const scanning=!a.dummy&&!a.target&&a.alive?(1-sight)*(1-sprint)*(1-reload)*(1-plant):0
      const glance=scanning*(.113*sin(g.elapsed*1.63+a.id*4.31)+.046*sin(g.elapsed*3.13+r.stance))
      const temple=down*(r.collapse>0?.57:-.173)+(opened?.034:0)*settle
      head.rotation.set((-.02+.013*r.stance+a.pitch*.81+.036*walk+.097*(sight+sprint)+.052*leanIn+.024*r.heave*walk-.203*reload-.29*plant)*(1-down)+r.hitFore*(.42*hitHead+.062*flinch)+temple+.018*breath-.201*impact+.031*push,
        glance-.92*turn+r.fallSide*(.743*down+.37*hitHead)+.042*r.stance+.018*r.rotary+hand*.109*reload,
        -r.fallSide*(.163*down+.178*hitHead)+brace*.64-.131*hand*sight+.044*r.sideWeight-.072*bank)
      head.rotation.x-=.168*r.tool*(1-prone)
      head.rotation.y-=.18*r.aimBias
      if(prone+low+climb>.001){
        const brace=prone+low+climb
        const tilt=limit(a.pitch,.79)*.784-.056-.103*reload+.071*push-.114*plant
        head.rotation.x=mix(head.rotation.x,tilt-body.rotation.x-.24*down+.244*hitHead,brace)
        head.rotation.z=mix(head.rotation.z,-body.rotation.z*.73+.034*sin(r.crawl)*crawl+.39*r.fallSide*down,brace)
        head.position.z=mix(head.position.z,-.032-.013*sight+.094*down,prone)
      }
      if(device>.01){
        head.rotation.x=mix(head.rotation.x,-.361+r.tier*.24*r.build-body.rotation.x,device)
        head.rotation.y=mix(head.rotation.y,.043*sin(g.elapsed*5.9),device)
      }
      if(a.stance&&a.alive&&prone<.99&&climb<.99){
        // Keep the aiming eye centred over the hit volume when shoulders
        // twist into the stock. Split the adjustment across pelvis and neck.
        const amount=(1-prone)*(1-climb)*(1-r.tool)*(1-device)*(1-plant)
        tmp.set(0,.155,-.026).applyQuaternion(head.quaternion).add(head.position)
        tmp.applyQuaternion(body.quaternion).add(body.position)
        point.set(-limit(tmp.x,.165),limit(mix(1.624,1.084,low)-tmp.y,.094),
          limit(-.067-tmp.z,.143)).multiplyScalar(amount)
        body.position.addScaledVector(point,.62)
        head.position.addScaledVector(point.applyQuaternion(align.copy(body.quaternion).invert()),.38)
      }
      // Let the temple follow the ground after the secondary neck rebound.
      if(down>.8&&prone<.5){
        vertical.copy(yAxis).applyQuaternion(align.copy(body.quaternion).invert())
        const shoulder=body.position.y+vertical.dot(head.position)
        const n=vertical.applyQuaternion(align.copy(head.quaternion).invert())
        const low=shoulder+n.y*.207-n.z*.036-.102
        head.rotation.x+=r.collapse*limit(low*3.1,.38)*settle
      }
      if(siegeFallActive)head.rotation.x-=.91*prone*settle
      if(prone>.001&&r.fit?.angle){
        // Fold the weight behind the shoulders. Preserve the eye-line and
        // rifle in aim space, even when the hips lie parallel to a wall.
        const turn=r.fit.angle*prone
        rotation.setFromAxisAngle(yAxis,turn)
        body.position.applyQuaternion(rotation)
        align.copy(body.quaternion).premultiply(rotation).invert()
        align.multiply(body.quaternion)
        head.quaternion.premultiply(align)
        body.quaternion.premultiply(rotation)
      }
      installation(r,g,a,hand)
      weaponPose(r,hand,turn,lean,walk,plant,down,hitArm,hitChest)
      if(r.hold){
        weapon.position.y-=.398*r.hold
        weapon.rotateX(-.808*r.hold)
      }
      // Rotate the torso around exactly the same pivot as the hitboxes.
      // Weapon and head counter-roll a little. The boot solve below keeps
      // both feet planted, with the supporting knee taking more weight.
      if(a.lean){
        const shift=a.lean*(1-down),angle=leanAngle*shift
        const pivot=leanPivot(a),x=body.position.x,y=body.position.y-pivot
        body.position.x=cos(angle)*x+sin(angle)*y+.033*shift
        body.position.y=pivot+cos(angle)*y-sin(angle)*x
        body.quaternion.premultiply(rotation.setFromAxisAngle(tmp.set(0,0,1),-angle))
        head.rotation.z+=angle*.397
        weapon.rotateZ(angle*.213)
      }
      if(r.remote>.06&&!r.screen){r.screen=tablet.clone();body.add(r.screen)}
      if(r.build>.06&&!r.driver){r.driver=nailer.clone();body.add(r.driver)}
      if(r.screen){
        r.screen.visible=r.remote>.33&&a.alive
        r.screen.position.set(.009,.537-.338*(1-r.remote),-.414)
        r.screen.rotation.set(-.477+.025*sin(g.elapsed*3.7),.065*sin(g.elapsed*1.47),-.032)
      }
      if(r.driver){
        r.driver.visible=r.build>.36
        r.driver.position.set(hand*.197,.512+.205*r.tier-.367*(1-r.build),-.376-.153*r.tap)
        r.driver.rotation.set(-.024+.159*r.tier-.101*r.tap,.165*hand,-.094*hand)
      }
      if(down>0){
        // The weapon leaves the hands early and lands independently.
        const drop=smooth((t-.072)/.561)
        align.copy(body.quaternion).invert()
        const bounce=max(0,sin((t-.633)*PI/.185))*(t>.633&&t<.818?.066:0)
        const offset=siegeFallActive&&prone>.5?-.254:.15*r.collapse
        local.set((r.landingPose?.gun??hand)*.686,([.036,.071,.071,.069,.038,.043,.049,.043,.043,.086,.039][i])+bounce,offset).sub(body.position).applyQuaternion(align)
        weapon.position.lerp(local,drop)
        const spin=(.66+.48*r.fallSide)*hand+.61*(1-drop)
        rotation.setFromAxisAngle(yAxis,spin).multiply(align.setFromAxisAngle(local.set(0,0,1),hand*(PI/2-.98*sin(drop*PI))))
        weapon.quaternion.slerp(rotation.premultiply(align.copy(body.quaternion).invert()),drop)
      }
      for(const s of [-1,1]){
        const tag=s<0?'l':'r'
        const leg=limbs[tag+'l'],knee=limbs[tag+'k'],boot=limbs[tag+'t']
        const arm=limbs[tag+'a'],forearm=limbs[tag+'f'],palm=limbs[tag+'h']
        leg.visible=!(a.lost[tag+'l']||opened&&r.secondary[tag+'l'])
        const kneeHit=r.zone===tag+'l'
        const legDelay=kneeHit?.127:.263+.045*r.fallSide*s
        legs(r,s,t,walk,plant,smooth((t-legDelay)/(.93-legDelay)),kneeHit?force:0)
        arm.visible=!(a.lost[tag+'a']||opened&&r.secondary[tag+'a'])
        const relaxed=a.dummy
        const primary=s===hand
        // Let the forward shoulder protract and the trigger side settle
        // rearwards. The capsule remains the authoritative gameplay target.
        arm.position.z=(a.dummy?0:primary?.017:-.046-.037*sight)*(1-down)+.037*s*r.swing*sprint
        arm.position.y=.557+(a.dummy?0:(primary?.018:.012)*sight+.023*s*stride*sprint-.018*reload+.014*walk*r.heave)
        const deflect=r.zone===tag+'a'?force:0
        if(relaxed){
          point.set(s*(.311+.009*r.stance+.017*stride*walk+.094*deflect),.018+.012*s*r.stance+.016*walk+.047*deflect,-.091-.023*s*r.stance-.032*s*stride*walk+.13*deflect)
        }else{
          if(primary)point.set(.019*s,-.043,.021).applyQuaternion(weapon.quaternion).add(weapon.position)
          else point.copy(underarm)
          point.y-=.043*deflect
          point.x+=s*.076*deflect
          point.z+=.124*deflect
        }
        if(r.screen?.visible){
          tmp.set(s*.135,-.032-.017*sin(g.elapsed*4.11+s),-.015).add(r.screen.position)
          point.lerp(tmp,r.remote)
        }
        if(r.driver?.visible){
          if(primary)tmp.copy(r.driver.position)
          else tmp.set(-hand*.216,.562+.174*r.tier,-.524-.052*r.tap)
          point.lerp(tmp,r.build)
        }
        if(r.hold)point.lerp(s<0?gripL:gripR,r.hold)
        const armRelease=smooth((t-.061)/(.428+.043*s*r.fallSide))
        if(armRelease>0){
          const loose=r.fallSide*s
          tmp.copy(arm.position).applyQuaternion(body.quaternion).add(body.position)
          tmp.x+=s*(.351+.11*sin(PI*t)+.061*r.stance)
          tmp.y=.058+.185*buckle+(.041+.026*loose)*impact
          tmp.z+=r.collapse*(-.213+.132*loose+.076*r.stance)
          tmp.y+=.077*(1-smooth((t-.436)/.246))
          tmp.sub(body.position).applyQuaternion(align.copy(body.quaternion).invert())
          point.lerp(tmp,armRelease)
        }
        arms(arm,forearm,s,point.x,point.y,point.z,a.dummy?0:walk+deflect+.68*push,relaxed?1-armRelease:0,max(prone,smooth((t-.442)/.274)))
        const wrist=relaxed?-.057:primary?.37-.127*reload:.081-.187*reload
        palm.rotation.set(mix(wrist,-.26*s*r.fallSide,down),.17+.36*down+(primary?0:.22*reload),
            -.22*deflect+.43*down+(relaxed?0:s*r.roll*.44*(1-down)))
        arm.castShadow=forearm.castShadow=palm.castShadow=leg.castShadow=knee.castShadow=boot.castShadow=quality
      }
      r.sleeping=false
      const packed=lod&&a.alive&&!a.dummy&&!isView&&!offscreen&&!r.scar&&r.impact>.02&&
        !(a.lost.ll||a.lost.rl||a.lost.la||a.lost.ra)
      if(packed)r.crowd ||= crowdRig(r,own)
      r.crowd?.(packed?uniform(a.team,r.helmet>0):null)
      head.castShadow=body.castShadow=quality
      weapon.visible=r.hold<.34&&!a.dummy && !(a.lost.la&&a.lost.ra)&&r.remote<.33&&r.build<.36
      // Resolve the moving barrels at room distance on either quality tier.
      // Allocate two cartridge meshes only for a nearby break-action reload.
      const opening=i===10&&a.reload>0&&distance2<144
      const detailed=opening||quality&&distance2<(a.reload?49:23)
      if(opening&&!r.pair){
        r.pair=[new T.Mesh(fpModels.Shell,mat),new T.Mesh(fpModels.Shell,mat)]
        mechanism.add(...r.pair)
      }
      if(r.pair)for(let j=0;j<2;j++){
        if(opening)cartridgePose(r.pair[j],j*2-1,a,1-a.reload/a.reloadTime,0)
        else r.pair[j].visible=false
      }
      weapon.geometry=models[(detailed?'Gun':'Distant')+i]
      mechanism.visible=detailed&&r.magVisible
      mechanism.geometry=i===0?models.Slide:i<3?models.Magazine:models['Feed'+i]
      shadow.position.set(0,.018,.653*prone)
      if(r.fit?.angle){
        shadow.position.applyAxisAngle(yAxis,r.fit.angle*prone)
        shadow.rotateY(r.fit.angle*prone)
      }
      shadow.scale.z=1+max(down,1.16*prone)
      pulse(bursts,r.fire,i,dt,0,null,a.ammo)
      damagePose(g,r,physical,shotBy,opened,gore)
      shadeRig(r,g,quality&&!lod&&base.visible,dt)
      if(physicalFall){
        r.physics=releaseRig(r)
        bursts.visible=false
        if(r.driver)r.driver.visible=false
        if(r.screen)r.screen.visible=false
        updateRig(g,r,dt)
      }
    }
    updateArchive(g,life,gore)
    animateFragments(g,dt)
  }
  return {weaponScene,weaponCamera,lens,rigs,fragments,remains,update,dispose(){
    crowd.removeFromParent()
    pieces.removeFromParent()
    weaponScene.clear()
    for(const r of resources)r.dispose()
  }}
}
export {geometry}

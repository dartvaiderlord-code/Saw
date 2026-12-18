// The local rig uses one surface program across independently animated pieces.
import {kitLight,kitGLSL,fabricGLSL,updateKitLight} from './kit-light.js'
import {duplet} from './duplet.js'
import * as T from './lib/three.module.min.js'
import {GLTFLoader} from './lib/addons/loaders/GLTFLoader.js'

let cached, wear, stamps, liquid, topRounds
async function loadArsenal(){
  const textures=new T.TextureLoader()
  const [kit,patina,ink,film,pair]=await Promise.all([
    new GLTFLoader().loadAsync(new URL('./assets/arsenal.glb',import.meta.url).href),
    textures.loadAsync(new URL('./assets/arsenal-wear.webp',import.meta.url).href),
    textures.loadAsync(new URL('./assets/arsenal-stamps.png',import.meta.url).href),
    textures.loadAsync(new URL('./assets/arsenal-liquid.png',import.meta.url).href),duplet()
  ])
  wear=patina
  wear.wrapS=wear.wrapT=T.RepeatWrapping
  wear.anisotropy=4
  liquid=film
  liquid.wrapS=liquid.wrapT=T.RepeatWrapping
  liquid.flipY=false
  liquid.anisotropy=2
  stamps=ink
  stamps.flipY=false
  stamps.anisotropy=4
  const geometry=Object.fromEntries(kit.scene.children.map(n=>[n.name,n.geometry]))
  topRounds=[null,geometry.TopRound1,geometry.TopRound2,null,null,geometry.TopRound5]
  return {...geometry,Gun10:pair.Gun10,Breech10:pair.Breech10,Latch10:pair.Latch10}
}
export async function arsenal(){return cached ||= loadArsenal()}

// Wetness and transferred stains belong to equipment, independent of its
// view-space pose. A fresh life gets a clean set of sleeves and magazines.
const weather={value:new T.Vector4()}
const sunlight={value:new T.Vector3(0,1,0)}
const transfer={value:new T.Vector4()}
const landscape={value:null}
const lighting={
  portalGlow:{value:new T.Vector4()},
  rigToWorld:{value:new T.Matrix4()},sunProjection:{value:new T.Matrix4()},
  shadowAtlas:{value:null},texelSize:{value:0},
  palms:{value:[new T.Vector3(),new T.Vector3()]},
  receiver:{value:[new T.Vector3(),new T.Vector3()]}
}
// The hands have a narrower projection and a separate depth buffer. Project
// each fragment back into the city's light field in metres before shading.
export function lightEquipment(camera,port,actors,quality){
  const sun=port.sun
  const active=quality&&sun.shadow.map
  lighting.texelSize.value=active?1/sun.shadow.mapSize.x:0
  lighting.shadowAtlas.value=active?sun.shadow.map.texture:null
  lighting.rigToWorld.value.copy(camera.matrixWorld)
  lighting.sunProjection.value.copy(sun.shadow.matrix)
  const lights=actors.weaponScene.children
  const direct=lights.find(l=>l.isDirectionalLight)
  if(direct){
    direct.color.copy(sun.color)
    if(active)direct.intensity=sun.intensity
  }
}
const layers=new Float32Array(13)
const ceiling=new T.Vector3()
let owner=null,life=null,wet=0,age=0,offset=.17

// Small analytic contact shadows where the independently animated gloves
// meet the rifle or the loose magazine. The centres follow the final pose,
// including the mirrored rig and gestures, without a second depth pass.
export function setGripShadows(root,left,right,reach){
  const [a,b]=lighting.palms.value
  a.set(-.034,-.012,-.006).applyQuaternion(left.quaternion).add(left.position).applyMatrix4(root.matrix)
  b.set(.021,-.016,.005).applyQuaternion(right.quaternion).add(right.position).applyMatrix4(root.matrix)
  if(!left.visible)a.set(0,0,20)
  if(!right.visible)b.set(0,0,20)
  const [start,end]=lighting.receiver.value
  start.set(0,.034,.018).applyMatrix4(root.matrix)
  end.set(0,.046,-reach*.79).applyMatrix4(root.matrix)
}

export function updateArsenal(g,camera,dt,quality,image=null,port=null){
  updateKitLight(g,port,quality)
  const actor=g.view
  const p=camera.position
  const glow=lighting.portalGlow.value
  glow.w=0
  if(quality&&g.map?.portals)for(const gate of g.map.portals){
    const d2=(p.x-gate.x)**2+(p.z-gate.z)**2
    if(d2<32){
      glow.set(gate.x-p.x,1.25-p.y,gate.z-p.z,0).applyMatrix4(camera.matrixWorldInverse)
      glow.w=1-d2/32
      break
    }
  }
  // Check overhead locally so entering shelter stops new precipitation.
  const outdoors=quality&&!g.wall(p,ceiling.set(p.x,p.y+12,p.z),1)
  const rain=kitLight.kitClimate.value!==0
  // The rifle magazine meshes carry a staggered pair of cartridges with
  // identical topology. Display just the first on a last-round inspection.
  const equipmentIndex=Number.isInteger(actor.weapon)&&actor.weapon>=0?actor.weapon+2:-1
  const rounds=topRounds?.[actor.weapon]
  if(rounds){
    const fresh=actor.reload>0&&1-actor.reload/actor.reloadTime>.42
    const single=fresh?actor.ammo+actor.reserve===1:actor.ammo===1
    rounds.setDrawRange(0,rounds.index.count/(single?2:1))
  }
  if(actor!==owner||actor.lost!==life){
    owner=actor
    life=actor.lost
    wet=rain&&outdoors?.61:0
    layers.fill(0)
    age=0
  }
  wet=rain?wet+((outdoors?1:0)-wet)*(1-Math.exp(-dt*(outdoors?.73:.21))):0
  landscape.value=quality?image:null
  sunlight.value.copy(camera.userData.sun||T.Object3D.DEFAULT_UP).transformDirection(camera.matrixWorldInverse)
  // Narrow the time domain to keep mediump uniforms stable in long sessions.
  weather.value.set((g.elapsed||0)%(20*Math.PI),wet,landscape.value?1:0,outdoors?1:0)
  if(g.gore===false||g.cleanFx){
    layers.fill(0)
    transfer.value.set(0,0,0,0)
    return
  }
  age+=dt
  for(let i=0;i<layers.length;i++){
    const wash=dt*(.016+.031*wet+.047*Math.min(1,age*.35))
    layers[i]=Math.max(0,layers[i]-wash)
  }
  // Clothing can be hit directly. Backspatter on the receiver requires
  // nearby contact, and falls off quickly beyond arm's reach.
  for(const e of g.events){
    if(e.type!=='hit'||e.target==null||e.mat!=='body')continue
    const self=e.target===actor.id
    const distance=Math.hypot(e.x-p.x,e.z-p.z,e.y-p.y+.25)
    if(!self&&distance>=3.65)continue
    const close=self?.74:Math.max(0,1-distance/3.65)
    const power=close*(e.lost||e.hp<=0?1.38:.49+Math.min(1,e.damage*.009))
    if(!layers.some(Boolean)){
      offset=(offset+.381966)%1
    }
    age=0
    const left=self&&e.zone==='la',right=self&&e.zone==='ra'
    layers[0]=Math.min(1,layers[0]+power*(left?1.9:right?.3:1.04))
    layers[1]=Math.min(1,layers[1]+power*(right?1.9:left?.33:.79))
    if(equipmentIndex>=2)layers[equipmentIndex]=Math.min(1,layers[equipmentIndex]+power*(self?.62:1.1))
  }
  transfer.value.set(layers[equipmentIndex]||0,layers[0],layers[1],offset)
}

export function gunMaterial(){
  const mat=new T.MeshStandardMaterial({vertexColors:true})
  const aperture=mat.userData.aperture={value:0}
  const varying=`
    varying vec4 vPaint;
    varying vec3 vBody;
    varying vec3 vAxis;
  `
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,lighting,kitLight,{aperture,wearMap:{value:wear},inkMap:{value:stamps},
      landscape,weather,sunlight,transfer,liquidMap:{value:liquid}})
    shader.vertexShader='attribute vec4 _paint;\n'+varying+shader.vertexShader.replace('#include <color_vertex>',`
      #include <color_vertex>
      vBody=position;
      vAxis=normal;
      vPaint=_paint;
      vColor.rgb=pow(vColor.rgb,vec3(2.16));
    `)
    shader.fragmentShader=varying+`
      uniform vec4 portalGlow;
      uniform mat4 rigToWorld;
      uniform mat4 sunProjection;
      uniform sampler2D shadowAtlas;
      ${kitGLSL}
      ${fabricGLSL}
      uniform vec3 palms[2];
      uniform vec3 receiver[2];
      float gripShade(vec3 p,vec3 n,vec3 pivot,float radius){
        vec3 diff=pivot-p;
        float d2=max(dot(diff,diff),.00001);
        float facing=clamp(.65+.59*dot(n,diff)*inversesqrt(d2),0.,1.);
        return 1.-.49*facing*(1.-smoothstep(.18,2.4,d2/(radius*radius)));
      }
      uniform float texelSize;
      uniform float aperture;
      uniform sampler2D wearMap;
      uniform sampler2D inkMap;
      uniform sampler2D liquidMap;
      uniform sampler2D landscape;
      uniform vec4 weather;
      uniform vec4 transfer;
      uniform vec3 sunlight;
    `+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        vec3 axis=abs(normalize(vAxis));
        axis*=axis;
        axis*=axis;
        axis/=dot(axis,vec3(1.));
        vec3 coord=vBody.zyx*3.8;
        vec3 rub=texture2D(wearMap,coord.xy).rgb*axis.x
                +texture2D(wearMap,coord.xz).rgb*axis.y
                +texture2D(wearMap,coord.zy).rgb*axis.z;
        float grain=rub.r-.5;
        float oil=rub.g-.5;
        float id=floor(vPaint.x+.5);
        float metal=id==9.?1.:step(.5,id)*step(id,2.5);
        float cloth=step(3.5,id)*step(id,5.5);
        float occlusion=clamp(vPaint.w/255.,.13,1.);
        float patina=smoothstep(.03,.41,oil+.73*grain);
        float exposed=clamp(1.43*rub.b-.042,0.,1.);
        float wear=metal*clamp(.82*exposed+vPaint.y*(.11+.87*patina),0.,1.);
        float sheen=id==9.?.24:id==2.?.31:.49;
        roughnessFactor=clamp(mix(.69+cloth*.15,sheen,metal)+.32*oil+.24*grain-.19*wear,.25,.94);
        diffuseColor.rgb*=1.+grain*.73+oil*.34;
        diffuseColor.rgb+=vec3(.204,.191,.176)*wear;
        diffuseColor.rgb+=vec3(.019,.011,.005)*metal*patina;
        float footprint=length(fwidth(vBody));
        float closeDetail=1.-smoothstep(.00033,.00165,footprint);
        float nap=0.;
        // The metal has a machined grain along the barrel underneath the
        // finish. Broad scuffs expose brighter steel, leaving the grooves.
        if(metal>.5){
          float lathe=sin(dot(vBody,vec3(5420.,3860.,57.))+.4*grain)*closeDetail;
          float brushed=lathe*(.36+.64*exposed);
          diffuseColor.rgb*=1.+brushed*.123;
          roughnessFactor=clamp(roughnessFactor+.032*lathe-.059*exposed,.18,.94);
        }
        if(id==8.){
          // Laminar grain follows the length of the walnut blank.
          float woodT=vBody.y+.53*vBody.x+.02*sin(vBody.z*23.)+.003*oil;
          vec2 uv=vec2(vBody.z*1.35,woodT*18.);
          float grainMap=texture2D(wearMap,uv).r;
          float pores=sin(woodT*1137.+4.*grainMap+.4*grain)*(1.-smoothstep(.0005,.004,footprint));
          diffuseColor.rgb*=.79+.31*grainMap+.127*pores+.33*sin(woodT*126.+oil*2.);
          diffuseColor.rgb+=vec3(.11,.076,.044)*exposed;
          roughnessFactor=clamp(.371+.25*oil+.24*grain+.039*pores,.24,.63);
        }
        if(cloth>.5){
          vec3 q=vBody*vec3(37.,54.,49.);
          float dye=sin(q.x+q.z+sin(q.y*1.6))+cos(q.y*1.34+.5*q.z+sin(q.x*1.4));
          float twill=sin(dot(vBody,vec3(2222.,3466.,3024.)));
          float warp=sin(dot(vBody,vec3(3114.,-1760.,-1809.)));
          vec2 clothUV=vBody.xy+vBody.z*vec2(.36,.82);
          nap=(.132*twill+.096*warp)*closeDetail;
          if(id==5.)nap+=.256*ripstop(clothUV,footprint);
          // Suede and jacket canvas reflect differently as the wrist turns.
          roughnessFactor=clamp(roughnessFactor+nap*.21+(id==4.?-.11:.044),.58,.96);
          float fibers=nap+.61*grain;
          diffuseColor.rgb*=.91+fibers+smoothstep(-.4,.15,dye+.5*grain)*(id==5.?.26:.1);
        }
        if(id==7.){
          float ink=texture2D(inkMap,vPaint.zw/256.).r;
          if(ink<.34)discard;
          diffuseColor.rgb*=.4*ink;
          occlusion=1.;
        }

        // Oblique projection along the long axis of the barrel. Projection
        // lives in bind space so beads and cloth stains follow the rigid parts.
        vec2 st=vBody.zy+vec2(.81,.645)*vBody.x;
        vec2 bead=vec2(0.);
        float drop=0.;
        float stain=0.;
        float region=id==7.?0.:floor(vPaint.z+.5);
        float damp=weather.y*occlusion*(region==3.?0.:1.);
        float film=damp*(kitClimate<-.5?.28:1.);
        float loading=region==0.?transfer.x:region==1.?transfer.y:region==2.?transfer.z:0.;
        if(weather.y>0.){
          // Gravity feeds small beads on exposed panels. A thin wet film
          // darkens textile, with a much smoother lobe on polished metal.
          vec2 rainCoord=st*4.86;
          vec2 slopes=texture2D(liquidMap,rainCoord).rg-vec2(128./255.);
          float focus=clamp(.69+.37*sin(weather.x*1.3+dot(st,vec2(55.,28.))),.24,1.);
          bead=slopes*film*focus*(1.-.84*cloth);
          drop=smoothstep(.017,.195,length(slopes))*film*focus*(1.-.78*cloth);
          diffuseColor.rgb*=1.-film*(.061+.15*cloth)-drop*.23;
          roughnessFactor=mix(roughnessFactor,.275+.34*cloth,.34*film);
          roughnessFactor=mix(roughnessFactor,.175,drop);
        }
        if(max(transfer.x,max(transfer.y,transfer.z))>.0){
          // Mist and directional satellite trails have different scales. As
          // the film dries, the finer droplets fade away before the darker core.
          vec2 seed=vec2(transfer.w,.51*region+transfer.w);
          vec3 local=vBody*4.06;
          vec3 deposit=vec3(texture2D(liquidMap,local.zy+seed).b,
                         texture2D(liquidMap,local.zx+seed.yx).b,
                         texture2D(liquidMap,local.xy-seed).b);
          float mass=dot(axis,deposit);
          float dust=texture2D(liquidMap,st.yx*6.23-seed).b;
          mass=max(mass,.76*dust);
          // Keep the rear furniture and seams in the shadow of the receiver.
          float reach=region==0.?1.-.52*smoothstep(-.19,.26,vBody.z):1.;
          loading*=reach*clamp(.89+.58*oil,.51,1.);
          float absorb=cloth*.096;
          float opacity=smoothstep(.13,.41,mass*(.94+absorb)+loading*.32-.275+.22*grain);
          stain=opacity*smoothstep(.0,.32,loading)*(.62+.37*loading);
          vec3 dried=vec3(.035,.0018,.0012);
          vec3 fresh=vec3(.156,.0048,.0028);
          vec3 blood=mix(dried,fresh,loading)*(.65+.37*grain+.53*mass-.16*cloth);
          diffuseColor.rgb=mix(diffuseColor.rgb,blood,stain);
          roughnessFactor=mix(roughnessFactor,.55+.13*cloth-.31*loading,stain);
        }
      `)
      .replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        metalnessFactor=metal*((id==9.?.74:id==2.?.72:.43)+.18*wear)*(1.-stain*.91);
        if(id==6.)roughnessFactor=.18;
      `)
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        // Microrelief from the two fields of the surface atlas.
        float relief=grain+.4*oil-.52*rub.b;
        vec3 tx=normalize(dFdx(vViewPosition)+vec3(1.e-10));
        vec3 ty=normalize(dFdy(vViewPosition)+vec3(1.e-10));
        vec2 dx=normalize(dFdx(st)+vec2(1.e-10));
        vec2 dy=normalize(dFdy(st)+vec2(1.e-10));
        vec2 ripple=vec2(dot(dx,bead),dot(dy,bead));
        float textureHeight=relief*(.146+.24*cloth)-.21*stain+.18*nap;
        normal=normalize(normal+tx*(dFdx(textureHeight)-ripple.x)+ty*(dFdy(textureHeight)-ripple.y));
      `)
      .replace('#include <lights_physical_fragment>',`
        // Filter normal-map variance independently of Three's geometry term.
        vec3 detailDelta=normal-nonPerturbedNormal;
        roughnessFactor=sqrt(roughnessFactor*roughnessFactor+min(.055,.43*dot(detailDelta,detailDelta)));
        vec3 levelN=mat3(rigToWorld)*normal;
        float frost=0.;
        if(kitClimate<-.5&&id!=7.){
          // Powder sits on upward-facing surfaces. The field decays when
          // moving indoors and leaves a thin film as the snow melts.
          frost=smoothstep(.22,.75,levelN.y)*damp*(1.-stain)*smoothstep(.18,.48,grain+.52*oil+.092*cloth);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.57,.652,.71),frost*.76);
          metalnessFactor*=1.-frost;
          roughnessFactor=mix(roughnessFactor,.88,frost);
        }
        #include <lights_physical_fragment>
      `)
      .replace('#include <lights_fragment_begin>',`
        vec3 at=(rigToWorld*vec4(-vViewPosition,1.)).xyz;
        float sunMask=weather.w;
        vec3 uvLamp=kitUVW(at);
        vec4 localProbe=kitProbe(uvLamp);
        float tungsten=dot(localProbe.rgb,vec3(.31,.59,.1));
        vec3 towardLight=vec3(0.,1.,0.);
        if(texelSize>0.){
          vec3 mapPoint=(sunProjection*vec4(at,1.)).xyz;
          if(all(lessThan(abs(mapPoint.xy-.5),vec2(.498)))){
            vec2 delta=vec2(.69,.32)*texelSize;
            float s0=unpackRGBAToDepth(texture2D(shadowAtlas,mapPoint.xy+delta));
            float s1=unpackRGBAToDepth(texture2D(shadowAtlas,mapPoint.xy-delta));
            delta=vec2(-delta.y,delta.x);
            float s2=unpackRGBAToDepth(texture2D(shadowAtlas,mapPoint.xy+delta));
            float s3=unpackRGBAToDepth(texture2D(shadowAtlas,mapPoint.xy-delta));
            sunMask=dot(smoothstep(vec4(-.0008),vec4(.0002),vec4(s0,s1,s2,s3)-mapPoint.z),vec4(.25));
          }
          // Sphere gradient from the same probe used to light the room.
          if(tungsten>.012){
            vec3 diff=kitGridType>1.5?vec3(.0045,.0225,.005625):vec3(.00375,.045,.00375);
            vec3 luma=vec3(.31,.59,.1);
            vec3 grad=vec3(dot(kitProbe(uvLamp+vec3(diff.x,0.,0.)).rgb,luma),
                          dot(kitProbe(uvLamp+vec3(0.,diff.y,0.)).rgb,luma),
                          dot(kitProbe(uvLamp+vec3(0.,0.,diff.z)).rgb,luma))-tungsten;
            towardLight=normalize((grad+vec3(.002,.012,.001))*mat3(rigToWorld));
          }
        }
        ${T.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );',
          'getDirectionalLightInfo( directionalLight, directLight );\n#if UNROLLED_LOOP_INDEX == 0\n if(texelSize>0.) directLight.color*=.042+.958*sunMask;\n#endif\n')}
      `)
      .replace('#include <opaque_fragment>',`
        if(aperture>0. && length(vViewPosition.xy)<vViewPosition.z*aperture)discard;
        vec3 viewDir=normalize(vViewPosition);
        vec3 reflected=reflect(-viewDir,normal);
        float fresnel=pow(1.-clamp(dot(normal,viewDir),0.,1.),3.);
        // Cool cloud bank above, warm masonry below, narrow horizon sheen.
        vec3 worldRay=mat3(rigToWorld)*reflected;
        float sky=smoothstep(-.24,.55,worldRay.y);
        float horizon=1.-smoothstep(.0,.48,abs(worldRay.y-.18));
        vec3 ambient=mix(vec3(.062,.042,.026),vec3(.156,.193,.247),sky);
        ambient+=vec3(.13,.105,.079)*horizon;
        float reflection=mix(.16,1.,metal)*(1.-stain*.74)*(1.-frost);
        if(id==6.)reflection=.92;
        if(weather.z>.5){
          // The viewmodel is composited over a completed scene. Its radiance
          // gives rough conductors a low-frequency reflection of that scene.
          vec2 uv=vec2(.5,.46)+reflected.xy*vec2(.437,.419);
          vec2 blur=vec2(.031,.022)*roughnessFactor;
          vec3 skyImage=texture2D(landscape,uv+blur).rgb;
          skyImage+=texture2D(landscape,uv-blur).rgb;
          skyImage+=texture2D(landscape,uv+vec2(blur.y,-blur.x)).rgb;
          ambient=mix(ambient,min(skyImage/3.,vec3(.63)),.43);
        }
        float spec=pow(max(0.,dot(reflected,sunlight)),mix(29.,92.,drop));
        outgoingLight+=ambient*(.044+fresnel*.44+wear*.34+.21*drop)*reflection;
        outgoingLight+=kitSunTint*spec*sunMask*(reflection*.115+.38*drop);
        if(cloth>.5)outgoingLight+=fibreRim(diffuseColor.rgb,ambient,fresnel,1.-stain,film);
        if(id==6.){
          // Sapphire coating shifts from blue to green at oblique angles.
          vec3 tint=mix(vec3(.14,.41,.58),vec3(.31,.66,.54),fresnel);
          outgoingLight+=ambient*tint*(.21+.53*fresnel)+kitSunTint*spec*sunMask*.55;
        }
        outgoingLight+=vec3(.045,.069,.089)*drop*max(0.,reflected.y);
        outgoingLight+=vec3(.023,.0005,.00025)*stain;
        outgoingLight+=diffuseColor.rgb*(id==3.?1.45:.11);
        vec3 glow=localProbe.rgb;
        float nDotL=clamp(dot(normal,towardLight),0.,1.);
        float lampLobe=pow(max(0.,dot(reflected,towardLight)),mix(96.,4.5,roughnessFactor));
        float warm=2.14;
        outgoingLight+=warm*glow*(diffuseColor.rgb*(.29+.82*nDotL)+
                       reflection*(.041+fresnel*.22+lampLobe*(.55+.2*drop)));
        // Coat response along chamfered steel edges, blue skylight in shade.
        vec3 coat=mix(vec3(.21,.32,.52),vec3(.56,.61,.68),sunMask);
        float edge=metal*clamp(wear*.72+fresnel*.74,0.,1.)*(1.-stain);
        outgoingLight+=coat*edge*(.084+.225*sky+.14*horizon);
        if(portalGlow.w>0.){
          vec3 gate=portalGlow.xyz+vViewPosition;
          float flux=5.2*portalGlow.w/(.92+dot(gate,gate));
          vec3 beam=normalize(gate);
          float glint=pow(max(0.,dot(beam,reflected)),8.);
          outgoingLight+=vec3(.081,.78,1.)*flux*(diffuseColor.rgb*(.17+max(0.,dot(beam,normal)))+
            reflection*(.025+.49*glint+.08*fresnel));
        }
        if(weather.z>.5){
          vec3 point=-vViewPosition;
          if(region==0.){
            occlusion*=gripShade(point,normal,palms[0],.066);
            occlusion*=gripShade(point,normal,palms[1],.063);
          }else if(region<3.){
            vec3 rod=receiver[1]-receiver[0];
            float along=clamp(dot(point-receiver[0],rod)/max(.0001,dot(rod,rod)),0.,1.);
            occlusion*=gripShade(point,normal,receiver[0]+rod*along,.059);
          }
        }
        outgoingLight*=occlusion*(.46+.54*localProbe.a);
        #include <opaque_fragment>
      `)
  }
  return mat
}

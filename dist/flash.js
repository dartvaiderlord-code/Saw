import * as T from './lib/three.module.min.js'

// One batch per muzzle. Each card spans a 3D segment, with width measured in
// metres in its own view plane. The jet keeps its silhouette even end-on.
const muzzles=[[0,.059,-.23],[0,.041,-.585],[0,.041,-.784],
  [0,.046,-.83],[0,.065,-.735],[0,.052,-.602],[0,.069,-.287],[0,.046,-.327],
  [0,.068,-.802],[0,.071,-.442],[0,.058,-.711]]
const lengths=[.74,1,.97,1.31,1.4,1.1,.93,.68,1.14,1.63,1.54], energies=[.46,.86,.61,1.05,1.27,.88,.91,.53,1.31,1.78,1.52]
const uniforms=`
  uniform vec4 shot;  // seconds, random phase, weapon, eye alignment
  uniform float power;
  varying vec2 q;
  varying vec4 info;
`
const vertexShader=uniforms+`
  uniform mat4 emission;
  uniform float smokeAmount;
  float hash(float a){return fract(sin(a*17.821)*1231.342);}
  void main(){
    bool launcher=(shot.z==9.||shot.z==11.);
    bool exhaust=shot.z==11.;
    float age=shot.x*(launcher?.77:1.);
    float kind=position.x;
    float id=position.y;
    float h=hash(id+shot.y);
    float s=hash(id+shot.y+3.99);
    float t=hash(id+shot.y+12.37);
    float a=shot.y+id*2.39996;
    vec2 dir=vec2(cos(a),sin(a));
    float size=position.z;
    vec3 start=vec3(0.,0.,-.001);
    vec3 end=start;
    float brightness=1.;
    if(kind==0.){
      // A low density cloud persists for a fraction of a second. Individual
      // curls expand at different speeds and drift with the crosswind.
      float u=id/5.;
      float travel=(1.-exp(-age*10.))*(.035+.392*u);
      start=vec3(dir*(.028+travel*.24),-.04*u-travel);
      start.xy+=vec2(.21*age,age*(.19+.23*h));
      end=start;
      size=(.047+.059*u+age*(.22+.12*s));
      if(launcher){
        size*=1.53;
        start.z*=exhaust?1.89:1.21;
        start.xy+=dir*(.022+age*.061);
        end=start;
      }
      brightness=(.36+.64*t)*(.32+.68*smoothstep(.0,.049,age))*(1.-smoothstep(.068,.27+.17*s,age));
    }else if(kind==1.){
      size*=1.+5.*age;
      end.z=start.z=-.048;
      brightness=power;
    }else if(kind==2.){
      // White core surrounded by irregular vent plumes. A longer central
      // plume and more restrained lateral exhaust distinguish the heavy rig.
      float u=1.-.33*clamp(age*28.,0.,1.);
      if(id<.5){
        end=vec3(dir*.011,-(.223+.128*s)*u);
        size*=.88+.34*t;
      }else{
        float spread=shot.z>1.5?.71:1.;
        end=vec3(dir*(.06+.097*t)*spread,-.05-.109*s)*u;
        size*=.65+.54*s;
      }
      brightness=power*(id<.5?.79:.19+.32*h)*u;
    }else{
      // Flecks of unburned propellant, with drag, gravity and short trails.
      float f=1.-exp(-15.*age);
      vec3 velocity=vec3(dir*(.24+.35*h),-.25-.67*s);
      start=velocity*(.053+.26*t+.76*f);
      end=start+velocity*(.023+.113*h)*(1.-f);
      start.y-=4.9*age*age;
      end.y-=4.9*age*age;
      size*=.45+.73*s;
      brightness=(1.-smoothstep(.006,.048+.05*t,age))*(.33+.67*t);
    }
    if(exhaust){
      if(kind==2.){
        end.z*=id<.5?1.83:1.31;
        end.xy*=1.25;
      }
      if(kind==3.)brightness*=.38;
    }
    if(kind==0.||kind==3.)brightness*=smokeAmount;
    info=vec4(kind,brightness,h,s);
    q=uv*2.-1.;
    if(brightness<.001){
      gl_Position=vec4(0.,0.,2.,1.);
      return;
    }
    float scale=length(modelViewMatrix[0].xyz);
    mat4 pose=(kind==0.||kind==3.)?emission:modelViewMatrix;
    vec3 p=(pose*vec4(start,1.)).xyz;
    vec3 r=(pose*vec4(end,1.)).xyz;
    // Do not stretch cards across the eye plane during a rapid turn.
    if(max(p.z,r.z)>-.19){
      gl_Position=vec4(0.,0.,2.,1.);
      return;
    }
    vec2 delta=r.xy*min(p.z,-.001)/min(r.z,-.001)-p.xy;
    vec2 along=length(delta)>.0001?normalize(delta):vec2(1.,0.);
    vec2 side=vec2(-along.y,along.x);
    vec3 point=mix(p,r,uv.x);
    point.xy+=size*scale*(side*q.y+along*q.x);
    gl_Position=projectionMatrix*vec4(point,1.);
  }
`
const fragmentShader=uniforms+`
  float h2(vec2 xy){
    vec3 p=fract(vec3(xy.xyx)*.1031);
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float noise2(vec2 p){
    vec2 i=floor(p);
    vec2 f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(h2(i),h2(i+vec2(1.,0.)),f.x),mix(h2(i+vec2(0.,1.)),h2(i+1.),f.x),f.y);
  }
  float turbulence(vec2 p){
    mat2 m=mat2(1.7,-1.47,1.47,1.7);
    return .52*noise2(p)+.28*noise2(m*p)+.14*noise2(m*m*p)+.06*noise2(m*m*m*p);
  }
  void main(){
    float rad=dot(q,q);
    if(rad>1.)discard;
    float kind=info.x;
    float fade=info.y;
    float alpha=0.;
    vec3 radiance;
    if(kind<.5){
      vec2 p=q*2.57+info.zw*17.+vec2(0.,-shot.x*1.95);
      float n=turbulence(p);
      float mist=turbulence(p+3.*vec2(n-.5,n)+vec2(shot.x,-shot.x));
      float rolls=smoothstep(.19,.81,.45*mist+.55*n);
      alpha=fade*(1.-smoothstep(.02,.98,rad))*(.012+.203*rolls);
      radiance=mix(vec3(.168,.185,.217),vec3(.62,.67,.708),rolls);
      radiance+=vec3(.8,.239,.045)*power;
      if((shot.z==9.||shot.z==11.)){
        alpha*=1.69;
        radiance*=vec3(1.03,.96,.83);
      }
    }else if(kind<1.5){
      radiance=vec3(1.,.254,.044)*fade*.42*(exp(-5.4*rad)-.00452);
    }else if(kind<2.5){
      vec2 p=q*vec2(3.8,2.1)+info.zw*61.+vec2(-shot.x*33.,0.);
      float n=turbulence(p);
      float sampleHeat=max(0.,1.-rad+(n-.56)*1.64-.24*q.x);
      float heat=sampleHeat*sampleHeat*(1.-smoothstep(.47,1.,rad));
      vec3 flame=vec3(2.48,.384,.036)*heat;
      flame+=vec3(.91,.97,.416)*heat*heat;
      flame+=vec3(.57,.53,.42)*pow(heat,3.);
      radiance=flame*fade;
    }else{
      radiance=vec3(4.12,1.43,.272)*fade*pow(1.-rad,2.)*(.75+.47*q.x);
    }
    // Aiming keeps the visual centre clear, including the magnified lens.
    float eye=1.-shot.w*(kind<.5?.82:.982);
    gl_FragColor=vec4(max(vec3(0.),radiance)*(kind<.5?1.:eye),alpha*eye);
    #include <colorspace_fragment>
    if(kind<.5)gl_FragColor.rgb*=gl_FragColor.a;
  }
`
export function createFlash(own){
  const pos=[],uv=[],index=[]
  function cards(kind,count,size){
    for(let i=0;i<count;i++){
      const n=pos.length/3
      for(let j=0;j<4;j++)pos.push(kind,i,kind===2&&!i?.088:size)
      uv.push(0,0,1,0,1,1,0,1)
      index.push(n,n+1,n+2,n,n+2,n+3)
    }
  }
  cards(0,6,0)
  cards(1,1,.254)
  cards(2,7,.046)
  cards(3,13,.0023)
  const flareGeo=own(new T.BufferGeometry())
  flareGeo.setIndex(index)
  flareGeo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  flareGeo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  const flareMats=own(new T.ShaderMaterial({
    uniforms:{shot:{value:new T.Vector4()},power:{value:0},smokeAmount:{value:1},emission:{value:new T.Matrix4()}},
    vertexShader,fragmentShader,transparent:true,side:T.DoubleSide,
    // Additive flame and premultiplied soot in a single transparent draw.
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
    depthWrite:false,forceSinglePass:true
  }))
  return {flareGeo,flareMats}
}

function plume(root,geometry,material,firstPerson){
  const node=new T.Mesh(geometry,material)
  node.visible=false
  node.frustumCulled=false
  node.userData={shot:new T.Vector4(1,0,-1,0),power:0,light:0,firstPerson}
  const ejected=new T.Matrix4()
  let eye=null,capture=false
  node.userData.emit=camera=>{eye=camera;capture=true}
  node.onBeforeRender=(renderer,scene,view)=>{
    const pose=material.uniforms.emission.value
    // Freeze the plume in the environment when it leaves the muzzle. This
    // also keeps the smoke from snapping to a later aim or recoil angle.
    if(capture){
      if(eye)ejected.multiplyMatrices(eye.matrixWorld,node.matrixWorld)
      else ejected.copy(node.matrixWorld)
      capture=false
    }
    pose.multiplyMatrices((eye||view).matrixWorldInverse,ejected)
    material.uniforms.shot.value.copy(node.userData.shot)
    material.uniforms.smokeAmount.value=(eye||view).userData.smoke??1
    material.uniforms.power.value=node.userData.power
    material.uniformsNeedUpdate=true
  }
  root.add(node)
  return node
}
export function flash(root,geometry,material,firstPerson=false){
  const node=plume(root,geometry,material,firstPerson)
  // The rear exhaust is off camera in first person. Third-person launchers
  // have a separate, reversed plume so they remain legible in profile.
  if(!firstPerson){
    const vent=plume(node,geometry,material,false)
    node.userData.vent=vent
    vent.rotation.y=Math.PI
    vent.scale.set(1.19,1.19,1.7)
  }
  return node
}
export function pulse(node,k,gun,dt=1/60,ads=0,camera=null,ammo=0){
  const state=node.userData,s=state.shot
  if(k===1){
    s.set(0,Math.random()*98,gun,0)
    state.emit(camera)
    node.position.set(...muzzles[gun])
    if(gun===10)node.position.x=ammo?.016:-.016
    node.scale.setScalar(lengths[gun]*(.89+.23*Math.random())*(state.firstPerson?1:1.16))
  }else if(gun!==s.z)s.x=1
  else s.x+=dt
  node.visible=s.x<(gun===9?.57:.44)
  s.w=ads
  state.power=Math.max(0,1-s.x/.048)**2*(gun===2?.77:gun===9?.69:1)
  const vent=state.vent
  if(vent){
    vent.visible=gun===9&&node.visible
    if(vent.visible){
      if(k===1){
        vent.position.z=.908/node.scale.z
        vent.userData.emit(camera)
      }
      vent.userData.power=1.19*state.power
      vent.userData.shot.set(s.x,s.y+7,11,0)
    }
  }
  state.light=Math.max(0,1-s.x/.061)**2*energies[gun]*(1-.42*ads)
}

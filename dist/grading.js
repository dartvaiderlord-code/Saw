import {floorReflection} from './floor-reflections.js'
import {meter,film} from './exposure.js'
import {lightEquipment} from './arsenal.js'
import {Visor} from './atmosphere.js'
import * as T from './lib/three.module.min.js'

// Depth-driven indirect shadows and highlight diffusion for the world. The
// foreground equipment is composited afterwards, with its own camera and lights.
const vertex=`
  varying vec2 coord;
  void main(){coord=uv; gl_Position=vec4(position.xy,0.,1.);}
`
// Single-scattering approximation in the same coordinate system as the
// shadow atlas. Integrate along a camera ray up to the nearest solid face.
// A separate low-resolution pass keeps the 3D lookups off the full-size image.
const mist=`
  varying vec2 coord;
  uniform vec2 projection;
  uniform vec2 span;
  uniform sampler2D depth;
  uniform sampler2D sunDepth;
  uniform highp sampler3D lantern;
  uniform mat4 cameraPose;
  uniform mat4 solarMatrix;
  uniform vec3 destination;
  uniform float budget;
  uniform vec2 px;
  uniform sampler2D image;
  #include <packing>
  void main(){
    float deviceZ=texture2D(depth,coord).r;
    float z=span.x*span.y/(span.y-deviceZ*(span.y-span.x));
    vec3 ray=mat3(cameraPose)*vec3((coord*2.-1.)/projection,-1.);
    float d=min(z*length(ray),32.);
    ray=normalize(ray);
    float angular=max(0.,dot(destination,ray));
    float phase=.43+.39*angular*angular+.91*pow(angular,12.);
    vec3 origin=cameraPose[3].xyz;
    vec3 sunO=(solarMatrix*vec4(origin,1.)).xyz;
    vec3 sunD=(solarMatrix*vec4(ray,0.)).xyz;
    float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    float contrib=0.,warm=0.;
    float steps=budget>.75?24.:12.;
    float stepLen=d/steps;
    for(int i=0;i<24;i++){
      if(float(i)>=steps)break;
      float t=(float(i)+noise)*stepLen;
      vec3 p=origin+t*ray;
      float amp=1.-.56*smoothstep(1.,9.,p.y);
      vec3 solar=sunO+sunD*t;
      if(all(lessThan(abs(solar.xy-.5),vec2(.499)))){
        float blocker=unpackRGBAToDepth(texture2D(sunDepth,solar.xy));
        contrib+=amp*smoothstep(-.002,.0008,blocker-solar.z);
      }
      if(p.y<7.98&&p.y>=0.){
        float l=texture(lantern,p*vec3(1./96.,.125,1./96.)+vec3(.5,0.,.5)).r;
        warm+=l*l;
      }
    }
    vec3 scatter=vec3(1.,.559,.249)*(phase*.0032*contrib)+vec3(1.,.394,.114)*(.026*warm);
    // Wide, low-weight halation around bright windows and fixtures.
    vec3 diffuseGlow=vec3(0.);
    vec2 dir=vec2(cos(6.283*noise),sin(6.283*noise));
    for(int i=0;i<12;i++){
      vec3 c=min(texture2D(image,coord+dir*px*(8.+float(i)*4.2)).rgb,vec3(3.));
      float l=dot(c,vec3(.239,.66,.101));
      diffuseGlow+=c*smoothstep(.57,1.51,l);
      dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
    }
    gl_FragColor=vec4(scatter*stepLen+diffuseGlow*.008,d/32.);
  }
`
const lighting=`
  uniform sampler2D image;
  uniform sampler2D depth;
  uniform vec3 lightSource;
  uniform bool ssao, highlights, bounce;
  uniform vec3 sunDirection;
  uniform vec2 projection;
  uniform vec2 span;
  uniform vec2 px;
  varying vec2 coord;
  ${floorReflection}
  // A half-size fragment centre can lie on the boundary of four depth
  // texels. Use the same full-size texel for both its Z and its view ray.
  vec3 reconstruct(ivec2 cell){
    cell=clamp(cell,ivec2(0),textureSize(depth,0)-1);
    float buffer=texelFetch(depth,cell,0).r;
    float z=span.x*span.y/(span.y-buffer*(span.y-span.x));
    vec2 uv=(vec2(cell)+.5)*px;
    return vec3((uv*2.-1.)*z/projection,-z);
  }
  vec3 glow(vec3 sampleColor){
    float weight=dot(sampleColor,vec3(.2126,.7152,.0722));
    return sampleColor*smoothstep(.53,1.11,weight);
  }
  void main(){
    ivec2 cell=ivec2(gl_FragCoord.xy)*2;
    vec3 loc=reconstruct(cell);
    vec3 p=reconstruct(cell+ivec2(1,0))-loc;
    vec3 q=loc-reconstruct(cell-ivec2(1,0));
    vec3 r=reconstruct(cell+ivec2(0,1))-loc;
    vec3 s=loc-reconstruct(cell-ivec2(0,1));
    vec3 n=normalize(cross(abs(p.z)<abs(q.z)?p:q,abs(r.z)<abs(s.z)?r:s)+vec3(0.,0.,.000000001));
    vec2 g=gl_FragCoord.xy;
    float jitter=fract(52.982*fract(dot(g,vec2(.06711056,.00583715))));
    float start=6.283185*jitter;
    vec2 ray=vec2(cos(start),sin(start));
    float obscured=0.;
    vec3 indirect=vec3(0.);
    if((ssao||bounce)&&-loc.z<52.){
      // Six azimuths. Accumulate only increases of the horizon angle along
      // each line, with a larger falloff for nearby contact shadows.
      vec2 radius=min(vec2(.18),projection*.51/max(.3,-loc.z));
      for(int i=0;i<6;i++){
        float horizon=.058;
        for(int j=0;j<4;j++){
          float stepNo=(float(j)+.5+.47*jitter)*.25;
          vec2 offset=ray*(radius*stepNo*stepNo+px*1.25);
          ivec2 neighbour=clamp(cell+ivec2(round(offset/px)),ivec2(0),textureSize(depth,0)-1);
          vec3 delta=reconstruct(neighbour)-loc;
          float d2=max(.000001,dot(delta,delta));
          float elevation=dot(n,delta)*inversesqrt(d2);
          float angle=max(0.,elevation-horizon);
          float falloff=max(0.,1.-d2*.93);
          // Each newly covered portion of the horizon also supplies
          // diffuse light. Reject distant geometry, sky and backfaces.
          float solid=angle*falloff*falloff;
          obscured+=solid;
          if(bounce&&solid>.015){
            vec3 radiance=min(texelFetch(image,neighbour,0).rgb,vec3(2.4));
            indirect+=solid*radiance;
          }
          horizon=max(horizon,elevation*falloff);
        }
        ray=mat2(.5,.866025,-.866025,.5)*ray;
      }
    }
    float shade=exp(-obscured*.255*(1.-smoothstep(27.,52.,-loc.z)));
    if(!ssao)shade=1.;
    // Short, thickness-limited contact rays recover thin details missed by
    // shadow-map bias. Terminate before discontinuities and screen edges.
    float sunCos=dot(n,sunDirection);
    if(ssao&&sunCos>.04&&-loc.z<23.){
      float blocker=0.;
      for(int i=0;i<6;i++){
        float f=(float(i)+.6+jitter)/6.6;
        vec3 probe=loc+sunDirection*(.24*f)+n*(.0075-.00047*loc.z);
        vec2 uv=.5-.5*projection*probe.xy/min(-.01,probe.z);
        if(any(greaterThan(abs(uv-.5),vec2(.496))))break;
        float dz=reconstruct(ivec2(uv/px)).z-probe.z;
        blocker=max(blocker,smoothstep(.006,.021,dz)*(1.-smoothstep(.056,.116,dz))*(1.-.6*f));
      }
      shade*=1.-blocker*.38*smoothstep(.02,.4,sunCos)*(1.-smoothstep(14.,23.,-loc.z));
    }
    vec3 albedo=texelFetch(image,cell,0).rgb;
    vec3 bounced=indirect*min(vec3(.76),.135+sqrt(max(vec3(.0),albedo)))*.082;
    bounced+=sheen(loc,n,jitter);
    // Keep AO in alpha. The two radiance terms are filtered together.
    if(!highlights){gl_FragColor=vec4(bounced,max(.28,shade));return;}
    vec3 glowSum=vec3(0.);
    for(int i=0;i<14;i++){
      ray=mat2(-.73737,.67549,-.67549,-.73737)*ray;
      float u=(float(i)+.5)/14.;
      vec2 uv=coord+ray*(1.2+u*u*27.)*px;
      glowSum+=glow(min(texture2D(image,uv).rgb,vec3(5.)))*(1.-u*.7);
    }
    vec2 delta=lightSource.xy-coord;
    float energy=lightSource.z*(1.-smoothstep(.06,.68,length(delta)));
    if(energy>.001){
      float visibility=0.;
      for(int i=0;i<12;i++){
        vec2 uv=coord+delta*((float(i)+jitter)*.049);
        visibility+=step(.99965,texture2D(depth,uv).r);
      }
      glowSum+=vec3(.54,.273,.129)*visibility*energy;
    }
    gl_FragColor=vec4(bounced+glowSum*.0145,max(.28,shade));
  }
`
const composite=`
  varying vec2 coord;
  uniform sampler2D image;
  uniform sampler2D depth;
  uniform sampler2D ao;
  uniform sampler2D shafts;
  uniform bool volumeOn;
  uniform vec2 projection;
  uniform vec2 span;
  uniform vec2 px;
  float zAt(ivec2 cell){
    return span.x*span.y/(span.y-texelFetch(depth,cell,0).r*(span.y-span.x));
  }
  void main(){
    // Bilateral reconstruction. A dark contact shadow behind a character
    // must not bleed onto a silhouette in front of it.
    ivec2 pixel=ivec2(gl_FragCoord.xy);
    float z=zAt(pixel);
    ivec2 root=pixel/2;
    vec3 light=vec3(0.);
    vec2 occ=vec2(.08,.08);
    float weight=0.;
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
      // Match the depth texel used in the half-resolution pass, including
      // the last unpaired row/column at odd fullscreen dimensions.
      ivec2 sampleCell=clamp(root+ivec2(x,y),ivec2(0),textureSize(ao,0)-1);
      vec4 l=texelFetch(ao,sampleCell,0);
      vec2 dist=vec2(sampleCell*2-pixel)*.5;
      float w=1./(1.+dot(dist,dist));
      float dz=(zAt(sampleCell*2)-z)/(.025+z*.008);
      float edge=w*(.18+.82/(1.+dz*dz));
      light+=edge*l.rgb;
      weight+=edge;
      occ+=w*vec2(l.a,1.)/(1.+dz*dz);
    }
    float rayDistance=min(1.,z*length(vec3((coord*2.-1.)/projection,-1.))/32.);
    vec3 fog=vec3(0.);
    float blend=0.;
    if(volumeOn)for(int j=0;j<5;j++){
      vec2 off=j==0?vec2(0.):vec2(j==1||j==4?1.:-1.,j>2?1.:-1.);
      vec4 f=texture2D(shafts,coord+off*px*3.1);
      float delta=f.a-rayDistance;
      float w=(j==0?2.:1.)/(1.+710.*delta*delta);
      fog+=f.rgb*w;
      blend+=w;
    }
    vec3 color=texture2D(image,coord).rgb*(occ.x/occ.y);
    color+=light/weight;
    if(volumeOn)color=color*(1.-rayDistance*.044)+fog/(blend+.05);
    gl_FragColor=vec4(color,1.);
  }
`
const finish=`
  ${film}
  varying vec2 coord;
  uniform sampler2D beauty;
  uniform sampler2D equipment;
  uniform vec2 lens;
  uniform vec2 limits;
  uniform vec2 px;
  uniform float flash;
  uniform sampler2D droplets;
  uniform float clarity;
  uniform bool ssao, fxaa;
  vec3 gearPoint(vec2 uv){
    float z=limits.x*limits.y/(limits.y-texture2D(equipment,uv).r*(limits.y-limits.x));
    return vec3((uv*2.-1.)*z/lens,-z);
  }
  float contact(){
    // The weapon uses another projection. Its own depth layer captures the
    // details between the rail, scope mounts, receiver and the gloved fingers.
    vec3 p=gearPoint(coord);
    if(-p.z>limits.y-.01)return 1.;
    vec3 u=gearPoint(coord+vec2(px.x,0.))-p;
    vec3 v=p-gearPoint(coord-vec2(px.x,0.));
    vec3 w=gearPoint(coord+vec2(0.,px.y))-p;
    vec3 z=p-gearPoint(coord-vec2(0.,px.y));
    vec3 n=normalize(cross(abs(u.z)<abs(v.z)?u:v,abs(w.z)<abs(z.z)?w:z)+vec3(0.,0.,1.e-10));
    vec2 dir=vec2(.81,.59);
    float k=0.;
    for(int i=0;i<12;i++){
      dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
      float h=(float(i)+1.)/12.;
      vec3 d=gearPoint(coord+dir*(h*h*lens*.018/max(.2,-p.z)+px*1.8))-p;
      float r=max(length(d),.0001);
      k+=max(0.,dot(n,d)/r-.073)*(1.-smoothstep(.006,.057,r));
    }
    return max(.49,exp(-.194*k));
  }
  vec3 readColor(vec2 at){return texture2D(beauty,at).rgb;}
  float intensity(vec3 col){return sqrt(max(0.,dot(col,vec3(.24,.68,.08))));}
  void main(){
    vec3 m=readColor(coord);
    vec3 nw=readColor(coord-px);
    vec3 ne=readColor(coord+vec2(px.x,-px.y));
    vec3 sw=readColor(coord+vec2(-px.x,px.y));
    vec3 se=readColor(coord+px);
    float a=intensity(nw),b=intensity(ne),c=intensity(sw),d=intensity(se);
    float lum=intensity(m);
    float low=min(lum,min(min(a,b),min(c,d))),high=max(lum,max(max(a,b),max(c,d)));
    vec3 col=m;
    if(fxaa&&high-low>max(.04,high*.135)){
      // Edge-aligned neighbourhood sampling for cables, sights and distant geometry.
      vec2 dir=vec2(-(a+b-c-d),a+c-b-d);
      dir*=1./(min(abs(dir.x),abs(dir.y))+max((a+b+c+d)*.033,.008));
      dir=clamp(dir,-5.,5.)*px;
      vec3 inner=(readColor(coord-dir*.16667)+readColor(coord+dir*.16667))*.5;
      vec3 outer=(readColor(coord-dir*.5)+readColor(coord+dir*.5))*.25+inner*.5;
      float test=intensity(outer);
      col=mix(m,(test<low||test>high)?inner:outer,.82);
    }else{
      // Restrained local contrast on plaster, cloth and blued steel.
      col+=clamp((m-.25*(nw+ne+sw+se))*.32,vec3(-.022),vec3(.022));
    }
    col=max(col*(ssao?contact():1.),vec3(.0));
    float v=dot(coord-.5,coord-.5);
    col=develop(col)*(1.025-.39*v);
    float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
    col+=.011*grain*sqrt(col);
    col+=flash*vec3(1.,.73,.46);
    if(clarity>0. && abs(coord.x-.5)>.113){
      vec2 st=coord+vec2(0.,.022*(1.-clarity));
      float wet=texture2D(droplets,st).a;
      if(wet>.035){
        vec2 offset=vec2(1./768.,1./432.);
        float glint=max(0.,wet-texture2D(droplets,st+offset).a);
        float rim=max(0.,wet-texture2D(droplets,st-offset).a);
        vec3 red=col*vec3(.41,.026,.008)+vec3(.034,.0007,.001);
        col=mix(col,red+vec3(.19,.132,.11)*glint-vec3(.046,.001,.001)*rim,wet*clarity*.81);
      }
    }
    gl_FragColor=vec4(max(col,vec3(.0)),1.);
    #include <colorspace_fragment>
  }
`
export class Grade{
  constructor(renderer){
    const hdr=!!renderer.getContext().getExtension('EXT_color_buffer_float')
    function target(depth=true){
      const texture=new T.WebGLRenderTarget(1,1,{depthBuffer:depth,type:hdr?T.HalfFloatType:T.UnsignedByteType})
      if(!hdr)texture.texture.colorSpace=T.SRGBColorSpace
      return texture
    }
    this.base=target()
    this.base.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType)
    this.lensView=target()
    this.scopeCamera=new T.PerspectiveCamera(15,1,.06,185)
    this.light=target(false)
    this.mist=target(false)
    this.combined=target()
    this.combined.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType)
    this.meters=[target(false),target(false)]
    this.visor=new Visor()
    this.uniforms={
      reflectionMode:{value:0},bounce:{value:true},sunDirection:{value:new T.Vector3()},
      lastMeter:{value:null},meterResult:{value:null},resetMeter:{value:true},
      seconds:{value:0},adapt:{value:true},
      shadowHue:{value:new T.Vector3()},sunHue:{value:new T.Vector3()},
      ssao:{value:true},highlights:{value:true},volumeOn:{value:true},fxaa:{value:true},
      droplets:{value:this.visor.texture},clarity:{value:0},
      lightSource:{value:new T.Vector3()},
      shafts:{value:this.mist.texture},sunDepth:{value:null},lantern:{value:null},
      solarMatrix:{value:new T.Matrix4()},cameraPose:{value:new T.Matrix4()},
      destination:{value:new T.Vector3()},budget:{value:1},
      equipment:{value:this.combined.depthTexture},
      lens:{value:new T.Vector2()},limits:{value:new T.Vector2()},
      px:{value:new T.Vector2()},projection:{value:new T.Vector2()},span:{value:new T.Vector2()},
      image:{value:this.base.texture},depth:{value:this.base.depthTexture},ao:{value:this.light.texture},
      beauty:{value:this.combined.texture},flash:{value:0}
    }
    this.camera=new T.OrthographicCamera(-1,1,1,-1,0,1)
    this.plane=new T.PlaneGeometry(2,2)
    const pass=fragmentShader=>{
      const mat=new T.ShaderMaterial({uniforms:this.uniforms,vertexShader:vertex,fragmentShader,depthTest:false,depthWrite:false})
      const scene=new T.Scene()
      scene.add(new T.Mesh(this.plane,mat))
      return scene
    }
    this.meter=pass(meter)
    this.volume=pass(mist)
    this.shadow=pass(lighting)
    this.blend=pass(composite)
    this.finish=pass(finish)
  }
  drops(g,dt){
    const u=this.uniforms
    u.clarity.value=this.visor.update(g,dt)
    u.seconds.value=Math.min(.12,dt)
    if(this.map!==g.map){
      this.map=g.map
      u.resetMeter.value=true
      const ocean=g.mode==='siege'&&g.variant===2
      const steel=g.map.reactor
      u.shadowHue.value.set(...(ocean?[.82,1.01,1.135]:steel?[.87,1.025,1.108]:[.915,.99,1.083]))
      u.sunHue.value.set(...(ocean?[1.06,1.014,.96]:steel?[1.048,1.012,.957]:[1.055,1.008,.936]))
    }
  }
  resize(w,h){
    this.base.setSize(w,h)
    const side=Math.min(1024,Math.max(256,Math.round(h*.866)))
    this.lensView.setSize(side,side)
    this.mist.setSize(Math.ceil(w/4),Math.ceil(h/4))
    this.light.setSize(Math.ceil(w/2),Math.ceil(h/2))
    this.combined.setSize(w,h)
    this.uniforms.px.value.set(1/w,1/h)
  }
  magnify(renderer,scene,camera,u,scale){
    if(!u?.magnified.value)return
    const zoom=u.power.value
    const tan=u.halfTangent||.662
    const level=tan*camera.projectionMatrix.elements[5]/zoom
    u.projection.value.set(level,level)
    u.picture.value=this.base.texture
    // Disable the second scene pass when dynamic resolution is already low.
    // The optical scale and the position of the etched marks are unchanged.
    const lens=this.options?.scope
    if(lens==='fast'||(lens!=='full'&&scale<.77)||u.aligned.value<.61||zoom<=1)return
    const c=this.scopeCamera
    // The island and the scope must clip at the same planes. The separate
    // square target changes only the angle of view, never the visible world.
    c.near=camera.near
    c.far=camera.far
    c.layers.mask=camera.layers.mask
    c.position.copy(camera.position)
    c.quaternion.copy(camera.quaternion)
    const size=.88
    c.fov=Math.atan(tan*size/zoom)*360/Math.PI
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
    u.projection.value.set(camera.aspect/size,1/size)
    const update=renderer.shadowMap.autoUpdate
    renderer.shadowMap.autoUpdate=false
    try{
      renderer.setRenderTarget(this.lensView)
      renderer.clear()
      renderer.render(scene,c)
    }finally{renderer.shadowMap.autoUpdate=update}
    u.picture.value=this.lensView.texture
  }
  render(renderer,scene,camera,actors,flash,port,scale){
    const u=this.uniforms
    u.projection.value.set(camera.projectionMatrix.elements[0],camera.projectionMatrix.elements[5])
    u.ssao.value=this.options?.ao!==false
    u.bounce.value=this.options?.bounce!==false&&scale>.71
    u.adapt.value=this.options?.exposure!==false
    u.reflectionMode.value=this.options?.floorReflections!==false&&scale>.78&&this.map?.panels?(this.map.variant===2?2:1):0
    u.highlights.value=this.options?.bloom!==false
    u.fxaa.value=this.options?.antialias!==false
    u.volumeOn.value=this.options?.volume!==false
    u.span.value.set(camera.near,camera.far)
    const wc=actors.weaponCamera
    u.lens.value.set(wc.projectionMatrix.elements[0],wc.projectionMatrix.elements[5])
    u.limits.value.set(wc.near,wc.far)
    const sun=u.lightSource.value
    sun.copy(camera.userData.sun).transformDirection(camera.matrixWorldInverse)
    u.sunDirection.value.copy(sun)
    const energy=T.MathUtils.smoothstep(-sun.z,.44,.95)
    sun.set(.5-.5*sun.x*u.projection.value.x/Math.min(-.01,sun.z),
      .5-.5*sun.y*u.projection.value.y/Math.min(-.01,sun.z),energy)
    u.flash.value=flash
    renderer.setRenderTarget(this.base)
    renderer.clear()
    renderer.render(scene,camera)
    if(u.adapt.value){
      const [old,next]=this.meters
      u.lastMeter.value=old.texture
      renderer.setRenderTarget(next)
      renderer.render(this.meter,this.camera)
      u.meterResult.value=next.texture
      u.resetMeter.value=false
      this.meters.reverse()
    }else u.resetMeter.value=true
    this.magnify(renderer,scene,camera,actors.lens,scale)
    const sunShadow=port.sun.shadow
    u.destination.value.copy(port.sun.position).normalize()
    u.solarMatrix.value.copy(sunShadow.matrix)
    u.sunDepth.value=sunShadow.map?.texture||null
    u.lantern.value=port.lamps
    u.cameraPose.value.copy(camera.matrixWorld)
    u.budget.value=scale
    if(u.volumeOn.value){
      renderer.setRenderTarget(this.mist)
      renderer.render(this.volume,this.camera)
    }
    renderer.setRenderTarget(this.light)
    renderer.render(this.shadow,this.camera)
    renderer.setRenderTarget(this.combined)
    renderer.clear()
    renderer.render(this.blend,this.camera)
    lightEquipment(camera,port,actors,true)
    renderer.render(actors.weaponScene,actors.weaponCamera)
    renderer.setRenderTarget(null)
    renderer.render(this.finish,this.camera)
  }
  dispose(){
    for(const t of [this.base,this.light,this.combined,this.mist,this.lensView,...this.meters])t.dispose()
    for(const p of [this.shadow,this.blend,this.finish,this.volume,this.meter])p.children[0].material.dispose()
    this.plane.dispose();this.visor.texture.dispose()
  }
}

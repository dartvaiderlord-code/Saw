// The falling streak, its two bouncing fragments and the wavefront on the
// pavement share the same world-space cell ID, impact position and clock.
import * as T from './lib/three.module.min.js';

export const rainGrid=`
  uniform float stormTime;
  uniform sampler2D rooftops;
  const vec2 drift=vec2(.177,-.081);

  vec3 showerHash(vec3 v){
    vec3 q=fract(v*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yxz+33.33);
    return fract((q.xxy+q.yxx)*q.zyx);
  }
  float strikeTime(vec2 cell){
    vec3 random=showerHash(vec3(cell,31.72));
    return stormTime*(.891+.316*random.y)+random.x;
  }
  vec3 strike(vec2 cell,float cycle){
    vec3 seed=showerHash(vec3(cell,cycle));
    return vec3((cell+.5+(seed.xy-.5)*.381)*.5,seed.z);
  }
  float roofHeight(vec2 p){
    return textureLod(rooftops,p/96.+.5,.0).r*16.;
  }
  float shelter(vec2 xz){
    // Both direct overhead cover and the slope of a wind-blown drop.
    return max(roofHeight(xz),max(roofHeight(xz-drift*2.7)-2.57,
                                 roofHeight(xz-drift*5.25)-5.13));
  }`;

export const ripples=`
  vec3 wavefront(vec2 p,float distanceToEye){
    vec2 cell=floor(p*2.);
    float t=strikeTime(cell),age=fract(t);
    vec3 impact=strike(cell,floor(t));
    vec2 d=p-impact.xy;
    float l=length(d);
    float radius=.136*(1.-(1.-age)*(1.-age));
    float wavelength=clamp(.015+distanceToEye*.0014,.015,.039);
    float x=(l-radius)/wavelength;
    float crest=max(0.,1.-abs(x-.18));
    float trough=max(0.,1.-abs(x+1.));
    float second=max(0.,1.-abs(x+1.98));
    float strength=(1.-age)*(.66+impact.z*.69);
    float tilt=(crest-.71*trough+.37*second)*strength;
    return vec3(d*tilt/max(.002,l),(crest+.37*second)*strength);
  }`;

// Red encodes height and GBA store facade colour. The same compact map is
// sampled by rain, puddles and the wet plaster's rough reflection probe.
export function roofMap(map,awnings){
  const n=512, pixels=new Uint8Array(4*n*n);
  for(const block of [...map.blocks,...map.archways,...awnings]){
    const {x,z,w,d,h,color=0xc3ac8f}=block;
    const edge=(x)=>Math.max(0,Math.min(n,Math.round((x+48)*(n/96))));
    const lo=edge(x-w*.5-.064),hi=edge(x+w*.5+.064);
    const depth=edge(z+d*.5+.064),code=Math.round(h*255/16);
    for(let k=edge(z-d*.5-.064);k<depth;k++){
      for(let j=lo;j<hi;j++){
        const i=(k*n+j)*4;
        if(pixels[i]>code)continue;
        pixels[i]=code;
        pixels[i+1]=(color>>16)&255;
        pixels[i+2]=(color>>8)&255;
        pixels[i+3]=color&255;
      }
    }
  }
  const texture=new T.DataTexture(pixels,n,n);
  texture.minFilter=texture.magFilter=T.LinearFilter;
  texture.needsUpdate=true;
  texture.userData.extent=new T.Vector2(map.width*.5,map.depth*.5);
  return texture;
}

function quads(count,pieces=1){
  const g=new T.InstancedBufferGeometry(),pos=[],indices=[];
  for(let i=0;i<pieces;i++){
    const n=i*4;
    pos.push(-1,-1,i, 1,-1,i, 1,1,i, -1,1,i);
    indices.push(n,n+1,n+2,n,n+2,n+3);
  }
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setIndex(indices);g.instanceCount=count;
  return g;
}

function weatherMesh(group,geometry,config,order){
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,...config
  });
  material.forceSinglePass=true;
  const mesh=new T.Mesh(geometry,material);
  mesh.name='weather';mesh.frustumCulled=false;mesh.renderOrder=order;
  mesh.userData.ignoreHits=true;
  group.add(mesh);
  return mesh;
}

function precipitation(group,baked){
  return weatherMesh(group,quads(64*64,3),{
    uniforms:{
      stormTime:baked.clock,rooftops:{value:baked.roofs},pavement:{value:baked.roofs.userData.extent},
      lanternVolume:{value:baked.lamps},projected:{value:baked.shade}
    },
    vertexShader:`
      ${rainGrid}
      uniform highp sampler3D lanternVolume;
      uniform sampler2D projected;
      uniform vec2 pavement;
      varying vec4 tint;
      varying vec2 span;
      void main(){
        gl_Position=vec4(0.,0.,2.,1.);
        tint=vec4(0.);
        span=position.xy;
        vec2 cell=vec2(gl_InstanceID%64,gl_InstanceID/64)-32.+floor(cameraPosition.xz*2.);
        float t=strikeTime(cell),age=fract(t);
        bool splash=position.z>.5;
        if(splash&&(age>.217||length(cell*.5-cameraPosition.xz)>9.))return;
        vec3 hit=strike(cell,floor(t)+(splash?0.:1.));
        float alt=(1.-age)*9.63;
        vec2 offset=hit.xy-drift*alt;
        vec3 p=vec3(offset.x,alt,offset.y);
        float strength=1.;
        float z;
        vec4 mv;
        if(splash){
          if(any(greaterThan(abs(hit.xy),pavement))||shelter(hit.xy)>.04)return;
          float flight=.17+hit.z*.042-(position.z-1.)*.039;
          if(age>flight)return;
          float angle=hit.z*6.28+position.z*2.85;
          p.xz=hit.xy+vec2(cos(angle),sin(angle))*(.28+hit.z*.161)*age;
          p.y=age*(flight-age)*4.91+.004;
          mv=viewMatrix*vec4(p,1.);
          z=-mv.z;
          mv.xy+=position.xy*vec2(.005,.0078)*(.62+hit.z*.71);
          strength=.76*(1.-smoothstep(.07,.22,age));
        }else{
          if(alt<roofHeight(offset)+.02||alt<shelter(hit.xy))return;
          mv=viewMatrix*vec4(p,1.);
          z=-mv.z;
          vec3 dir=mat3(viewMatrix)*vec3(-drift.x,1.,-drift.y);
          vec2 orth=normalize(vec2(dir.y,-dir.x)+vec2(.0001));
          mv.xyz+=dir*min(alt,.063+.072*hit.z)*position.y;
          mv.xy+=orth*position.x*max(.0031,.00156*z);
          strength=.126+.143*hit.z;
        }
        if(z<.37||z>15.8)return;
        gl_Position=projectionMatrix*mv;
        vec2 aim=gl_Position.xy/gl_Position.w;
        float fade=smoothstep(.38,1.58,z)*(1.-smoothstep(4.,15.4,z))
                  *(.25+.75*smoothstep(.018,.19,length(aim)));
        float lamp=texture(lanternVolume,p*vec3(1./96.,1./8.,1./96.)+vec3(.5,.0,.5)).r;
        float sun=textureLod(projected,p.xz/96.+.5,1.).r;
        vec3 color=mix(vec3(.457,.566,.695),vec3(1.11,.797,.52),sun*.73);
        color+=lamp*lamp*vec3(2.4,.983,.307);
        tint=vec4(color,strength*fade);
      }`,
    fragmentShader:`
      varying vec4 tint;
      varying vec2 span;
      void main(){
        float profile=max(0.,1.-span.x*span.x)*(1.-span.y*span.y);
        gl_FragColor=vec4(tint.rgb,tint.a*profile*profile);
        #include <colorspace_fragment>
      }`
  },10);
}

function steam(group,baked,maps,vents){
  if(!vents.length)return;
  const geometry=quads(vents.length*11),origins=[];
  for(const v of vents)for(let i=0;i<11;i++)origins.push(...v);
  geometry.setAttribute('vent',new T.InstancedBufferAttribute(new Float32Array(origins),4));
  return weatherMesh(group,geometry,{
    uniforms:{stormTime:baked.clock,clouds:{value:maps.grime}},
    vertexShader:`
      uniform float stormTime;
      attribute vec4 vent;
      varying vec2 span,flow;
      varying vec4 tint;
      void main(){
        float seed=float(gl_InstanceID)*4.291;
        float age=fract(float(gl_InstanceID%11)/11.+stormTime*.278);
        float strength=vent.w;
        vec3 p=vent.xyz;
        p.y+=strength*(1.9*age+.37*sqrt(age));
        p.xz+=strength*age*(vec2(2.85,-1.48)*age+vec2(.42,.27)*sin(seed+stormTime*1.72));
        vec4 mv=viewMatrix*vec4(p,1.);
        float size=(.167+1.19*age)*strength*(.94+.23*cos(seed));
        mv.xy+=position.xy*size;
        gl_Position=projectionMatrix*mv;
        float a=seed+age*.72;
        span=position.xy;
        flow=mat2(cos(a),-sin(a),sin(a),cos(a))*span*.291+seed+age*.126;
        float fade=smoothstep(.07,.24,age)*(1.-smoothstep(.21,1.,age));
        float distanceFade=smoothstep(.31,1.91,-mv.z)*(1.-smoothstep(25.,57.,-mv.z));
        tint=vec4(mix(vec3(.35,.394,.43),vec3(.68,.548,.423),step(.99,strength)),
                  .128*fade*distanceFade);
      }`,
    fragmentShader:`
      uniform sampler2D clouds;
      varying vec2 span,flow;
      varying vec4 tint;
      void main(){
        float r=max(0.,1.-dot(span,span));
        float noise=texture2D(clouds,flow).g;
        gl_FragColor=vec4(tint.rgb,tint.a*r*r*smoothstep(.286,.584,noise));
        #include <colorspace_fragment>
      }`
  },8);
}

export function weather(group,baked,maps,vents){
  const meshes=[precipitation(group,baked),steam(group,baked,maps,vents)].filter(Boolean);
  if(group.userData.water)meshes.push(gulls(group,baked.clock));
  return {
    setQuality(high){for(const m of meshes)m.visible=high},
    update(dt){baked.clock.value+=dt}
  };
}

// Procedural motion at world scale. The phase travels downwind across an
// entire street, with extra, faster movement at free edges and leaf tips.
const motion={
  fabric:`
    float freeEdge=flex.x;
    float fold=flex.y*17.73+position.y*1.14;
    float flap=sin(fold+time*3.1)+.52*sin(fold*1.73-time*5.82);
    float billow=.071+.045*gust+.034*flap;
    float pull=(.022+.018*gust)*freeEdge;
    transformed+=normal*(.012+(.031+flap*.016)*freeEdge+billow*freeEdge*freeEdge);
    transformed+=vec3(pull,freeEdge*(.014+billow*.095+.012*flap),-.46*pull);
  `,
  leaves:`
    float drift=.022*gust;
    if(position.y>.24){
      float flutter=sin(dot(position,vec3(11.9,10.1,14.4))+time*6.13);
      transformed+=vec3(drift+.009*flutter,.008*flutter,-drift*.51);
    }else{
      float tug=smoothstep(.64,1.31,gust)*max(0.,sin(position.x*1.28+position.z*1.52));
      transformed+=vec3(.041,.009,-.018)*tug;
    }
  `,
  palms:`
    float t=flex.x;
    float flutter=sin(position.y*3.44+position.x*2.35+position.z*3.1-time*4.44);
    float wind=gust*.24+flutter*.051;
    transformed+=vec3(wind,.111*flutter+.132*gust,-wind*.46)*t;
  `,
  wire:`
    float drift=sin(2.23*time+flex.y)*.055+gust*.046;
    transformed+=vec3(drift,.017*gust,-drift*.612)*flex.x;
  `,
  boat:`
    float phase=1.74*time+flex.x*.86+flex.y*.39;
    vec2 d=position.xz-flex;
    vec2 tilt=vec2(.017*sin(phase),.027*cos(phase*1.68));
    transformed.xz-=tilt*(position.y+1.7);
    transformed.y+=dot(tilt,d)+.083*sin(phase)+.032*sin(.61*time+flex.y);
  `
};

export function animate(mesh,kind,clock,detail,weights){
  if(!mesh)return;
  if(weights)mesh.geometry.setAttribute('flex',new T.Float32BufferAttribute(weights,2));
  function inject(material){
    const original=material.onBeforeCompile;
    material.onBeforeCompile=(shader,renderer)=>{
      original.call(material,shader,renderer);
      shader.uniforms.windTime=clock;
      shader.uniforms.gusts=detail;
      shader.vertexShader=`
        uniform float windTime,gusts;
        ${weights?'attribute vec2 flex;':''}
      `+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        if(gusts>.5){
          float time=windTime;
          float phaseWind=dot(position.xz,vec2(.411,-.188));
          float gust=sin(2.11*time-phaseWind)+.41*sin(.831*time-phaseWind*1.6);
          ${motion[kind]}
        }
      `);
    };
    material.customProgramCacheKey=()=>'port-motion-'+kind;
  }
  inject(mesh.material);
  // Depth and colour must see the same silhouette on a moving awning.
  if(mesh.castShadow){
    const {map,alphaTest,side}=mesh.material;
    mesh.customDepthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,map,alphaTest,side});
    inject(mesh.customDepthMaterial);
  }
  mesh.userData.ignoreHits=true;
}

export function fabricMaterial(baked,atlas,maps){
  const m=new T.MeshLambertMaterial({map:atlas.texture,vertexColors:true,side:T.DoubleSide});
  m.onBeforeCompile=shader=>{
    shader.uniforms.lanternVolume={value:baked.lamps};
    shader.uniforms.hemp={value:maps.grime};
    shader.vertexShader='varying vec3 textile;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\ntextile=position;');
    shader.fragmentShader='varying vec3 textile;uniform sampler2D hemp;uniform highp sampler3D lanternVolume;\n'+shader.fragmentShader
      .replace('#include <normal_fragment_maps>',`
        normal=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
      `)
      .replace('#include <opaque_fragment>',`
        vec2 st=vec2(textile.x+textile.z,textile.y);
        float thread=texture2D(hemp,st*4.78).g;
        float wear=texture2D(hemp,st*.83).g;
        float warm=texture(lanternVolume,textile*vec3(1./96.,1./8.,1./96.)+vec3(.5,.0,.5)).r;
        vec3 amber=vec3(2.51,.934,.313);
        outgoingLight+=diffuseColor.rgb*warm*warm*amber;
        outgoingLight*=.45+(.54*thread+.42*wear);
        outgoingLight=mix(vec3(dot(outgoingLight,vec3(.24,.67,.09))),outgoingLight,.82);
        #include <opaque_fragment>
      `);
  };
  return m;
}

// A small flock over the offshore fishing boats. The outer wing trails the
// inner wing on the downstroke and the birds glide between short flurries.
function gulls(group,clock){
  const g=new T.InstancedBufferGeometry();
  const vertices=[],indices=[];
  const face=(a,b,c)=>{
    const i=vertices.length/3;
    vertices.push(...a,...b,...c);indices.push(i,i+1,i+2);
  };
  for(const s of [-1,1]){
    const shoulder=[s*.04,0.,.11],tail=[s*.041,-.027,-.139];
    const wrist=[s*.31,.079,.126],elbow=[s*.334,.059,-.082];
    const tip=[s*.724,-.046,-.139],feather=[s*.514,.016,-.122];
    face(shoulder,wrist,tail);face(wrist,elbow,tail);face(wrist,elbow,feather);
    face(wrist,tip,feather);face([0,.021,.112],shoulder,[0,.034,.254]);
    face([0,.023,.228],shoulder,tail);face([0,.023,.228],[0,-.045,-.126],tail);
    face([0,-.045,-.126],tail,[s*.113,.03,-.324]);
    face([0,-.045,-.126],[s*.113,.03,-.324],[0,.03,-.312]);
  }
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setIndex(indices);g.instanceCount=7;
  const mat=new T.ShaderMaterial({
    uniforms:{stormTime:clock},side:T.DoubleSide,
    vertexShader:`
      uniform float stormTime;
      varying vec3 hue;
      void main(){
        float n=float(gl_InstanceID);
        float t=stormTime;
        float heading=t*(.203+.004*n)+n*.264-.92;
        float osc=n*4.32+t*1.14;
        vec3 p=position;
        float wing=abs(position.x);
        float cycle=t*(16.41+.21*n)+n*7.2;
        float effort=smoothstep(.04,.82,sin(1.34*osc));
        float bend=.136+.73*effort*sin(cycle-wing*1.34);
        p.y+=wing*sin(bend);
        p.x*=cos(bend);
        p.y+=.21*p.x*cos(heading);
        p.xz=mat2(cos(heading),sin(heading),-sin(heading),cos(heading))*p.xz;
        float radius=19.+.51*n;
        p+=vec3(60.+radius*cos(heading),11.42+1.43*sin(osc*.47)+.53*n,radius*sin(heading));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        hue=mix(vec3(.062,.066,.073),vec3(.298,.267,.23),
                smoothstep(13.,83.,distance(p,cameraPosition)));
      }`,
    fragmentShader:`
      varying vec3 hue;
      void main(){
        gl_FragColor=vec4(hue,1.);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(g,mat);
  mesh.frustumCulled=false;mesh.userData.ignoreHits=true;group.add(mesh);
  return mesh;
}

import * as T from './lib/three.module.min.js'
import {footprint,oceanSky} from './lighthouse-shader.js'
const {cos,sin,PI}=Math,TAU=PI*2,sides=[-1,1]
const iron=0x323d40,ivory=0xece3d3,vermilion=0xa63826,amber=0xffb257

// Capped, tapered, circular sections. Concentric segments leave a genuinely
// open gallery silhouette against the sky, including at the short draw range.
export function drum(t,x,y,z,r,h,c,k=3,r2=r,n=24){
  const at=(i,v,R)=>[x+R*cos(i*TAU/n),y+v,z+R*sin(i*TAU/n)]
  for(let i=0;i<n;i++){
    const a=at(i,0,r),b=at(i+1,0,r),d=at(i,h,r2),e=at(i+1,h,r2)
    t.quad(a,d,e,b,c,k)
    t.quad([x,y+h,z],e,d,d,c,k)
    t.quad([x,y,z],a,b,b,c,k)
  }
}

export function tower(t,lit,labels,{x,z,w,d,low,h}){
  t.box(x,(low+h)/2,z,w,h-low,d,ivory,10)
  t.box(x,h-.16,z,w+.32,.37,d+.32,iron,3)
  t.box(x,low+.24,z,w+.18,.48,d+.18,iron,3)
  for(const s of [-1,1]){
    t.box(x,h-1.62,z+s*(d/2+.033),1.48,2.63,.092,iron,3)
    t.box(x,h-1.62,z+s*(d/2+.094),1.32,2.53,.036,0x35636c,3)
    t.box(x+s*.421,h-1.82,z+s*(d/2+.161),.22,.051,.094,amber,3)
    labels.label('ОПТИКА   /   04',x,h-.841,z+s*(d/2+.129),0,s,1.023)
    labels.label('МАЯК   ·   МС 17',x+s*(w/2+.008),h-1.67,z,s,0,3.54,'#8e3020')
  }
  const R=v=>2.79-v*.067
  for(let j=0;j<4;j++){
    const v=j*2.99
    drum(t,x,h+v,z,R(v),2.99,j%2?vermilion:ivory,10,R(v+2.99),36)
    drum(t,x,h+v,z,R(v)+.028,.116,0x889296,3,R(v)+.028,36)
    for(const s of [-1,1]){
      const r=R(v+1.49)
      t.box(x,h+v+1.47,z+s*r,.61,1.24,.22,iron,3)
      t.box(x,h+v+1.47,z+s*(r+.117),.414,1.06,.062,0x254556,3)
      for(let i=0;i<3;i++)t.box(x,h+v+1.14+.32*i,z+s*(r+.166),.49,.05,.067,iron,3)
      if(j%2)lit.box(x,h+v+1.3,z+s*(r+.155),.37,.223,.03,amber)
    }
  }
  drum(t,x,h+11.942,z,2.026,.93,ivory,10,3.04,36)
  drum(t,x,h+12.84,z,3.24,.322,iron,3,3.22,36)
  drum(t,x,h+13.14,z,1.72,.69,vermilion,3,1.72,24)
  drum(t,x,h+13.817,z,1.742,.158,iron,3)
  const pt=(i,r,v,n=24)=>[x+r*cos(i*TAU/n),h+v,z+r*sin(i*TAU/n)]
  for(let i=0;i<24;i++){
    t.pole(pt(i,3.016,13.12),pt(i,3.016,14.31),.043,iron)
    for(const v of [13.71,14.31])t.pole(pt(i,3.016,v),pt(i+1,3.016,v),.036,iron)
    if(i%2===0)t.pole(pt(i,1.631,13.89),pt(i,1.631,16.5),.067,iron)
    if(i%3===0)t.pole(pt(i,2.08,11.45),pt(i,3.107,12.917),.099,iron)
  }
  // Faceted Fresnel drum, a coloured glass surround and the domed roof.
  drum(t,x,h+13.961,z,.87,.39,iron,3)
  for(let i=0;i<11;i++)drum(lit,x,h+14.34+.141*i,z,.779,.126,i%2?0xffd376:0xfff5c2,0,.833,18)
  drum(t,x,h+16.121,z,1.936,.18,iron,3)
  for(let i=0;i<6;i++)drum(t,x,h+16.301+i*.243,z,1.94*cos(i*PI/12),.244,
    vermilion,3,Math.max(.06,1.94*cos((i+1)*PI/12)),32)
  drum(t,x,h+17.747,z,.103,1.29,iron,3,.046,12)
  drum(lit,x,h+19,z,.099,.156,0xff461c,0)
}

function shoals(t,lit,rand){
  // Dark outcrops at different depths break up the reflection line. Nothing
  // extends into the playable jetty, even at the edge facing the ferry.
  for(let n=0;n<22;n++){
    const a=TAU*(n+rand()*.41)/22,r=71+rand()*39,x=cos(a)*r,z=sin(a)*r
    if(z>48&&x<26&&x> -36)continue
    for(let j=0;j<4;j++){
      const X=x+(rand()-.5)*24,Z=z+(rand()-.5)*21,H=(.142+rand())*(r-56)*.289
      const N=17,rx=4+rand()*11,rz=5+rand()*8
      const ridge=Array.from({length:N},(_,i)=>[cos(TAU*i/N)*(.58+rand()*.47),
        sin(TAU*i/N)*(.48+rand()*.61),rand()])
      let prior
      for(let k=0;k<6;k++){
        const f=[1.43,1.08,.912,.734,.639,.018][k],v=[-3.78,-1.92,-.97,.31*H,.75*H,H][k]
        const belt=ridge.map(([dx,dz,b])=>[X+rx*f*dx+rand()*.76-.44*k,
          v+(b-.5)*.24*H+rand()*.79,Z+rz*f*dz+rand()*.75-.54*k])
        if(prior)for(let i=0;i<N;i++){
          const l=(i+1)%N
          const c=k<3?0x4c5452:(k===5&&rand()<.52?0x666858:0x696964)
          t.quad(prior[i],belt[i],belt[l],belt[l],c,7)
          t.quad(prior[i],belt[l],prior[l],prior[l],c,7)
        }
        prior=belt
      }
    }
  }
  // Slewing harbour cranes stay beyond the rail so the movement envelope
  // and the ballistic model remain identical to the layout.
  for(const [x,z,s] of [[-47,5,1],[47,-21,-1],[-29,-42,1]]){
    const P=(u,y,v)=>[x+u*s,y,z+v]
    const box=(u,y,v,w,h,d,c)=>t.box(...P(u,y,v),w,h,d,c,3)
    const bar=(a,b,r,c)=>t.pole(P(...a),P(...b),r,c,3,7)
    box(0,-1.417,0,6.39,3.54,6.27,0x59636a)
    drum(t,x,.239,z,2.095,6.157,iron,3,1.057,18)
    drum(t,x,6.372,z,1.81,.439,vermilion,3,1.81,18)
    box(0,7.691,0,3.047,2.061,4.876,0x9d5423)
    for(const q of sides){
      box(q*1.531,7.721,.751,.105,1.26,2.167,0x29414b)
      box(q*1.521,7.082,.783,.164,.073,2.739,0xd78f32)
      bar([q*1.21,8.52,-1.98],[q*.49,13.241,-1.13],.125,iron)
      bar([q*1.21,8.52,.23],[q*.49,13.241,-1.13],.125,iron)
      const arm=(i,f)=>[q*(.983-i*.061),8.446+i*.679+f*(1.747-i*.148),1.534+i*1.73]
      for(let i=0;i<9;i++){
        for(const f of [0,1])bar(arm(i,f),arm(i+1,f),.089,0xdd8c36)
        bar(arm(i,i%2),arm(i+1,1-i%2),.068,0xbd6e2d)
      }
      bar([q*.49,13.241,-1.13],arm(7,1),.027,iron)
      bar(arm(9,0),[q*.21,4.78,17.1],.031,iron)
    }
    box(0,4.652,17.1,.628,.551,.52,vermilion)
    box(0,14.835,17.103,1.124,.782,.825,0xe39c4d)
    lit.box(...P(0,15.389,17.103),.31,.261,.29,0xff3d26)
  }
  // A pilot boat passes the red buoy beyond the breakwater.
  const X=-9,Z=67
  const B=(x,y,z,w,h,d,c)=>t.box(X+x,y,Z+z,w,h,d,c,3)
  for(let i=0;i<12;i++){
    const z=(i+.5)*.51-3.06,k=Math.abs(z)/3.06
    B(-k,-1.546,z,19-4.94*k*k,2.69,.526,iron)
    B(-k,-.23,z,19.09-4.94*k*k,.37,.548,vermilion)
  }
  B(-2,.918,0,9.33,1.89,4.817,ivory)
  B(-3,2.56,0,6.826,1.56,4.201,ivory)
  B(-3,3.461,0,7.37,.21,4.918,vermilion)
  for(let i=0;i<8;i++){
    B(-5.84+i*.8,2.665,-2.116,.712,.914,.085,0x253d43)
    if(i%3===1)lit.box(X-5.84+i*.8,2.656,Z-2.179,.6,.74,.071,amber)
    B(-6.02+i*1.126,1.154,-2.421,.513,.539,.128,iron)
  }
  B(-6.825,2.33,0,1.119,5.02,1.48,iron)
  B(-6.825,4.534,0,1.165,.441,1.583,vermilion)
  B(-1,5.52,0,.141,4.573,.172,iron)
  B(-1,6.068,0,2.015,.113,.132,iron)
  lit.box(X-1,7.91,Z,.198,.205,.211,0xff442a)
  for(const [x,z] of [[-25,48],[17,52],[53,-28],[-51,-9]]){
    drum(t,x,-2.61,z,1.271,1.16,vermilion,3,.913,12)
    drum(t,x,-1.45,z,.29,2.08,ivory,3,.14,10)
    drum(lit,x,.61,z,.197,.311,x<0?0xff4326:0x42ffbd,0,.173,10)
  }
}

export function coast(group,t,lit,atlas,seconds,quality,rand){
  shoals(t,lit,rand)
  const add=(g,m)=>{
    const mesh=new T.Mesh(g,new T.ShaderMaterial(m))
    mesh.userData.ignoreHits=true;mesh.frustumCulled=false;group.add(mesh)
    return mesh
  }
  const {overcast,salt}=atlas
  // Sample the sea analytically below the horizon. The distant surface remains
  // continuous when the player lowers draw distance or switches drone cameras.
  const dome=add(new T.SphereGeometry(1,32,20),{
    depthWrite:false,side:T.BackSide,uniforms:{seconds,quality,overcast,salt},
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*ray,1.)).xyww;
      }`,
    fragmentShader:`
      varying vec3 ray;uniform sampler2D overcast,salt;uniform float seconds,quality;
      ${oceanSky}
      void main(){
        vec3 v=normalize(ray);
        vec3 sky=skyColour(v,seconds,.15);
        if(v.y<-.001){
          float t=(-2.32-cameraPosition.y)/v.y;
          vec2 pos=cameraPosition.xz+v.xz*t;
          float phase=dot(pos,vec2(.55,1.7))+seconds*1.87;
          float lod=clamp(log2(t*.042),0.,7.);
          vec2 ripple=textureLod(salt,pos*vec2(.051,.216)+seconds*vec2(.026,.073),lod).rg-.5;
          ripple+=textureLod(salt,pos.yx*vec2(.09,.037)-seconds*.067,lod).rg-.5;
          vec3 n=normalize(vec3(.39*ripple.x,1.,.51*ripple.y+.071*sin(phase)));
          vec3 r=reflect(v,n);
          vec3 water=mix(vec3(.014,.081,.099),skyColour(r,seconds,2.48),
            .069+.57*pow(clamp(1.+dot(n,v),.0,1.),3.));
          float edge=max(abs(pos.x)-43.,abs(pos.y)-38.);
          float foam=1.-smoothstep(.0,2.78,abs(edge+.63*sin(phase*.734)));
          water+=vec3(.373,.481,.466)*(foam+smoothstep(.212,.33,ripple.y+.073*cos(phase)))*(.61+ripple.x);
          sky=mix(water,sky,smoothstep(36.,194.,t));
        }
        gl_FragColor=vec4(sky,1.);
        #include <colorspace_fragment>
      }`
  })
  dome.renderOrder=422
  const beam=add(new T.CylinderGeometry(.31,4.09,67,20,1,true).rotateZ(Math.PI/2).translate(33.5,0,0),{
    depthWrite:false,side:T.DoubleSide,transparent:true,blending:T.AdditiveBlending,uniforms:{quality},
    vertexShader:`varying vec3 n,eye;varying float axial;
    void main(){
      vec4 view=modelViewMatrix*vec4(position,1.);
      n=normalMatrix*normal;eye=-view.xyz;axial=uv.y;
      gl_Position=projectionMatrix*view;
    }`,
    fragmentShader:`varying vec3 n,eye;varying float axial;uniform float quality;void main(){
      float chord=abs(dot(normalize(n),normalize(eye)));
      float mist=chord*chord*(.89+.11*chord);
      gl_FragColor=vec4(1.,.86,.61,(.039+.041*quality)*axial*axial*mist);
      #include <colorspace_fragment>
    }`
  })
  beam.position.set(-16,29.075,0)
  const stream=new T.BufferGeometry(),pts=[],end=[]
  for(let i=0;i<1850;i++){
    const a=[rand(),rand(),rand()]
    pts.push(...a,...a);end.push(0,1)
  }
  stream.setAttribute('position',new T.Float32BufferAttribute(pts,3))
  stream.setAttribute('tail',new T.Float32BufferAttribute(end,1))
  const rain=new T.LineSegments(stream,new T.ShaderMaterial({
    depthWrite:false,transparent:true,uniforms:{seconds},
    vertexShader:`
      ${footprint}
      uniform float seconds; attribute float tail; varying float intensity;
      void main(){
        vec3 size=vec3(19.,16.,19.);
        vec3 origin=cameraPosition-.5*size;
        vec3 velocity=vec3(3.82,-14.-position.z*3.,1.43);
        vec3 p=origin+mod(position*size+seconds*velocity-origin,size);
        intensity=(.096+.169*position.x)*(1.-tail*.91)*smoothstep(.59,2.18,length(p-cameraPosition))*
          (1.-smoothstep(6.,9.2,length(p-cameraPosition)));
        bool shelter=p.y<4.4&&(all(lessThan(abs(p.xz-vec2(-15.,32.75)),vec2(6.5,3.)))||
          all(lessThan(abs(p.xz-vec2(3.,-33.5)),vec2(6.5,3.)))||
          all(lessThan(abs(p.xz-vec2(37.5,1.)),vec2(3.,6.5))));
        if(p.y<.19||shelter||(p.y<10.98&&enclosed(p.xz)))intensity=0.;
        gl_Position=projectionMatrix*viewMatrix*vec4(p-velocity*tail*.011,1.);
      }`,
    fragmentShader:`varying float intensity;void main(){
      gl_FragColor=vec4(.71,.804,.861,intensity);
      #include <colorspace_fragment>
    }`
  }))
  rain.frustumCulled=false;rain.userData.ignoreHits=true;group.add(rain)
  return g=>{
    beam.rotation.y=-.12+.416*seconds.value
    rain.visible=quality.value>.5&&g.graphics?.density!==0
  }
}

import * as T from './lib/three.module.min.js'

// Instanced ribbons for the first 200 ms of a hit. Stretch the leading
// edge, then perforate the sheet as the liquid breaks up into droplets.
const rand=Math.random,tau=Math.PI*2
const max=192
const side=new T.Vector3(),out=new T.Vector3(),along=new T.Vector3(),up=new T.Vector3(0,1,0)
const vertex=`
  attribute vec4 origin,impulse,facing,params;
  uniform float seconds;
  varying vec2 uv0;
  varying vec4 style;
  varying vec3 worldPos;
  void main(){
    float t=seconds-origin.w;
    float age=clamp(t/impulse.w,0.,1.);
    float x=uv.x;
    float v=uv.y*2.-1.;
    float k=params.z;
    float spin=params.y;
    bool metal=k>2.5;
    float u=metal?mix(.67,1.,x):mix(.05+age*.64,1.,x);
    float time=t*u;
    vec3 speed=impulse.xyz;
    vec3 hinge=normalize(cross(facing.xyz,speed));
    vec3 p=origin.xyz+time*speed;
    p.y-=4.905*time*time;
    float w=(.14+.93*sin(x*2.7))*(1.-age*.37)*params.x;
    float scale=metal?1.:min(1.,t*23.);
    float shear=sin(5.*x+spin+v*1.6);
    p+=facing.xyz*scale*w*(v+shear*.24);
    p+=hinge*scale*w*(.42*sin(x*4.+spin)+v*v*.32);
    worldPos=p;
    uv0=vec2(x,v);
    style=vec4(age,spin,k,params.w);
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`
const fragment=`
  varying vec2 uv0;
  varying vec4 style;
  varying vec3 worldPos;
  float hash(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
  float noise(vec2 p){
    vec2 l=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hash(l),hash(l+vec2(1,0)),f.x),mix(hash(l+vec2(0,1)),hash(l+1.),f.x),f.y);
  }
  void main(){
    float t=style.x,kind=style.z,x=uv0.x,y=uv0.y;
    // World Y is negative in the basement. Depth testing against the
    // actual level geometry clips droplets, including near open hatches.
    vec2 p=uv0*vec2(9.,3.)+style.yy;
    float grain=noise(p)*.59+noise(p*2.14)*.29+noise(p*5.13)*.12;
    float alpha=(1.-smoothstep(.41,1.,t))*smoothstep(.12,.48,distance(cameraPosition,worldPos));
    vec3 tint;
    if(kind<.5){
      float shell=grain-abs(y)*.31-.23*pow(abs(x-.48)*1.8,4.);
      float edge=.095+.48*t+.16*sin(style.y+3.*x)*sin(2.6*y);
      if(shell<edge)discard;
      vec3 n=normalize(cross(dFdx(worldPos),dFdy(worldPos)));
      vec3 eye=normalize(cameraPosition-worldPos);
      float glint=pow(abs(dot(n,normalize(vec3(.84,.59,.22)+eye))),14.);
      float rim=1.-smoothstep(.0,.08,shell-edge);
      tint=mix(vec3(.048,.0006,.002),vec3(.39,.003,.001),.42+.45*y+.25*grain);
      tint+=vec3(.22,.14,.12)*(rim*.27+glint*grain);
      alpha*=.92*smoothstep(0.,.057,shell-edge);
    }else if(kind>2.5){
      tint=mix(vec3(1.,.165,.013),vec3(5.,2.8,.85),x);
      alpha*=smoothstep(.0,.66,x)*(1.-y*y);
    }else{
      float rim=(1.-y*y)*sin(x*3.14159);
      alpha*=.63*rim*smoothstep(.15,.64,grain);
      tint=kind>1.5?vec3(.47,.37,.31):vec3(.33,.17,.065);
    }
    gl_FragColor=vec4(tint,alpha*style.w);
    #include <colorspace_fragment>
  }`
export class Burst{
  constructor(scene){
    const geometry=this.geometry=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1,9,4))
    this.clock={value:0}
    this.data=['origin','impulse','facing','params'].map(name=>{
      const buf=new T.InstancedBufferAttribute(new Float32Array(max*4),4)
      geometry.setAttribute(name,buf.setUsage(T.DynamicDrawUsage))
      return buf
    })
    const mat=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,
      uniforms:{seconds:this.clock},side:T.DoubleSide,depthWrite:false,transparent:true})
    mat.forceSinglePass=true
    const mesh=this.mesh=new T.Mesh(geometry,mat)
    mesh.renderOrder=8;mesh.frustumCulled=false;scene.add(mesh)
    this.reset()
  }
  reset(){
    this.items=[]
    this.clock.value=0
    this.mesh.visible=false
    this.geometry.instanceCount=0
  }
  hit(e,high,density=1){
    const kind=e.mat==='body'?0:e.mat==='wood'?1:e.mat==='metal'?3:2
    const big=!kind&&(!e.hp||e.damage>=65||e.lost)
    const n=(kind===3?14:kind?5:big?17:9)*(high?1:.5)*density
    along.set(e.nx??-e.dx,e.ny??-e.dy,e.nz??-e.dz)
    if(!(along.lengthSq()>1e-9))along.set(0,0,1)
    along.normalize()
    side.crossVectors(along,up)
    if(side.lengthSq()<.01)side.set(1,0,0)
    side.normalize()
    out.crossVectors(along,side)
    const phase=rand()*tau
    for(let i=0;i<n;i++){
      const dir=phase+i*2.39996+rand()*.41
      const k=kind?1:big?1.32:.87
      const a=kind===3?4+rand()*8:k*(.78+rand()*3.84)
      const b=kind?.65+rand()*2.2:k*(i%3===0?1:-1)*(.33+rand()*3.13)
      const cs=Math.cos(dir),sn=Math.sin(dir)
      const v=side.clone().multiplyScalar(a*cs).addScaledVector(out,a*sn).addScaledVector(along,b)
      const w=side.clone().multiplyScalar(-sn).addScaledVector(out,cs)
      v.y+=kind?1.1:.99
      const size=kind===3?.0028+rand()*.009:kind?.13+rand()*.15:k*(.035+rand()*.125)
      const life=kind===3?.051+rand()*.089:kind?.14+rand()*.13:.093+.129*rand()
      const f=kind===3?.014:.022
      if(this.items.length===max)this.items.shift()
      this.items.push({x:e.x,y:e.y,z:e.z,v,w,kind,size,life,start:this.clock.value-f,seed:rand()*43.6})
    }
  }
  advance(dt){this.clock.value+=dt}
  update(g){
    let i=0
    const [o,v,w,p]=this.data
    for(const s of this.items){
      if(this.clock.value-s.start>=s.life||(s.kind===0?g.gore===false:g.graphics?.particleLife===0))continue
      this.items[i]=s
      o.setXYZW(i,s.x,s.y,s.z,s.start)
      v.setXYZW(i,s.v.x,s.v.y,s.v.z,s.life)
      w.setXYZW(i,s.w.x,s.w.y,s.w.z,0)
      p.setXYZW(i,s.size,s.seed,s.kind,1)
      i++
    }
    this.mesh.visible=i>0;this.items.length=this.geometry.instanceCount=i
    if(i)for(const d of this.data)d.needsUpdate=true
  }
}

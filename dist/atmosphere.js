import * as T from './lib/three.module.min.js'

// Airborne dust catches the last sunlight. The particles wrap in a small
// camera-centred volume but move in world space rather than across the lens.
export function motes(scene){
  const count=1400,seed=new Float32Array(count*3)
  for(let i=0;i<seed.length;i++)seed[i]=Math.random()
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(seed,3))
  const uniforms={tick:{value:0},sunAxis:{value:new T.Vector3()},size:{value:1}}
  const mat=new T.ShaderMaterial({
    uniforms,depthWrite:false,transparent:true,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float tick,size;
      uniform vec3 sunAxis;
      varying vec4 tint;
      void main(){
        float phase=position.x*37.+tick*(.53+position.z);
        vec3 wind=vec3(.11*tick+.084*sin(phase),-.06*tick+.133*cos(phase),.15*tick+.115*sin(phase*.82));
        vec3 offset=mod(position*15.+wind-cameraPosition+7.5,15.)-7.5;
        vec3 world=offset+cameraPosition;
        vec4 mv=viewMatrix*vec4(world,1.);
        gl_Position=projectionMatrix*mv;
        float z=max(.1,-mv.z);
        float catchlight=pow(max(0.,dot(normalize(offset),sunAxis)),6.);
        float fade=smoothstep(.04,.77,world.y)*smoothstep(.42,1.3,z)*(1.-smoothstep(4.,7.4,length(offset)));
        gl_PointSize=clamp(size*(.62+position.z*position.z*1.12)/z,1.25,6.);
        tint=vec4(mix(vec3(.29,.31,.38),vec3(1.,.61,.26),.64+.35*catchlight),
          fade*(.23+.72*catchlight)*(.62+.37*cos(phase*1.8)));
      }`,
    fragmentShader:`
      varying vec4 tint;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        gl_FragColor=vec4(tint.rgb,tint.a*pow(max(0.,1.-dot(p,p)),1.8));
        #include <colorspace_fragment>
      }`
  })
  const particles=new T.Points(geo,mat)
  particles.frustumCulled=false;particles.renderOrder=12
  scene.add(particles)
  return (high,dt,h,sun)=>{
    particles.visible=high
    if(!high)return
    uniforms.tick.value+=dt
    uniforms.sunAxis.value.copy(sun).normalize()
    uniforms.size.value=h*.0063
  }
}

// A few stray drops reach the edge of the eyewear at close range. This mask
// only changes on an impact and the optical centre is always clear.
export class Visor{
  constructor(){
    const canvas=document.createElement('canvas')
    canvas.width=768;canvas.height=432
    this.ctx=canvas.getContext('2d')
    this.texture=new T.CanvasTexture(canvas)
    this.texture.generateMipmaps=false
    this.texture.minFilter=T.LinearFilter
    this.age=9
  }
  update(g,dt){
    if(!g.gore||this.round!==g.round||g.cleanFx||this.view!==g.view){
      this.age=9
      this.round=g.round;this.view=g.view
    }
    if(!g.gore)return 0
    this.age+=dt
    const a=g.view
    for(const ev of g.events){
      if(ev.type!=='hit'||ev.mat!=='body')continue
      const self=ev.target===a.id
      const d=Math.hypot(ev.x-a.x,ev.z-a.z)
      if(!self&&(d>3.9||ev.id!==a.id||(!ev.lost&&ev.hp>0)))continue
      const amount=self?.58:1.-d/5
      const ctx=this.ctx
      const side=Math.random()<.5?1:-1
      ctx.clearRect(0,0,768,432)
      const random=Math.random
      for(let j=0;j<4;j++){
        const s=j===3?-side:side
        const baseX=384+s*(276+random()*113)
        const baseY=50+random()*330
        for(let i=0;i<45;i++){
          const length=random()**1.85*156,angle=random()*6.283
          const x=baseX+length*Math.cos(angle),y=baseY+length*Math.sin(angle)
          if(Math.hypot((x-384)/384,(y-216)/216)<.61)continue
          const r=.51+amount*random()**3*minSize(j)
          ctx.fillStyle='rgba(255,255,255,'+(.35+.57*random())+')'
          ctx.beginPath()
          const scale=1+random()*1.7
          ctx.ellipse(x,y,r*scale,r,Math.atan2(y-216,x-384)+.27*(random()-.5),0,Math.PI*2)
          ctx.fill()
        }
      }
      this.texture.needsUpdate=true
      this.age=0
    }
    return Math.max(0,1-this.age/2.5)
  }
}
function minSize(group){return group===0?10:4.7}

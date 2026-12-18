import * as T from './lib/three.module.min.js'

// One bounded draw for short-lived wet soles and compressed snow. Reuse
// actual step events so recon feeds, spectators and LAN see the same steps.
export class Tracks {
  constructor(scene){
    const geometry=new T.PlaneGeometry(.184,.344)
    const capacity=160
    const ink=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3)
    geometry.setAttribute('ink',ink)
    this.material=new T.ShaderMaterial({
      transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
      uniforms:{elapsed:{value:0}},
      vertexShader:`
        attribute vec3 ink;
        uniform float elapsed;
        varying vec3 info;
        varying vec2 local;
        void main(){
          vec4 view=modelViewMatrix*instanceMatrix*vec4(position,1.);
          float life=1.-smoothstep(.46,1.,(elapsed-ink.x)/max(.001,abs(ink.y)));
          info=vec3(life*(1.-smoothstep(8.,18.,-view.z)),ink.y,ink.z);
          local=uv*2.-1.;
          gl_Position=projectionMatrix*view;
        }`,
      fragmentShader:`
        varying vec3 info;
        varying vec2 local;
        void main(){
          vec2 p=local;
          p.x+=.10*info.z*smoothstep(-.4,.46,p.y);
          float pad=min(length((p-vec2(0.,.37))/vec2(.74,.58)),
                        length((p+vec2(0.,.61))/vec2(.6,.32)));
          float edge=1.-smoothstep(.81,1.05,pad);
          float ridges=fract(5.*p.y+.40*abs(p.x));
          float tread=smoothstep(.04,.23,ridges)*(1.-smoothstep(.69,.85,ridges));
          float grain=fract(52.982*fract(dot(floor(p*60.),vec2(.06711056,.00583715))));
          bool snow=info.y<0.;
          float strength=edge*(.18+.82*tread)*(.6+.4*grain)*info.x;
          if(strength<.012)discard;
          vec3 colour=snow?vec3(.11,.149,.202):vec3(.012,.017,.021);
          gl_FragColor=vec4(colour,strength*(snow?.63:.45));
          #include <colorspace_fragment>
        }`
    })
    this.mesh=new T.InstancedMesh(geometry,this.material,capacity)
    this.mesh.frustumCulled=false
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.mesh.renderOrder=1
    this.ink=ink.setUsage(T.DynamicDrawUsage)
    this.pose=new T.Object3D()
    scene.add(this.mesh)
    this.reset()
  }
  reset(){
    this.mesh.visible=false
    this.mesh.count=this.cursor=this.time=this.until=0
    this.sides=new Int8Array(64)
  }
  advance(g,c,dt,high){
    this.time+=dt
    const life=g.graphics?.markLife??90
    if(!high||!life||g.mode==='br'){
      if(this.mesh.count)this.reset()
      return
    }
    const siege=g.mode==='siege'
    const snow=siege&&g.variant!==2
    for(const ev of g.events){
      if(ev.type!=='step'&&ev.type!=='land')continue
      const a=g.actors[ev.id]
      if(!a||a.airborne||a.rope||a.vault||!a.alive||Math.hypot(ev.x-c.position.x,ev.z-c.position.z)>18)continue
      // Only the permanent ground slab can keep an impression. Never
      // bridge an open hatch or leave a decal behind after a floor breaks.
      if(Math.abs(ev.y)>.117||Math.abs(a.y)>.08)continue
      const inside=siege&&g.map.inside(ev.x,ev.z,0,0)
      if(snow&&inside)continue
      const sign=this.sides[a.id]=-(this.sides[a.id]||1)
      const yaw=a.yaw+sign*.095
      const x=ev.x+Math.cos(yaw)*sign*.098,z=ev.z-Math.sin(yaw)*sign*.098
      if(siege&&g.map.minY<0&&Math.abs(g.ground(x,z,.1))>.04)continue
      const duration=Math.min(life,snow?21:g.map.reactor||inside?3.5:7)
      const i=this.cursor++%this.ink.count
      this.pose.position.set(x,.004,z)
      this.pose.rotation.set(-Math.PI/2,yaw,0,'YXZ')
      this.pose.updateMatrix()
      this.mesh.setMatrixAt(i,this.pose.matrix)
      this.ink.setXYZ(i,this.time,snow?-duration:duration,sign)
      this.mesh.count=Math.min(this.cursor,this.ink.count)
      this.until=Math.max(this.until,this.time+duration)
      this.ink.needsUpdate=this.mesh.instanceMatrix.needsUpdate=true
    }
    this.mesh.visible=this.time<this.until
    this.material.uniforms.elapsed.value=this.time
  }
}

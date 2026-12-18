import {eye as shotOrigin} from './lean.js'
import {Surfaces} from './surface.js'
import * as T from './lib/three.module.min.js'
import {createActors} from './actors.js'
import {createPort} from './port.js'
import {motes} from './atmosphere.js'
import {lightEquipment,updateArsenal} from './arsenal.js'
import {Grade} from './grading.js'
import {Effects} from './effects.js'
import {ordnance,skyfall} from './skyfall.js'
const chaseFocus=new T.Vector3(),offset=new T.Vector3()
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
export class World{
  constructor(canvas){
    const renderer=this.renderer=new T.WebGLRenderer({canvas,alpha:false,powerPreference:'high-performance'})
    renderer.autoClear=false
    renderer.shadowMap.type=T.PCFSoftShadowMap
    const gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info')
    this.software=debug&&/swiftshader|llvmpipe|software/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))
    this.scene=new T.Scene()
    this.camera=new T.PerspectiveCamera(68,1,.06,185)
    this.fx=new Effects(this.scene)
    this.motes=motes(this.scene)
    this.rockets=ordnance(this.scene)
    this.scale=1
    this.grade=null
    this.flash=0
  }
  async start(g,quality){
    this.scale=1
    this.island?.dispose();this.island=null
    this.rigging?.dispose();this.rigging=null
    this.feeds?.dispose();this.feeds=null
    this.devices?.dispose();this.devices=null
    this.port?.dispose()
    this.port=null
    const br=g.mode==='br'
    const assault=g.mode==='siege'
    this.camera.far=br?4800:assault?520:185
    this.camera.near=br?.117:.06
    this.camera.updateProjectionMatrix()
    const load=br?(await import('./island-view.js')).createIsland
      :assault&&g.variant===2?(await import('./lighthouse-view.js')).createLighthouse
      :assault?(await import('./bastion-view.js')).createBastion
      :g.map.reactor?(await import('./reactor-view.js')).createReactor:createPort
    const [port,actors]=await Promise.all([load(this.scene,g.map,quality),this.actors||createActors(this.scene,this.camera)])
    if(br)this.island=await skyfall(this.scene)
    if(assault){
      this.rigging=(await import('./rigging.js')).rigging(this.scene)
      this.feeds=(await import('./recon-view.js')).reconView3D(this.scene)
      this.devices=(await import('./device-view.js')).deviceView(this.scene)
    }
    this.inSiege=assault
    this.port=port;this.actors=actors
    this.camera.userData.sun=port.sun.position
    this.fx.marks.surface=br||assault?null:new Surfaces(port.group,g.map)
    this.spring=this.landTime=0
    this.fx.clear()
    this.flash=0;this.filter=0;this.aim=this.kick=this.shake=this.roll=0
    this.bob=0
    this.configure(quality,g.graphics)
  }
  configure(quality,options={}){
    this.options=options
    if(this.native||options.adaptive===false)this.scale=1
    this.quality=quality
    this.renderer.shadowMap.enabled=quality
    this.port.setQuality(quality)
    if(this.inSiege){
      this.camera.far=options.siegeDistance??(quality?150:70)
      this.port.setDistance?.(this.camera.far)
      this.camera.updateProjectionMatrix()
    }
    if(!quality&&this.grade){this.grade.dispose();this.grade=null}
    if(quality&&!this.grade)this.grade=new Grade(this.renderer)
    if(this.grade)this.grade.options=options
    this.resize()
  }
  resize(){
    const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight)
    this.viewportWidth=w;this.viewportHeight=h;this.density=devicePixelRatio
    const maxPixels=this.software?430000:this.quality?4096000:1160000
    // Native presents into an exact-size swap chain. Never let automatic
    // scaling, DPI or the browser pixel budget shrink its viewport.
    const ratio=this.native?1:Math.min(devicePixelRatio,this.quality?1.6:1.15,Math.sqrt(maxPixels/(w*h)))*this.scale*(this.options?.resolution??1)
    const width=Math.max(1,Math.round(w*ratio)),height=Math.max(1,Math.round(h*ratio))
    this.renderer.setSize(width,height,false)
    this.grade?.resize(width,height)
    if(this.actors?.lens){
      const u=this.actors.lens
      u.hasSource.value=!!this.grade
      u.picture.value=this.grade?.base.texture||null
      u.screen.value.set(1/width,1/height)
    }
    this.camera.aspect=w/h
    this.camera.updateProjectionMatrix()
    this.filter=0
  }
  chase(g,dt,a,c){
    const plane=a.flight==='plane',car=a.vehicle,open=a.flight==='chute'
    const focus=car||a
    let yaw=a.yaw,pitch=a.pitch
    if(plane){
      yaw+=.43*Math.exp(-g.elapsed*.31)
      pitch=clamp(pitch-.086,-1.25,.16)
    }else if(car){
      const follow=1-Math.exp(-dt*Math.min(5,Math.abs(car.speed)*.42))
      const angle=car.yaw-a.yaw
      a.yaw+=Math.atan2(Math.sin(angle),Math.cos(angle))*follow
      yaw=a.yaw
      pitch=clamp(pitch-.234,-.96,.15)
    }else pitch=clamp(pitch-(open?.29:.39),-1.44,.14)
    const distance=plane?39:car?7.35:open?10.3:6.42
    chaseFocus.set(focus.x,focus.y+(plane?-1.6:car?1.4:open?2.87:.69),focus.z)
    offset.set(Math.sin(yaw)*Math.cos(pitch),-Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(distance)
    c.position.copy(chaseFocus).add(offset)
    if(!plane){
      const contact=g.wall(chaseFocus,c.position,1)
      if(contact)c.position.copy(chaseFocus).addScaledVector(offset,Math.max(.084,contact.time-.038))
      c.position.y=Math.max(c.position.y,g.map.ground(c.position.x,c.position.z)+.34)
    }
    c.lookAt(chaseFocus)
    c.rotateZ(car?-car.steer*.026:plane?Math.sin(g.elapsed*.46)*.009:0)
  }
  frame(g,dt,aim){
    // A monitor or fullscreen transition may finish after the resize event.
    if(this.viewportWidth!==Math.max(1,innerWidth)||this.viewportHeight!==Math.max(1,innerHeight)||this.density!==devicePixelRatio)this.resize()
    const a=g.view,c=this.camera,r=this.renderer
    const feed=g.reconView?.(a)
    // Give compact weapons a faster presentation than long heavy receivers.
    const k=1-Math.exp(-(aim?[24,20,16,15,18,19,21,23,16,14,18][a.weapon]||19:22)*dt)
    this.aim+=((aim&&!a.install&&!a.vehicle&&!a.flight&&!a.vault&&!a.sprint&&!a.healing&&a===g.player&&a.alive&&!a.progress&&!a.reload&&g.phase!=='buy'?1:0)-this.aim)*k
    if(feed)this.aim=0
    if(g.cleanFx||this.viewer!==a){this.viewer=a;this.shake=this.roll=this.kick=0}
    this.flash*=Math.exp(-dt*9);this.kick*=Math.exp(-dt*22);this.shake*=Math.exp(-dt*12);this.roll*=Math.exp(-dt*14)
    for(const ev of g.events){
      if(ev.type==='shot'&&ev.id===a.id){
        // Simulation already rotates the player's firing axis. Spectated bots
        // get a purely visual impulse so their aiming logic is left alone.
        if(a!==g.player)this.kick+=[.021,.014,.052,.021,.048,.024,.045,.01,.055,.052,.057][ev.weapon]*(1-this.aim*.35)
        this.roll+=[.008,.006,.017,.009,.016,.01,.014,.004,.018,.017,.021][ev.weapon]*(1-this.aim*.65)*(a.recoil?.impulse||.61)
      }
      if(ev.type==='hit'&&ev.target===a.id){this.shake=.014;this.roll=(Math.random()-.5)*.069}
      if(ev.type==='respawn'&&ev.id===a.id){this.aim=this.roll=this.bob=this.kick=this.shake=0}
      if(ev.type==='portal'&&ev.id===a.id){this.flash=.34;this.roll=.03}
      if(ev.type==='land'&&ev.id===a.id)this.landTime=Math.min(1,(ev.speed||4)/6)
      if(ev.type==='device'&&(ev.kind==='breach'||ev.kind==='thermal')){
        const strength=1-clamp(Math.hypot(ev.x-a.x,ev.y-a.y-1,ev.z-a.z)/10,0,1)
        this.shake+=.042*strength;this.flash=Math.max(this.flash,.38*strength)
      }
      if(ev.type==='explode'){
        const strength=ev.radius?1-clamp(Math.hypot(ev.x-a.x,ev.z-a.z)/35,0,1):1
        this.shake+=.084*strength;this.flash=Math.max(this.flash,.74*strength)
      }
    }
    // Match the two lateral halves of a stride to the 1.55 m step cadence.
    const sway=this.options?.cameraMotion??1
    this.bob+=a.speed*dt*(2*Math.PI/1.55)
    if(this.stepOwner!==a){this.stepOwner=a;this.stepBlend=0}
    this.stepBlend+=(clamp(a.speed/5,0,1)-this.stepBlend)*(1-Math.exp(-14*dt))
    const stride=this.stepBlend*(1-this.aim)*sway*(a.airborne||a.vault?0:1)
    this.landTime*=Math.exp(-10*dt)
    const vault=a.vault?Math.sin(a.vault.progress*Math.PI):0
    // Blend changes in eye height without changing the ray on the firing frame.
    const eye=a.eyeHeight??1.6
    if(this.eyeOwner!==a||!a.stance||g.cleanFx||g.events.some(e=>e.id===a.id&&e.type==='shot')){
      this.eyeOwner=a
      this.eyeLevel=eye
      this.stepY=a.y||0
      this.stepLag=0
    }
    const delta=(a.y||0)-this.stepY
    this.stepY=a.y||0
    this.stepLag=a.stance&&a.alive&&!a.rope&&!a.airborne&&Math.abs(delta)<.39
      ?clamp(this.stepLag-delta,-.17,.17)*Math.exp(-dt*(aim?38:19)):0
    const lag=this.eyeLevel-eye
    this.eyeLevel=eye+lag*Math.exp(-dt*(aim?30:17))
    const shift=Math.min(1,Math.abs(lag)*2.4)*sway*(1-this.aim)
    const crawl=a.stance==='prone'&&!a.rope
    const deathDrop=a.alive?0:Math.min(1.13,Math.max(0,this.eyeLevel-.218),a.deadFor*2)
    const origin=shotOrigin(a)
    c.position.set(origin.x,origin.y+this.eyeLevel-eye+this.stepLag-.22*vault-.107*this.landTime+stride*Math.sin(this.bob)*(.015+.011*this.spring)-deathDrop,origin.z)
    // A lean next to a sill cannot let eye interpolation peek through it.
    if(a.lean&&g.wall?.(origin,c.position))c.position.copy(origin)
    c.rotation.set(a.pitch+this.kick+this.shake*(Math.random()-.5),a.yaw+this.shake*(Math.random()-.5),this.roll+stride*Math.sin(this.bob*.5)*(.003+.005*this.spring),'YXZ')
    // Follow the harness over the sill. Cancel the short camera blend
    // when aiming so the reticle and muzzle ray always agree.
    if(a.transfer&&g.elapsed-a.transfer.at<.23){
      const s=a.transfer
      if(aim||!a.alive||g.events.some(e=>e.id===a.id&&e.type==='shot'))a.transfer=null
      else{
        const t=clamp((g.elapsed-s.at)/.23,0,1),k=(1-t*t*(3-2*t))*sway
        const f=Math.min(1,k)
        c.position.x+=(s.x-a.x)*f;c.position.z+=(s.z-a.z)*f
        c.position.y+=(s.y-a.y)*f+.095*Math.sin(t*Math.PI)*sway
        c.rotateZ(.069*Math.sin(t*Math.PI)*sway)
      }
    }
    if(a.lean)c.rotateZ(-a.lean*.238)
    if(shift)c.rotateZ(shift*Math.sign(lag)*.027)
    if(crawl)c.rotateZ(stride*Math.sin(this.bob)*.052)
    if(a.rope)c.rotateZ(sway*(1-this.aim)*(.041+.011*Math.sin(g.elapsed*3.1)))
    if(a.flight||a.vehicle)this.chase(g,dt,a,c)
    else if(vault)c.rotateZ(-vault*.054)
    this.spring+=((a.sprint?1:0)-this.spring)*(1-Math.exp(-dt*9))
    const baseFov=(a.flight==='plane'?60:a.flight==='freefall'?81:a.vehicle?64+Math.min(13,Math.abs(a.vehicle.speed)*.33):(this.options?.fov||67)+this.spring*5*sway)+clamp(1.35-c.aspect,0,.8)*23
    const scope=a.weapon===2||a.weapon===8||a.weapon===3
    const power=a.weapon===2||a.weapon===8?g.zoom||4:a.weapon===3?3:1
    const tan=Math.tan(baseFov*Math.PI/360)
    const scopedFov=Math.atan(tan/power)*360/Math.PI
    const adsFov=scope?this.grade?baseFov-15:scopedFov:baseFov-19
    c.fov=baseFov+this.aim*(adsFov-baseFov)+this.shake*14
    if(feed){
      c.position.set(feed.x,feed.y,feed.z)
      c.rotation.set(feed.pitch,feed.yaw,0,'YXZ')
      c.fov=feed.fov??75
    }
    if(this.actors.lens){
      this.actors.lens.power.value=feed?1:power
      this.actors.lens.halfTangent=tan
    }
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
    updateArsenal(g,c,dt,this.quality,this.grade?.base.texture||null,this.port)
    this.actors.update(g,dt,this.aim,this.quality)
    this.port.update(dt,c,g,this.quality)
    this.island?.update(dt,c,g,this.quality)
    this.rigging?.update(g)
    this.devices?.update(dt,c,g)
    this.feeds?.update(dt,c,g)
    this.rockets(g)
    if(this.grade&&this.scale>.7)this.port.reflect?.(r,c)
    this.motes(this.quality&&!g.map.reactor&&g.mode!=="br"&&g.mode!=="siege",dt,r.domElement.height,c.userData.sun)
    this.grade?.drops(g,dt)
    this.fx.frame(g,c,dt,this.quality,r.domElement.height,this.actors)
    if(this.grade)this.grade.render(r,this.scene,c,this.actors,this.flash,this.port,this.scale)
    else{
      r.setRenderTarget(null)
      r.clear()
      r.render(this.scene,c)
      r.clearDepth()
      lightEquipment(c,this.port,this.actors,false)
      r.render(this.actors.weaponScene,this.actors.weaponCamera)
    }
    // Change pixel density sparingly. The HUD is kept at the native display resolution.
    if(this.native||this.options?.adaptive===false)return
    this.filter+=dt
    if(this.filter<.9){this.slow=0;this.frames=0}
    else{this.frames++;this.slow+=dt}
    if(this.slow>1.3){
      const fps=this.frames/this.slow
      const next=clamp(this.scale+(fps<33?-.12:fps>56?.06:0),this.software?.54:.64,1)
      if(this.scale!==next){this.scale=next;this.resize()}
      this.frames=this.slow=0
    }
  }
}

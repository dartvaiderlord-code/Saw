import {BALANCE as B,weapons} from './balance.js'
import {damageVehicle} from './ballistics.js'
import {rayBox} from './hitboxes.js'

const {sin,cos,hypot,min,max,abs,atan2,PI,exp}=Math
const rnd=(lo,hi)=>lo+(hi-lo)*Math.random()
const clamp=(x,lo,hi)=>min(hi,max(lo,x))
const dist=(a,b)=>hypot(a.x-b.x,a.z-b.z)
const bearing=(a,b)=>atan2(a.x-b.x,a.z-b.z)
const turn=x=>atan2(sin(x),cos(x))
const motor=(x,t,k,dt)=>t+(x-t)*exp(-k*dt)
const point=(p,degrees,r)=>({x:p.x+cos(degrees)*r,z:p.z+sin(degrees)*r})
const cfg=B.br

function clear(g,x,y,z,r,h=1.75){
  return !g.nearby(x,z).some(b=>b.low<y+h&&b.h>y+.24&&
    b.x0<x+r&&b.x1>x-r&&b.z0<z+r&&b.z1>z-r)
}

export class Royale {
  constructor(g){
    this.g=g
    g.aliveCount=g.actors.length
    g.place=null
    g.portals=[]
    g.pickups=[]
    g.zone={x:0,z:0,r:1510,phase:0}
    this.nextCircle()
    g.plane={x:0,y:cfg.planeHeight,z:cfg.planeLength*.5,yaw:0,speed:cfg.planeSpeed,
      duration:cfg.planeLength/cfg.planeSpeed,time:0,active:true}
    g.vehicles=g.map.carSpawns.map(({x,z,yaw},id)=>({
      id,x,z,y:g.map.ground(x,z),yaw,type:id%2?'sedan':'jeep',speed:0,steer:0,
      pitch:0,roll:0,wheel:0,hp:350,maxHp:350,driver:null
    }))
    for(const a of g.actors){
      const towns=g.map.towns
      const t=towns[(a.id+Math.floor(a.id/towns.length)*5)%towns.length]
      const drop=point(t,rnd(-PI,PI),rnd(6,t.r*.76))
      Object.assign(a,{x:g.plane.x,z:g.plane.z,y:g.plane.y,yaw:0,pitch:-.27,
        flight:'plane',drop,airborne:true,vx:0,vy:0,vz:-cfg.planeSpeed,zoneClock:0,
        jumpZ:drop.z+rnd(-67,67),think:rnd(0,.35),plan:0,avoid:a.id%2?1:-1,
        steer:0,desiredSpeed:0,searchAt:0,bias:rnd(.44,.84),vehicle:null,place:null})
    }
  }

  nextCircle(){
    const z=this.g.zone
    const [r,wait,shrink,damage]=cfg.circles[z.phase]
    z.phase++
    const reach=(z.r-r)*.74
    let goal
    // Keep successive circles nested. Prefer ground with some usable room
    // rather than a final point below a roof or out at sea.
    for(let i=0;i<32;i++){
      const p=point(z,rnd(-PI,PI),rnd(.16,.96)*reach)
      const h=this.g.map.ground(p.x,p.z)
      if(h>4&&clear(this.g,p.x,h,p.z,1.3,12)){goal=p;break}
    }
    goal??=z
    Object.assign(z,{nextX:goal.x,nextZ:goal.z,nextR:r,duration:wait,time:wait,
      shrinking:false,damage,shrink,startX:z.x,startZ:z.z,startR:z.r})
    this.g.time=wait
  }

  tick(dt){
    const g=this.g,p=g.plane,z=g.zone
    p.time+=dt
    p.z=cfg.planeLength*.5-p.time*p.speed
    p.active=p.time<p.duration+7
    z.time=max(0,z.time-dt)
    if(z.shrinking){
      const u=1-z.time/z.duration
      z.r=z.startR+(z.nextR-z.startR)*u
      z.x=z.startX+(z.nextX-z.startX)*u
      z.z=z.startZ+(z.nextZ-z.startZ)*u
      if(!z.time&&z.phase<cfg.circles.length)this.nextCircle()
    }else if(!z.time){
      z.shrinking=true
      z.time=z.duration=z.shrink
    }
    g.time=z.time
    for(const v of g.vehicles){
      if(!v.driver&&v.speed)this.drive(v,{},dt)
    }
  }

  eliminate(a){
    const g=this.g
    if(a.vehicle)this.exit(a,true)
    a.place=g.aliveCount--
    g.loot.drop(a)
    if(!g.player.alive||g.aliveCount<=1){
      g.phase='end'
      g.winner=g.aliveCount===1?g.actors.find(b=>b.alive)?.id??null:null
      g.player.place=g.place=g.player.alive?1:g.player.place
      g.reason=g.player.alive?'Последний выживший':'Место '+g.place+' из '+cfg.players
      g.emit('end',g.player,undefined,{winner:g.winner,place:g.place})
    }
  }

  jump(a){
    const exit=a.flight==='plane'
    if(!exit&&a.flight!=='freefall')return false
    a.flight=exit?'freefall':'chute'
    if(exit){a.vy=-6;a.vz=-13;a.speed=13}
    this.g.emit(exit?'jump':'chute',a,undefined,{flight:a.flight,speed:abs(a.vy)})
    return true
  }

  fly(a,input,dt){
    const g=this.g,plane=g.plane,bot=a!==g.player
    if(a.flight==='plane'){
      a.x=plane.x;a.z=plane.z;a.y=plane.y
      if(plane.time>=plane.duration||bot&&a.z<=a.jumpZ)this.jump(a)
      return
    }
    const altitude=a.y-g.ground(a.x,a.z)
    const remaining=bot?dist(a,a.drop):0
    if(a.flight==='freefall'&&altitude<max(86,remaining*.349+9))this.jump(a)
    const open=a.flight==='chute'
    if(bot)a.yaw=bearing(a,a.drop)
    const f=bot?clamp(remaining/15,0,1):(input.forward||0)
    const side=bot?0:input.right||0
    const pace=(open?20.5:26)/max(1,hypot(f,side))
    const vx=(side*cos(a.yaw)-f*sin(a.yaw))*pace
    const vz=(-side*sin(a.yaw)-f*cos(a.yaw))*pace
    a.vx=motor(a.vx,vx,3.8,dt)
    a.vz=motor(a.vz,vz,3.8,dt)
    a.vy=motor(a.vy,open?-5.7:-51,open?5.7:1.75,dt)
    a.x=clamp(a.x+a.vx*dt,-1124,1124)
    a.z=clamp(a.z+a.vz*dt,-1124,1124)
    a.y+=a.vy*dt
    a.speed=hypot(a.vx,a.vz)
    const floor=g.ground(a.x,a.z)
    if(a.y<=floor){
      g.emit('land',a,{x:a.x,y:floor,z:a.z},{flight:a.flight,speed:abs(a.vy)})
      a.flight=null;a.airborne=false
      a.y=floor;a.vy=a.vx=a.vz=a.speed=0
      a.pitch=0
    }
  }

  near(a){
    if(!a.alive||a.flight||a.vehicle||a.vault)return null
    let nearest=null,best=3.5
    for(const v of this.g.vehicles){
      if(!v.hp||v.driver||abs(v.y-a.y)>2)continue
      const d=dist(a,v)
      if(d<best&&!this.g.wall({x:a.x,y:a.y+1,z:a.z},{x:v.x,y:v.y+1,z:v.z},1)){
        nearest=v;best=d
      }
    }
    return nearest
  }

  seat(v){
    const a=v.driver
    a.x=v.x-.44*cos(v.yaw)-.34*sin(v.yaw)
    a.z=v.z+.44*sin(v.yaw)-.34*cos(v.yaw)
    a.y=v.y+.12
    a.speed=abs(v.speed)
  }

  enter(a){
    if(a.vehicle)return this.exit(a)
    const v=this.near(a)
    if(!v)return false
    v.driver=a
    a.vehicle=v;a.yaw=v.yaw;a.pitch=0
    a.reload=0;a.airborne=false;a.sprinting=a.sprint=false
    a.checkAt=a.inspectAt=a.healing=null
    this.seat(v)
    this.g.emit('drive',a,undefined,{vehicle:v.id})
    return true
  }

  exit(a,forced=false){
    const g=this.g,v=a.vehicle
    let pos=null
    for(const [side,forward] of [[-1.6,0],[1.6,0],[-1.6,-1.7],[1.6,1.7],[0,2.95],[0,-2.95]]){
      const x=v.x+side*cos(v.yaw)+forward*sin(v.yaw)
      const z=v.z-side*sin(v.yaw)+forward*cos(v.yaw)
      const y=max(0,g.map.ground(x,z))
      if(clear(g,x,y,z,.42)){pos={x,y,z};break}
    }
    if(!pos&&!forced)return false
    if(pos)Object.assign(a,pos)
    v.driver=a.vehicle=null
    a.speed=0;a.plan=0;a.think=0;a.driveAgain=g.elapsed+30
    g.emit('exit',a,undefined,{vehicle:v.id})
    return true
  }

  drive(v,input,dt){
    const g=this.g,driver=v.driver
    const f=driver?(input.forward||0):0,r=driver?(input.right||0):0
    const jeep=v.type==='jeep',top=jeep?30:37
    v.steer=motor(v.steer,-.45*r,9,dt)
    const gravity=sin(v.pitch)*9.81
    const brake=v.speed*f<0
    v.speed+=((brake?18:jeep?9:10.2)*f-gravity)*dt
    const drag=!driver?4.7:input.walk?3.5:f?.13:.88
    v.speed=clamp(v.speed*exp(-dt*drag),-10,top)
    if(!f&&abs(v.speed)<.13)v.speed=0
    const rotation=Math.tan(v.steer)*v.speed*dt/(2.7+.12*abs(v.speed))
    const yaw=v.yaw+rotation,c=cos(yaw),s=sin(yaw)
    const x=v.x-s*v.speed*dt,z=v.z-c*v.speed*dt,y=g.map.ground(x,z)
    let blocked=y<.25||abs(y-v.y)>1.05
    for(const k of [-1.23,0,1.23])if(!clear(g,x+s*k,y,z+c*k,1.02,jeep?1.95:1.49))blocked=true
    for(const other of g.vehicles)if(other!==v&&(x-other.x)**2+(z-other.z)**2<3.3**2)blocked=true
    if(blocked){
      const speed=abs(v.speed)
      v.speed*=-.19
      if(speed>8&&driver)damageVehicle(g,v,driver,Math.round((speed-8)*3.2))
    }else{
      v.x=x;v.y=y;v.z=z;v.yaw=yaw
      v.wheel-=v.speed*dt/.36
      if(driver)driver.yaw+=rotation
      const slope=g.map.ground(x-s*1.3,z-c*1.3)-g.map.ground(x+s*1.3,z+c*1.3)
      const bank=g.map.ground(x+c,z-s)-g.map.ground(x-c,z+s)
      v.pitch=motor(v.pitch,atan2(slope,2.6),13,dt)
      v.roll=motor(v.roll,atan2(bank,2)-rotation/dt*.023,11,dt)
    }
    if(v.driver)this.seat(v)
    if(driver&&abs(v.speed)>6){
      for(const b of g.actors){
        if(!b.alive||b===driver||b.vehicle||b.flight||abs(b.y-v.y)>2||b.bumpUntil>g.elapsed)continue
        const dx=b.x-v.x,dz=b.z-v.z
        if(abs(c*dx-s*dz)>1.22||abs(s*dx+c*dz)>2.47)continue
        b.bumpUntil=g.elapsed+.75
        const sign=Math.sign(v.speed)
        g.wound(driver,b,'body',{x:b.x,y:b.y+1,z:b.z},
          {cause:'vehicle',damage:Math.round(abs(v.speed)*6),weapon:0,dx:-s*sign,dy:0,dz:-c*sign,nx:s*sign,ny:0,nz:c*sign})
      }
    }
  }

  actor(a,input,dt){
    const g=this.g,z=g.zone
    if(a.flight){this.fly(a,input,dt);return true}
    if((a.x-z.x)**2+(a.z-z.z)**2>=z.r*z.r){
      a.zoneClock+=dt
      if(a.zoneClock>=1){
        a.zoneClock-=1
        g.emit('zone',a,undefined,{damage:z.damage})
        g.wound(a,a,'body',{x:a.x,y:a.y+1,z:a.z},{weapon:0,damage:z.damage,cause:'zone',
          nx:0,ny:1,nz:0,dx:0,dy:-1,dz:0})
        if(!a.alive)return true
      }
    }else a.zoneClock=0
    if(a.vehicle){
      let controls=input
      if(a!==g.player){
        const v=a.vehicle
        let delta=turn(bearing(v,{x:z.nextX,z:z.nextZ})-v.yaw)
        const ahead=clamp(4+v.speed*.46,4,13)
        for(const offset of [0,.62,-.62,1.08,-1.08]){
          const head=v.yaw+offset
          const x=v.x-sin(head)*ahead,zz=v.z-cos(head)*ahead
          const midX=(x+v.x)*.5,midZ=(zz+v.z)*.5
          if(clear(g,x,g.map.ground(x,zz),zz,1.3)&&
             clear(g,midX,g.map.ground(midX,midZ),midZ,1.3)){
            if(offset)delta=offset
            break
          }
        }
        controls={forward:abs(delta)>.52?.4:1,right:clamp(-delta*1.8,-1,1)}
        if(dist(v,{x:z.nextX,z:z.nextZ})<z.nextR*.87 || g.elapsed>a.exitTime&&v.speed<.6)
          this.exit(a)
      }
      if(a.vehicle)this.drive(a.vehicle,controls,dt)
      return true
    }
    g.loot.tick(a,dt)
    return false
  }

  // Steering probes only visit the nearby obstacle bucket. Reuse an evasion
  // side until the obstruction is passed to avoid flicker at corners.
  steer(a,yaw,onPath=false){
    // Cars are mobile, so the static navigation raster never marks their
    // positions. Sweep in each nearby car's rotating coordinate frame.
    let cars
    for(const v of this.g.vehicles){
      const x=a.x-v.x,z=a.z-v.z
      if(x*x+z*z>30||abs(v.y-a.y)>2)continue
      const c=cos(v.yaw),s=sin(v.yaw)
      if(!cars)cars=[]
      cars.push({x:c*x-s*z,z:s*x+c*z,c,s})
    }
    const boxes=this.g.nearby(a.x,a.z)
    if(!cars&&(onPath||!boxes.length))return yaw
    for(const angle of [0,.49,-.49,.98,-.98,1.43,-1.43,1.88,-1.88,2.38,-2.38,PI]){
      const test=yaw+angle*a.avoid
      const dx=-sin(test),dz=-cos(test)
      let clear=true
      for(const b of boxes){
        if(b.h<a.y+.23||b.low>a.y+1.79)continue
        const reach=rayBox(a.x,a.y+.6,a.z,dx,0,dz,
          b.x0-.30,b.x1+.30,a.y-1,a.y+2,b.z0-.30,b.z1+.30)
        if(reach<(angle===0?2.45:1.75)){clear=false;break}
      }
      if(clear&&cars){
        for(const v of cars){
          const reach=rayBox(v.x,1,v.z,v.c*dx-v.s*dz,0,v.s*dx+v.c*dz,
            -1.24,1.24,0,2,-2.46,2.46)
          if(reach<(angle===0?2.45:1.75)){clear=false;break}
        }
      }
      if(clear)return test
    }
    return yaw+PI
  }

  // Hint the route towards good terrain and avoid sending everyone to a
  // single point in the centre. On the last circles, favour the inner edge.
  rotate(a,center,radius){
    const g=this.g
    let chosen=center,high=-Infinity
    for(let i=0;i<7;i++){
      const p=point(center,rnd(-PI,PI),radius*rnd(.15,.78))
      const y=g.map.ground(p.x,p.z)
      if(y<.25||!g.nav.canStand(p))continue
      let score=y*.38-dist(a,p)*.047
      for(const b of g.nearby(p.x,p.z)){
        if(b.h-y<1.5||b.low>y+1.73)continue
        const d=max(b.x0-p.x,p.x-b.x1,b.z0-p.z,p.z-b.z1)
        if(d<10){score+=5;break}
      }
      if(score>high){chosen=p;high=score}
    }
    return chosen
  }

  search(a){
    const g=this.g,z=g.zone
    const visible=g.perceive(a,125)
    const last=a.memory&&a.forget>g.elapsed?a.memory:null
    const gap=visible?dist(a,visible):Infinity
    const center={x:z.nextX,z:z.nextZ},d=dist(a,center)
    const urgent=dist(a,z)>z.r-11||(d>z.nextR&&(z.shrinking||
      d-z.nextR>(z.time+z.shrink)*3.2))
    g.chooseGun(a,visible)
    const dry=!a.ammo&&!a.reserve
    const low=a.bag.slots.length<2||!a.bag.vest||!a.bag.helmet||a.hp<68&&!a.bag.med
    const cover=!urgent&&g.shelter(a,visible||last)
    const lostCar=a.goal?.driver||a.goal?.hp===0
    const reached=a.goal&&(dist(a,a.goal)<1.09||a.goal.items&&!a.goal.items.length)
    if(!a.goal||lostCar||reached||g.elapsed>=a.plan||urgent&&!a.evading||a.zonePlan!==z.phase){
      a.zonePlan=z.phase
      a.evading=urgent||d>z.nextR-10&&g.elapsed>83
      const seekLoot=!urgent&&(g.elapsed<108||dry||low)
      a.plan=g.elapsed+rnd(4.5,6.6)
      a.goal=seekLoot?g.loot.target(a,dry?109:g.elapsed<108?69:39):null
      if(a.evading&&!visible&&d-z.nextR>162&&!(a.driveAgain>g.elapsed)){
        let closest=62
        for(const v of g.vehicles){
          const gap=dist(a,v)
          if(v.hp>v.maxHp*.27&&!v.driver&&gap<closest){closest=gap;a.goal=v}
        }
      }
      if(!a.goal){
        if(a.evading)a.goal=this.rotate(a,center,z.nextR)
        else if(last&&!visible&&!dry&&a.hp>50&&dist(a,last)<52&&g.nav.canStand(last))a.goal=last
        else if(g.elapsed<90)a.goal=point(a.drop,rnd(-PI,PI),rnd(13,49))
        else if(z.nextR<130)a.goal=this.rotate(a,center,z.nextR)
        else a.goal=point(a,rnd(-PI,PI),rnd(12,min(90,z.r+5)))
      }
      a.path=g.nav.route(a,a.goal)
    }
    if(a.goal.driver===null&&!visible&&this.enter(a)){
      a.exitTime=g.elapsed+4
      return
    }
    while(a.path.length&&dist(a,a.path[0])<1.22)a.path.shift()
    if(!a.path.length&&dist(a,a.goal)>3.5)a.path=g.nav.route(a,a.goal)
    if(cover){
      const reach=dist(a,cover)
      a.steer=bearing(a,cover)
      a.desiredSpeed=reach<.25?0:min(4.9,reach*4.1)
      return
    }
    let heading=bearing(a,a.path[0]||a.goal),speed=a.evading?7.2:4.55
    const combat=visible&&!urgent&&!dry&&(a.weapon!==0||gap<15)
    if(combat){
      if(a.shift<=0){a.side=-a.side;a.shift=rnd(.52,1.29)}
      const marksman=a.weapon===2||a.weapon===8
      const optimal=weapons[a.weapon].pellets?7:marksman?83:a.weapon===7?22:38
      const withdraw=a.reload||a.healing||gap<(marksman?13:a.weapon===9?16:3.5)
      const closing=gap>optimal
      heading=bearing(a,visible)+a.side*(withdraw?2.57:closing?.49:1.49)
      speed=withdraw?3.7:closing?4.7:marksman?1.16:1.9
    }
    a.steer=this.steer(a,heading,!combat&&a.path.length&&a.speed>.22)
    a.desiredSpeed=speed
  }

  bot(a,dt){
    const g=this.g
    a.shift-=dt;a.think-=dt
    if(a.think<=0||a.target&&!a.target.alive){
      this.search(a)
      a.think=rnd(.145,.26)
    }
    const target=a.target,weapon=weapons[a.weapon]
    if(!a.healing&&!a.reload&&(!a.ammo||!target&&a.ammo<weapon.mag*.44))g.reload(a)
    const speed=a.healing?min(1.45,a.desiredSpeed):a.desiredSpeed
    const cmd={vx:-sin(a.steer)*speed,vz:-cos(a.steer)*speed}
    a.sprint=a.sprinting=speed>5
    const sound=!target&&a.memory&&a.forget>g.elapsed
    const point=target?g.aimPoint(a,target):null
    const desired=target?bearing(a,point):sound?bearing(a,a.memory):a.steer
    const angle=turn(desired-a.yaw)
    a.yaw+=clamp(angle,-dt*5.2,dt*5.2)
    if(target){
      const d=max(1,dist(a,target))
      const pitch=atan2(point.y-a.y-1.6,d)
      a.pitch+=clamp(pitch-a.pitch,-dt*3,dt*3)
      a.reaction-=dt
      if(abs(angle)<.065&&abs(a.pitch-pitch)<.06&&(!a.reload||weapon.tube)&&a.ammo&&a.reaction<=0&&a.cooldown<=1e-7&&
         !a.vehicle&&!a.sprint&&(!a.healing||d<8)&&!g.wall({x:a.x,y:a.y+1.6,z:a.z},point)){
        if(!a.burst)a.burst=weapon.pellets?min(2,a.ammo):weapon.rpm<250?1:Math.floor(rnd(2,d>45?4:5))
        const scatter=a.bias+([2,8].includes(a.weapon)?.014:.022)*d+.028*target.speed
        cmd.aim=true
        cmd.errorX=atan2(rnd(-scatter,scatter),d)
        cmd.errorY=atan2(rnd(-.64,.64)*scatter,d)
        cmd.fire=true
        if(!--a.burst)a.reaction=rnd(.58,1.34)
      }
    }else a.pitch*=exp(-dt*5)
    return cmd
  }
}

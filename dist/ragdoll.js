// A position-based skeleton in metres. The solver only owns rendering state.
// It starts from the current animated mesh transforms (including mirrors),
// never changes gameplay coordinates, and is discarded with that rig's life.
import {Vector3 as V, Matrix4, Quaternion as Q} from './lib/three.module.min.js'

const {abs,min,max,sqrt}=Math
const up=new V(0,1,0),down=new V(0,-1,0),tip=new V(0,0,-1)
const thigh=new V(0,-.377,-.02).normalize(),shin=new V(.005,-.34,.028).normalize()
const basis=new Matrix4(),inv=new Q(),turn=new Q(),frame=new Q()
const x=new V(),y=new V(),z=new V(),d=new V(),u=new V(),tmp=new V(),goal=new V()
const fixed=1/90
const clamp=(n,a,b)=>min(b,max(a,n))

// Each point owns its velocity, inverse mass, support radius and contact
// normal. Non-penetration is solved together with the joints, including the
// bottom and sides of elevated decks and the individual treads of stairs.
function surface(p,boxes){
  const r=p.radius,q=p.at,n=p.normal
  if(q.y<p.floor+r){
    q.y=p.floor+r
    n.set(0,1,0)
  }
  for(const b of boxes){
    if(q.y-r>=b.h||q.y+r<=b.low||q.x-r>=b.x1||q.x+r<=b.x0||q.z-r>=b.z1||q.z+r<=b.z0)continue
    const dx=q.x-clamp(q.x,b.x0,b.x1),dy=q.y-clamp(q.y,b.low,b.h),dz=q.z-clamp(q.z,b.z0,b.z1)
    const dist=dx*dx+dy*dy+dz*dz
    if(dist>=r*r)continue
    if(dist>1e-10){
      const length=sqrt(dist)
      n.set(dx,dy,dz).multiplyScalar(1/length)
      q.addScaledVector(n,r-length)
    }else{
      // A fast impact can enter a thin panel during one substep. Resolve
      // to the face the point crossed, not the far side of the panel.
      const o=p.prev
      const m=min(q.y-b.low,b.h-q.y,q.x-b.x0,b.x1-q.x,q.z-b.z0,b.z1-q.z)
      if(o.y>=b.h){q.y=b.h+r;n.set(0,1,0)}
      else if(o.x<=b.x0){q.x=b.x0-r;n.set(-1,0,0)}
      else if(o.x>=b.x1){q.x=b.x1+r;n.set(1,0,0)}
      else if(o.z<=b.z0){q.z=b.z0-r;n.set(0,0,-1)}
      else if(o.z>=b.z1){q.z=b.z1+r;n.set(0,0,1)}
      else if(o.y<=b.low||m===q.y-b.low){q.y=b.low-r;n.set(0,-1,0)}
      else if(m===b.h-q.y){q.y=b.h+r;n.set(0,1,0)}
      else if(m===q.x-b.x0){q.x=b.x0-r;n.set(-1,0,0)}
      else if(m===b.x1-q.x){q.x=b.x1+r;n.set(1,0,0)}
      else if(m===q.z-b.z0){q.z=b.z0-r;n.set(0,0,-1)}
      else {q.z=b.z1+r;n.set(0,0,1)}
    }
  }
}

function separate(a,b,low,high=low,strength=1){
  d.subVectors(b.at,a.at)
  const len=d.length()
  if(len<.00001||len>=low&&len<=high)return
  const correction=(len-clamp(len,low,high))*strength/(len*(a.w+b.w))
  a.at.addScaledVector(d,correction*a.w)
  b.at.addScaledVector(d,-correction*b.w)
}

function axes(r){
  x.subVectors(r.right.at,r.left.at).normalize()
  y.subVectors(r.chest.at,r.pelvis.at)
  z.crossVectors(x,y).normalize()
  y.crossVectors(z,x).normalize()
}

// Keep knees bending forward and elbows clear of the chest. Limits and
// stops are expressed in the moving trunk frame, never in world axes.
function solveChain(c,r){
  const {root:a,middle:b,end:e,side,arm}=c
  const len=arm?.299:.3775,len2=arm?.293:.341
  separate(a,b,len)
  separate(b,e,len2)
  separate(a,e,arm?.177:.198,len+len2-.005)
  d.subVectors(b.at,a.at)
  const lateral=side*d.dot(x)
  if(lateral<-.065)b.at.addScaledVector(x,side*(-.065-lateral)*.78)
  const lift=d.dot(y)
  if(!arm){
    if(lift>.076)b.at.addScaledVector(y,(.076-lift)*.5)
    // Knee must not swing further backwards than a straight leg.
    u.subVectors(e.at,a.at).normalize()
    tmp.copy(z).addScaledVector(x,-.29*side)
    tmp.addScaledVector(u,-tmp.dot(u)).normalize()
    const reverse=d.dot(tmp)
    if(reverse>-.026){
      const bend=(reverse+.026)*.44
      b.at.addScaledVector(tmp,-bend)
      a.at.addScaledVector(tmp,.21*bend)
      e.at.addScaledVector(tmp,.79*bend)
    }
    separate(e,c.toe,.153)
    separate(b,c.toe,.28,.456)
    separate(r.pelvis,b,.26,Infinity)
  }else{
    separate(b,r.chest,.255,Infinity)
    separate(e,r.chest,.237,Infinity)
    separate(e,r.pelvis,.223,Infinity)
    if(r.head)separate(e,r.head,.211,Infinity)
  }
}

function step(g,r,h){
  const center=r.pelvis.at
  const near=r.boxes
  near.length=0
  for(const b of g.nearby(center.x,center.z)){
    if(b.h>center.y-2&&b.low<center.y+2&&b.x0<center.x+2&&b.x1>center.x-2&&
      b.z0<center.z+2&&b.z1>center.z-2)near.push(b)
  }
  let initial=0
  for(const p of r.points){
    p.prev.copy(p.at)
    p.normal.setScalar(0)
    p.v.y-=9.81*h
    // Sweep fast parachute drops with shorter steps before the contact.
    p.v.multiplyScalar(1-h*.184)
    initial+=p.v.lengthSq()/p.w
    p.at.addScaledVector(p.v,h)
    // In Siege even the entry level is actual slab geometry. An artificial
    // zero-height floor would catch falling bodies above the cellar.
    p.floor=g.map?.minY??max(0,g.map?.ground?.(p.at.x,p.at.z)||0)
    surface(p,near)
  }
  for(let pass=0;pass<6;pass++){
    for(const rod of r.rods)separate(rod.a,rod.b,rod.len)
    axes(r)
    if(r.head){
      separate(r.chest,r.head,.248)
      separate(r.pelvis,r.head,.745,.811)
      // Limit neck twist while allowing the head to roll on contact.
      d.subVectors(r.head.at,r.chest.at)
      const rear=d.dot(z)
      if(rear>.105)r.head.at.addScaledVector(z,.105-rear)
    }
    for(const c of r.limbs)solveChain(c,r)
    if(r.legs.length===2){
      const [l,h]=r.legs
      separate(l.middle,h.middle,.194,Infinity)
      separate(l.end,h.end,.158,Infinity)
    }
    for(const p of r.points)surface(p,near)
  }
  let energy=0,final=0
  for(const p of r.points){
    const n=p.normal
    const incoming=p.v.dot(n)
    p.v.subVectors(p.at,p.prev).divideScalar(h)
    if(n.lengthSq()>.001){
      // Static friction at low speed; soft restitution on harder impacts.
      p.v.addScaledVector(n,-p.v.dot(n))
      const slip=p.v.length()
      p.v.multiplyScalar(max(0,1-(.12+max(0,-incoming)*.41)/(slip+.0001)))
      if(incoming< -1.5)p.v.addScaledVector(n,-incoming*(p.gun?.21:.09))
    }
    // Spawning with a hand inside cover must not create artificial energy.
    p.v.clampLength(0,r.age<.055?max(3.51,r.initialSpeed):r.terminal)
    energy=max(energy,p.v.lengthSq())
    final+=p.v.lengthSq()/p.w
  }
  // Projecting a deeply bent initial pose or wedged arm out of geometry
  // should never inject kinetic energy into the rest of the skeleton.
  if(final>initial){
    for(const p of r.points)p.v.multiplyScalar(sqrt(initial/final))
    energy*=initial/final
  }
  r.age+=h
  r.quiet=energy<.0144?r.quiet+h:0
  if(r.quiet>.235&&r.age>.54)r.rest=true
  // A wrist pinned between a wall and the hip can keep producing opposing
  // constraint impulses long after the supported trunk has stopped moving.
  if(r.age>3.7){
    if(!r.anchor||r.anchor.distanceToSquared(r.pelvis.at)>.0004||r.headAnchor.distanceToSquared(r.chest.at)>.0004){
      r.anchor=r.pelvis.at.clone()
      r.headAnchor=r.chest.at.clone()
      r.pinnedAt=r.age
    }else if(r.age-r.pinnedAt>.61&&abs(r.pelvis.v.y)<.25&&abs(r.chest.v.y)<.25)r.rest=true
  }
}

export function releaseRig(rig){
  const {body,limbs,actor:a,weapon}=rig
  rig.base.updateWorldMatrix(true,true)
  const r={points:[],rods:[],limbs:[],legs:[],boxes:[],age:0,quiet:0,rest:false,clock:0,
    revision:rig.game.map?.revision,initialSpeed:abs(a.vy||0),terminal:max(11,abs(a.vy||0)+1)}
  function add(node,radius,w,X=0,Y=0,Z=0){
    const at=node.localToWorld(new V(X,Y,Z))
    const p={at,prev:at.clone(),v:new V(),normal:new V(),floor:0,radius,w}
    r.points.push(p)
    return p
  }
  function brace(points){
    for(let i=0;i<points.length;i++)for(let j=0;j<i;j++){
      const a=points[i],b=points[j]
      r.rods.push({a,b,len:a.at.distanceTo(b.at)})
    }
  }
  // The asymmetric tetrahedra form a rigid core with real roll inertia.
  r.pelvis=add(body,.158,.396)
  r.chest=add(body,.185,.451,0,.556,0)
  r.left=add(body,.118,.601,-.231,.556,0)
  r.right=add(body,.118,.601,.231,.556,0)
  add(body,.135,.55,0,.291,.098)
  const hips=[-1,1].map(s=>add(body,.117,.55,.135*s,0,0))
  brace(r.points)
  if(rig.head.visible)r.head=add(rig.head,.152,.92,0,.155,-.028)
  for(const side of [-1,1]){
    const key=side===1?'r':'l'
    if(limbs[key+'l'].visible){
      const c={side,arm:false,root:hips[+(side>0)],middle:add(limbs[key+'k'],.101,.911),
        end:add(limbs[key+'t'],.087,1.42),toe:add(limbs[key+'t'],.064,1.77,0,-.04,-.148)}
      r.limbs.push(c)
      r.legs.push(c)
    }
    if(limbs[key+'a'].visible){
      const fore=limbs[key+'f']
      r.limbs.push({side,arm:true,root:side>0?r.right:r.left,middle:add(fore,.081,1.12),
        end:add(fore,.069,1.44,0,-.293,0)})
    }
  }
  if(weapon.visible){
    const short=[0,6].includes(a.weapon)
    // Sample the actual GLB length so the barrel and stock can span
    // separate stair treads. Brace both ends to the sight and lower grip.
    const geometry=weapon.geometry
    if(!geometry.boundingBox)geometry.computeBoundingBox()
    const box=geometry.boundingBox
    const cradle=clamp((box.max.x-box.min.x)*.47,.034,.075)
    const grip=add(weapon,cradle,1)
    const muzzle=add(weapon,.033,1,0,.047,box.min.z+.022)
    const heel=add(weapon,.034,1,0,box.min.y+.016,.014)
    const stock=add(weapon,cradle,1,0,.037,box.max.z-.031)
    const sight=add(weapon,.036,1,0,box.max.y-.027,short?-.034:-.133)
    const supports=[grip,muzzle,heel,stock,sight]
    if(!short){
      supports.push(add(weapon,cradle,1,0,.055,box.min.z*.51))
      supports.push(add(weapon,.045,1,0,-.1,-.13))
    }
    for(const p of supports)p.gun=true
    brace(supports)
    r.gun={grip,muzzle,heel,q:weapon.getWorldQuaternion(new Q())}
    gunFrame(r.gun)
    r.gun.q.premultiply(frame.invert())
  }
  const hit=rig.hitVector?.lengthSq()>.001?rig.hitVector:new V(0,0,1).applyQuaternion(rig.base.quaternion)
  axes(r)
  for(const p of r.points){
    const weight=rig.hitPoint?max(0,1-p.at.distanceTo(rig.hitPoint)/.76):0
    const lever=clamp(tmp.subVectors(p.at,r.pelvis.at).dot(y),-.81,.85)
    const speed=(rig.blast?2.11:.38)+lever*.98+weight*(rig.impulse||.7)*1.34
    p.v.copy(rig.momentum).multiplyScalar(4.3)
    p.v.addScaledVector(hit,speed)
    p.v.addScaledVector(x,rig.fallSide*lever*.56)
    p.v.y+=(a.vy||0)+(rig.blast?2.21:.09)
    if(p.gun)p.v.addScaledVector(x,a.lost.ra?-1.72:1.72).addScaledVector(z,-.62)
  }
  // Initiate knee buckling even for a perfectly balanced standing pose.
  for(const c of r.limbs){
    c.middle.v.addScaledVector(z,c.arm?.41:-1.34)
    c.end.v.addScaledVector(x,c.side*(c.arm?1.47:.37))
    if(c.toe)c.toe.v.addScaledVector(z,.58)
  }
  return r
}
function gunFrame({muzzle,heel,grip}){
  z.subVectors(grip.at,muzzle.at).normalize()
  y.subVectors(grip.at,heel.at)
  x.crossVectors(y,z).normalize()
  y.crossVectors(z,x).normalize()
  frame.setFromRotationMatrix(basis.makeBasis(x,y,z)).normalize()
}

function pose(r,rig,g){
  const {base,body,limbs,head,weapon,shadow}=rig
  const origin=r.pelvis.at
  axes(r)
  frame.setFromRotationMatrix(basis.makeBasis(x,y,z)).normalize()
  inv.copy(frame).invert()
  base.position.copy(origin)
  base.quaternion.identity()
  body.position.setScalar(0)
  body.quaternion.copy(frame)
  if(r.head){
    head.position.set(0,.654,-.018)
    d.subVectors(r.head.at,origin).applyQuaternion(inv).sub(head.position).normalize()
    head.quaternion.setFromUnitVectors(up,d)
    head.rotateY(.49*rig.fallSide)
  }
  for(const c of r.limbs){
    const key=c.side===1?'r':'l'
    const a=limbs[key+(c.arm?'a':'l')],b=limbs[key+(c.arm?'f':'k')]
    a.position.set((c.arm?.231:.135)*c.side,c.arm?.556:0,0)
    a.scale.set(c.side,1,1)
    b.scale.setScalar(1)
    d.subVectors(c.middle.at,c.root.at).applyQuaternion(inv).normalize()
    a.quaternion.setFromUnitVectors(c.arm?down:thigh,d)
    d.subVectors(c.end.at,c.middle.at).applyQuaternion(inv)
    d.applyQuaternion(turn.copy(a.quaternion).invert()).normalize()
    d.x*=c.side
    b.quaternion.setFromUnitVectors(c.arm?down:shin,d)
    if(c.arm){
      limbs[key+'h'].rotation.set(-.063,.2,.077*c.side)
    }else{
      const foot=limbs[key+'t']
      d.subVectors(c.toe.at,c.end.at).applyQuaternion(inv)
      d.applyQuaternion(turn.copy(a.quaternion).invert())
      d.x*=c.side
      d.applyQuaternion(turn.copy(b.quaternion).invert()).normalize()
      foot.matrixAutoUpdate=true
      foot.position.set(.005,-.34,.028)
      foot.scale.setScalar(1)
      foot.quaternion.setFromUnitVectors(tip,d)
    }
  }
  if(r.gun){
    gunFrame(r.gun)
    weapon.position.subVectors(r.gun.grip.at,origin).applyQuaternion(inv)
    weapon.quaternion.multiplyQuaternions(inv,frame).multiply(r.gun.q)
  }
  const floor=g.ground(origin.x,origin.z,origin.y+.05)
  shadow.position.set(0,.015+floor-origin.y,0)
  shadow.visible=origin.y-floor<1
  shadow.scale.set(1.12,1,1.49)
  shadow.rotation.set(0,Math.atan2(r.chest.at.x-origin.x,r.chest.at.z-origin.z),0)
  rig.airDrop=(rig.actor.y||0)-origin.y
}

export function updateRig(g,rig,dt){
  const r=rig.physics
  if(r.revision!==g.map?.revision){
    r.revision=g.map?.revision
    r.anchor=null
    r.rest=false
    r.quiet=0
  }
  r.clock+=min(.125,dt)
  while(r.clock>=fixed-.0000001&&!r.rest){
    // One substep travels at most the thickness of a reinforced deck.
    const slices=max(1,Math.ceil(abs(r.pelvis.v.y)*fixed/.101))
    for(let j=0;j<slices;j++)step(g,r,fixed/slices)
    r.clock-=fixed
  }
  if(r.rest){r.clock=0;for(const p of r.points)p.v.setScalar(0)}
  pose(r,rig,g)
  return r.rest
}

// A later blast can lift or roll a settled body, including its dropped
// weapon. Walls and any remaining sections of a broken deck block the wave.
export function shockRig(g,r,e){
  const radius=e.radius|| (e.type==='device'?2.84:6.25)
  const center=tmp.set(e.x,e.y??.1,e.z)
  if(r.pelvis.at.distanceToSquared(center)>(radius+1.32)**2)return false
  let touched=false
  for(const p of r.points){
    d.subVectors(p.at,center)
    const range=d.length()
    if(range>radius||g.wall?.(center,p.at,.97))continue
    const speed=(1-range/radius)**2*(p.gun?6.66:4.38)
    d.y+=.51
    p.v.addScaledVector(d.normalize(),speed)
    touched=true
  }
  if(touched){r.rest=false;r.quiet=0;r.anchor=null}
  return touched
}

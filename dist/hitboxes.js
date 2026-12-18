import {proneFit} from './prone.js'
export {bindStances} from './prone.js'
import {hip,leanAngle} from './lean.js'
// Axis-aligned boxes in each actor's local space, with Three.js forward along -Z.
// Values are centers and half extents in meters. The nearest enabled region takes all damage.
const body = [
  ['head', 0,1.655,-.04, .155,.165,.155],
  ['body', 0,1.15,    0,  .23,.34,.15],
  ['la',-.33,1.15,-.06,.10,.33,.15],
  ['ra', .33,1.15,-.06,.10,.33,.15],
  ['ll',-.135,.405,  0,.118,.405,.13],
  ['rl', .135,.405,  0,.118,.405,.13]
]

// Pivot at the head in plan view so a player going down behind cover
// keeps the same shooting lane. Separate upper and lower leg slabs trace
// bent knees, leaving the open space between the grounded shins hittable.
const kneeling=[
  ['head',0,1.092,-.057,.151,.163,.156],
  ['body',0,.653,.069,.225,.294,.192],
  ['la',-.31,.696,-.149,.108,.206,.201],
  ['ra', .31,.685,-.091,.108,.206,.197],
  ['ll',-.164,.334,-.012,.121,.143,.231],
  ['ll',-.197,.173,-.197,.102,.17,.149],
  ['rl',.174,.267,.047,.12,.174,.19],
  ['rl',.204,.126,.167,.109,.123,.242]
]
const prone=[
  ['head',0,.436,-.029,.147,.155,.162],
  ['body',0,.265,.422,.217,.182,.316],
  ['la',-.281,.196,.012,.112,.15,.255],
  ['ra', .285,.196,.084,.112,.15,.229],
  ['ll',-.186,.164,1.09,.125,.16,.416],
  ['rl', .186,.164,1.09,.125,.16,.416]
]
const climbing=[
  ['head',0,1.591,0,.155,.168,.156],
  ['body',0,1.116,-.094,.223,.34,.192],
  ['la',-.304,1.175,-.237,.111,.222,.214],
  ['ra', .304,1.176,-.194,.111,.222,.205],
  ['ll',-.167,.729,-.406,.132,.19,.268],
  ['rl', .167,.729,-.406,.132,.19,.268],
  ['ll',-.216,.507,-.593,.125,.205,.153],
  ['rl', .216,.507,-.593,.125,.205,.153]
]

export function rayBox(x,y,z,dx,dy,dz,x0,x1,y0,y1,z0,z1) {
  // Intersection of three intervals, one per slab. Work for rays starting inside, too.
  dx ||= 1e-12
  dy ||= 1e-12
  dz ||= 1e-12
  const xa=(x0-x)/dx, xb=(x1-x)/dx
  const ya=(y0-y)/dy, yb=(y1-y)/dy
  const za=(z0-z)/dz, zb=(z1-z)/dz
  const entry=Math.max(0,Math.min(xa,xb),Math.min(ya,yb),Math.min(za,zb))
  const exit=Math.min(Math.max(xa,xb),Math.max(ya,yb),Math.max(za,zb))
  return exit >= entry ? entry : Infinity
}

export function rayBody(origin, dir, actor, limit) {
  const x = origin.x - actor.x, y = origin.y - (actor.y || 0), z = origin.z - actor.z
  const s = Math.sin(actor.yaw), c = Math.cos(actor.yaw)
  const ox = c*x - s*z, oz = s*x + c*z
  const dx = c*dir.x - s*dir.z, dz = s*dir.x + c*dir.z
  let nearest = null
  const fit=proneFit(actor)
  const zones=actor.rope?climbing:actor.stance==='prone'?prone:actor.stance==='crouch'?kneeling:body
  // Rotate the ray back into upright torso space. The two foot slabs
  // stay in the original coordinate frame, anchored behind the corner.
  const tilt=actor.lean||0,pivot=hip(actor)
  const cos=Math.cos(tilt*leanAngle),sin=Math.sin(tilt*leanAngle)
  const tx=ox-.033*tilt,ty=y-pivot
  for (const [zone,cx,cy,cz,rx,ry,rz] of zones) {
    if (actor.lost[zone]||fit&&(zone==='body'||zone[1]==='l'||fit.angle&&zone[1]==='a')) continue
    // Rappel boots always brace against the wall while the upper body aims.
    let lx=ox,ly=y,lz=oz,vx=dx,vy=dir.y,vz=dz
    if(tilt&&zone[1]!=='l'){
      lx=cos*tx-sin*ty
      ly=sin*tx+cos*ty+pivot
      vx=cos*dx-sin*dir.y
      vy=sin*dx+cos*dir.y
    }
    if(actor.rope&&zone[1]==='l'){
      const {nx,nz}=actor.rope
      lx=nz*x-nx*z
      lz=nx*x+nz*z
      vx=nz*dir.x-nx*dir.z
      vz=nx*dir.x+nz*dir.z
    }
    const time = rayBox(lx,ly,lz,vx,vy,vz,cx-rx,cx+rx,cy-ry,cy+ry,cz-rz,cz+rz)
    if (time < limit) {
      nearest={zone,time}
      limit=time
    }
  }
  if(fit){
    // Keep the aiming head facing forward as the torso pivots.
    const s=Math.sin(fit.angle),c=Math.cos(fit.angle)
    for(const [zone,cx,cy,cz,rx,ry,rz] of fit.slabs){
      if(actor.lost[zone])continue
      const t=rayBox(c*ox-s*oz,y,s*ox+c*oz,c*dx-s*dz,dir.y,s*dx+c*dz,cx-rx,cx+rx,cy-ry,cy+ry,cz-rz,cz+rz)
      if(t<limit){nearest={zone,time:t};limit=t}
    }
  }
  return nearest
}

// The server's ray tests and the render skeleton use the same pose. Keep
// spatial queries out of the network state, keyed to this round's actors.
const contexts=new WeakMap()
export function bindStances(g){
  for(const a of g.actors)contexts.set(a,{g})
}
const {min,max,sin,cos,hypot}=Math
const clamp=(v,a,b)=>min(max(v,a),b)

// Sweep parallel rays around the spine. With a wall directly behind the
// eyes, fan the hips sideways until there's room to tuck the boots in.
function space(a,boxes,theta,side=0,pad=.221){
  const x=sin(theta),z=cos(theta)
  const ox=a.x+side*z,oz=a.z-side*x
  let reach=1.62
  for(const b of boxes){
    const x0=(b.x0-pad-ox)/(x||1e-12),x1=(b.x1+pad-ox)/(x||1e-12)
    const z0=(b.z0-pad-oz)/(z||1e-12),z1=(b.z1+pad-oz)/(z||1e-12)
    const enter=max(0,min(x0,x1),min(z0,z1))
    if(enter<reach&&enter<=min(max(x0,x1),max(z0,z1)))reach=enter
  }
  return reach
}
function leg(a,boxes,s,angle,slabs){
  const reach=space(a,boxes,angle,s*.191,.109)
  const f=clamp((1.537-reach)/.62,0,1)
  const high=space(a,boxes,angle,s*.431,.098)<1.045
  const ankle=[s*(.217-.065*f),.165+(high?.266:.092)*f,max(.812,min(1.405-(s>0?.065:0),reach-.073))]
  // Two rigid segments. The outside knee can swing laterally, or rise up
  // when its side is also against a wall.
  const hip=[s*.135,.203,.692]
  const v=ankle.map((n,i)=>n-hip[i])
  const len=hypot(...v),u=v.map(n=>n/len)
  const outward=high?[s*.117,.87,-.3]:[s,.064,0]
  const dot=outward.reduce((sum,n,i)=>sum+n*u[i],0)
  const pole=outward.map((n,i)=>n-dot*u[i])
  const mid=.5*len+.013/len
  const height=Math.sqrt(max(0,.3775**2-mid*mid))/max(.001,hypot(...pole))
  const knee=hip.map((n,i)=>n+mid*u[i]+height*pole[i])
  const zone=s<0?'ll':'rl'
  for(const [start,end] of [[hip,knee],[knee,ankle]]){
    for(let j=0;j<3;j++){
      const c=start.map((n,i)=>n+(end[i]-n)*(j+.5)/3)
      slabs.push([zone,...c,.114,.115,.111])
    }
  }
  return {ankle,knee,f}
}
export function proneFit(a){
  const state=contexts.get(a)
  if(!state||a.stance!=='prone'||a.rope)return null
  const {g}=state
  if(!g.nearby)return null
  const revision=g.map?.revision
  if(state.x===a.x&&state.z===a.z&&state.y===a.y&&state.yaw===a.yaw&&state.revision===revision)return state.pose
  Object.assign(state,{x:a.x,z:a.z,y:a.y,yaw:a.yaw,revision,pose:null})
  const y=a.y||0
  const boxes=g.nearby(a.x,a.z).filter(b=>b.h>y+.127&&b.low<y+.378&&
    b.x0<a.x+1.96&&b.x1>a.x-1.96&&b.z0<a.z+1.96&&b.z1>a.z-1.96)
  if(!boxes.length)return null
  let angle=0,clear=space(a,boxes,a.yaw)
  if(clear>=1.54&&space(a,boxes,a.yaw,0,.31)>=1.46)return null
  if(clear<.99){
    const preferred=clamp(.99+(.99-clear)*.77,.99,1.23)
    const stride=Math.PI/16
    for(let turn=1;turn<=16;turn++){
      const pos=space(a,boxes,a.yaw+stride*turn),neg=space(a,boxes,a.yaw-stride*turn)
      if(max(pos,neg)>clear){
        angle=stride*turn*(pos>=neg?1:-1)
        clear=max(pos,neg)
      }
      if(clear>preferred)break
    }
    // Interpolate the last step to avoid a ratcheting turn along cover.
    if(clear>preferred){
      let lo=angle-Math.sign(angle)*stride,hi=angle
      for(let j=0;j<6;j++){
        const test=(lo+hi)*.5
        if(space(a,boxes,a.yaw+test)>preferred)hi=test
        else lo=test
      }
      angle=hi
    }
  }
  const slabs=[['body',0,.265,.421,.217,.182,.312]]
  const left=leg(a,boxes,-1,a.yaw+angle,slabs),right=leg(a,boxes,1,a.yaw+angle,slabs)
  // Shoulders swing with the rib cage, hands stay forward around the
  // weapon. Sample the reach in torso space so a vacated shoulder no
  // longer intercepts a shot and the elbow becomes exposed on the turn.
  if(angle){
    const c=cos(angle),s=sin(angle)
    for(const side of [-1,1]){
      const left=side<0,name=left?'la':'ra'
      const sx=left?-.221:.257,sz=left?.123:.151
      const near=s*side>0
      const hx=left?.052:.177,hz=left?-.351:-.253
      const ex=sx*c+sz*s+(near?side*.119:0)
      const ez=sz*c-sx*s-.153*(near?1:.7)
      for(const [x,z] of [[sx*c+sz*s,sz*c-sx*s],[ex,ez],[(ex+hx)*.5,(ez+hz)*.5],[hx,hz]]){
        slabs.push([name,c*x-s*z,.198,s*x+c*z,.109,.131,.108])
      }
    }
  }
  state.pose={angle,slabs,left,right}
  return state.pose
}

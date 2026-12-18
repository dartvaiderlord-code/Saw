import * as T from './lib/three.module.min.js'

// Airframe and road vehicles use metres. -Z is forward, +X is starboard.
// Batch the painted shell, trim, rivets, and all moving parts separately.
// Paint properties are per vertex, with no material groups or texture loads.
const {sin,cos,abs,min,max,sqrt,PI,exp}=Math
const TAU=2*PI,V=T.Vector3,C=T.Color,Y=new V(0,1,0),sides=[-1,1]
const clamp=(v,l=0,h=1)=>max(l,min(h,v))
const mix=(a,b,t)=>a+(b-a)*t
const swatch=(color,rough=.63,metal=.16,light=0,dirt=1)=>[new C(color),rough,metal,light,dirt]
const tyre=swatch(0x282929,.94,.02),rubber=swatch(0x161b1f,.77,.03)
const carbon=swatch(0x262e33,.54,.42),iron=swatch(0x42494b,.47,.45)
const nickel=swatch(0xa6aaab,.28,.66),brushed=swatch(0x686f74,.37,.59)
const linen=swatch(0xd9d3ba,.61,.09),white=swatch(0xeee7d2,.47,.17)
const orange=swatch(0xd46329,.47,.27),gold=swatch(0xdfaa44,.52,.17)
const windowTint=swatch(0x243b4b,.18,.37,0,.03)
const red=swatch(0xbc2a1e,.32,.13,.31,.05),amber=swatch(0xff9123,.23,.16,.63,.03)
const lamp=swatch(0xfff0cc,.21,.08,1.3,0)
const tube=new T.CylinderGeometry(1,1,1,10),boxGeo=new T.BoxGeometry(1,1,1)
const ballGeo=new T.SphereGeometry(1,16,10),rodGeo=new T.CylinderGeometry(1,1,1,6)
const roundGeo=new T.CylinderGeometry(1,1,1,28),rivet=new T.SphereGeometry(1,5,3)
const axis=new V(),scale=new V(),shift=new V(),temp=new V(),normal=new V()
const rot=new T.Quaternion(),m=new T.Matrix4(),mn=new T.Matrix3(),euler=new T.Euler()
const seq=(n,fn)=>Array.from({length:n},(_,i)=>fn(i))
class Hull {
  constructor(){this.p=[];this.n=[];this.c=[];this.s=[];this.i=[]}
  vertex(p,n,mat,tint=1){
    const c=mat[0]
    this.p.push(p.x,p.y,p.z);this.n.push(n.x,n.y,n.z)
    this.c.push(c.r*tint,c.g*tint,c.b*tint)
    this.s.push(mat[1],mat[2],mat[3],mat[4])
  }
  split(a,b,c,d){this.i.push(a,b,d,b,c,d)}
  quad(a,b,c,d,mat,tint=1){
    const k=this.p.length/3
    normal.fromArray(b).sub(temp.fromArray(a)).cross(axis.fromArray(d).sub(temp)).normalize()
    for(const pos of [a,b,c,d])this.vertex(temp.fromArray(pos),normal,mat,tint)
    this.split(k,k+1,k+2,k+3)
  }
  stamp(geo,mat,x,y,z,w,h,d,rx=0,ry=0,rz=0){
    const k=this.p.length/3,att=geo.attributes
    if(rx!==null)rot.setFromEuler(euler.set(rx,ry,rz,'YXZ'))
    m.compose(shift.set(x,y,z),rot,scale.set(w,h,d))
    mn.getNormalMatrix(m)
    for(let i=0;i<att.position.count;i++){
      temp.fromBufferAttribute(att.position,i).applyMatrix4(m)
      normal.fromBufferAttribute(att.normal,i).applyNormalMatrix(mn)
      this.vertex(temp,normal,mat)
    }
    for(const i of geo.index.array)this.i.push(k+i)
  }
  box(...args){this.stamp(boxGeo,...args)}
  bulb(...args){this.stamp(ballGeo,...args)}
  cyl(...args){this.stamp(roundGeo,...args)}
  bar(mat,a,b,r,flat=0){
    axis.fromArray(b).sub(temp.fromArray(a))
    const len=axis.length()
    rot.setFromUnitVectors(Y,axis.normalize())
    this.stamp(flat?boxGeo:r>.045?tube:rodGeo,mat,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,len,flat||r,null)
  }
  // Loft a series of closed cross-sections, keeping a continuous normal
  // around each contour but retaining intentional panel boundaries.
  loft(rings,mat,flip=false,smooth=true,shade=()=>1){
    const count=rings[0].length
    const v=(i,j)=>new V(...rings[clamp(i,0,rings.length-1)][(j+count)%count])
    if(!smooth){
      for(let i=1;i<rings.length;i++)for(let j=0;j<count;j++){
        const a=v(i-1,j),b=v(i-1,j+1),c=v(i,j+1),d=v(i,j)
        this.quad(a.toArray(),b.toArray(),c.toArray(),d.toArray(),mat,shade(i,j))
      }
      return
    }
    const start=this.p.length/3
    for(let i=0;i<rings.length;i++)for(let j=0;j<count;j++){
      const n=v(i,j+1).sub(v(i,j-1)).cross(v(i+1,j).sub(v(i-1,j))).normalize()
      if(flip)n.negate()
      this.vertex(v(i,j),n,mat,shade(i,j))
      if(!i)continue
      const a=start+count*(i-1)+j,b=start+count*(i-1)+(j+1)%count
      if(flip)this.split(a,a+count,b+count,b)
      else this.split(a,b,b+count,a+count)
    }
  }
  geometry(){
    const geo=new T.BufferGeometry()
    for(const [name,arr,k] of [['position',this.p,3],['normal',this.n,3],['color',this.c,3],['paint',this.s,4]])geo.setAttribute(name,new T.Float32BufferAttribute(arr,k))
    geo.setIndex(this.i);geo.computeBoundingSphere()
    return geo
  }
}
function enamel(transparent=false){
  const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.65,metalness:.2,transparent,depthWrite:!transparent,opacity:transparent?.44:1})
  mat.forceSinglePass=true
  mat.onBeforeCompile=shader=>{
    const decl='varying vec3 vPaintPos; varying vec4 vTrim;\n'
    shader.vertexShader=decl+'attribute vec4 paint;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vPaintPos=position;vTrim=paint;`)
    shader.fragmentShader=decl+`
      float speck(vec2 p){
        vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1003,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float grime(vec2 p){
        vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(speck(i),speck(i+vec2(1,0)),f.x),mix(speck(i+vec2(0,1)),speck(i+1.),f.x),f.y);
      }
    `+shader.fragmentShader
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      vec2 uvp=vPaintPos.xz+vPaintPos.y*vec2(.526,.783);
      float patina=grime(uvp*vec2(9.,19.))*.65+grime(uvp*vec2(47.,28.))*.35;
      float dust=smoothstep(.57,.74,patina)*vTrim.w;
      float fleck=speck(floor(uvp*417.));
      float exposed=smoothstep(.69,.85,patina)*smoothstep(.58,.8,fleck)*vTrim.w;
      float roughnessFactor=clamp(vTrim.x+.23*dust+.105*(fleck-.5),.09,1.);
      diffuseColor.rgb*=1.+vTrim.w*(.14*(fleck-.5)+.19*(patina-.5));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.171,.119,.074),dust*.22);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.31,.28),exposed*.45);
    `).replace('#include <metalnessmap_fragment>',`
      float metalnessFactor=vTrim.y;
    `).replace('#include <opaque_fragment>',`
      // Thin stamped faces of the vehicle can collapse to a single sample.
      // Reject invalid half-float radiance before blending the lens over the world.
      vec3 worldN=inverseTransformDirection(normal,viewMatrix);
      vec3 eyeRay=normalize((vec4(-vViewPosition,0.)*viewMatrix).xyz);
      vec3 reflectRay=reflect(eyeRay,worldN);
      float rim=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),4.);
      float sky=smoothstep(-.16,.19,reflectRay.y);
      vec3 fill=mix(vec3(.091,.071,.047),mix(vec3(1.,.91,.73),vec3(.27,.44,.67),smoothstep(.0,.72,reflectRay.y)),sky);
      float reflected=(.083+.42*metalnessFactor+.58*rim)*(1.-roughnessFactor);
      outgoingLight+=fill*reflected*(.86+.14*patina);
      outgoingLight+=diffuseColor.rgb*vTrim.z;
      #ifdef VEHICLE_GLASS
        diffuseColor.a=clamp(.27+.6*rim+.17*sky,.26,.88);
      #endif
      if(any(isnan(outgoingLight))||any(isinf(outgoingLight)))outgoingLight=diffuseColor.rgb*.77;
      if(isnan(diffuseColor.a))diffuseColor.a=.4;
      #include <opaque_fragment>
    `)
  }
  if(transparent)mat.defines={VEHICLE_GLASS:1}
  return mat
}
function child(parent,name,x=0,y=0,z=0){
  const object=new T.Group()
  object.name=name;object.position.set(x,y,z);parent.add(object)
  return object
}
function draw(parent,geo,mat,x=0,y=0,z=0,shadow=true){
  const object=new T.Mesh(geo,mat)
  object.position.set(x,y,z);object.castShadow=shadow;object.receiveShadow=shadow
  object.userData.ignoreHits=true;parent.add(object)
  return object
}
const dark=swatch(0x213039,.58,.34),paint=swatch(0x667376,.51,.28),ridge=swatch(0x737e7f,.44,.32)
const under=swatch(0x39464d,.58,.25),gap=swatch(0x313d44,.59,.19),fin=swatch(0xa24125,.45,.25)
const ellipse=(x,y,z,rx,ry,n=40)=>seq(n,i=>[x+rx*cos(TAU*i/n),y+ry*sin(TAU*i/n),z])
// High wing transport. Real section geometry and a raised tail leave the
// rear loading bay clear of the horizontal stabiliser.
function buildAircraft(){
  const h=new Hull(),prop=new Hull()
  const stations=[
    [-15.36,-.63,.02,.02],[-15.22,-.62,.63,.56],[-14.93,-.61,1.08,.88],
    [-14.45,-.56,1.45,1.23],[-13.65,-.42,1.76,1.53],[-12.6,-.22,1.95,1.9],
    [-11.4,-.085,2.1,2.16],[-10,0,2.15,2.29],[-8,0,2.16,2.32],
    [-3,0,2.16,2.32],[2,0,2.16,2.32],[5.3,0,2.15,2.31],[6.2,.045,2.11,2.26],
    [7.6,.41,1.97,1.97],[9.2,.95,1.73,1.61],[11,1.46,1.42,1.25],
    [12.6,1.9,1.08,.97],[14.5,2.3,.65,.66],[15.4,2.49,.38,.38],[15.97,2.55,.025,.025]
  ]
  const sections=stations.map(([z,y,w,r])=>ellipse(0,y,z,w,r))
  h.loft(sections,paint,false,true,(i,j)=>.88+.055*sin(i*94.8+j*.04)+.24*sin(TAU*j/40))
  h.loft(sections.slice(0,4).map(r=>r.map(([x,y,z])=>[x*1.01,y,z-.03])),dark)
  for(const z of [-9,-7.2,-5.7,-4.2,-2.7,-1.2,.3,1.8,3.3,4.8]){
    h.loft([ellipse(0,0,z,2.165,2.325),ellipse(0,0,z+.022,2.165,2.325)],gap)
    for(let j=0;j<20;j++){
      const a=j*PI/10
      h.stamp(rivet,ridge,2.163*cos(a),2.322*sin(a),z+.066,.018,.018,.021)
    }
  }
  // Canopy panes follow the changing diameter of the nose.
  const wind=swatch(0x182b37,.15,.44)
  for(const s of sides){
    const bottom=[[0,.887,-14.12],[s*.86,.81,-13.93],[s*1.44,.68,-13.18],[s*1.82,.57,-12.1],[s*2,.52,-11.1]]
    const top=[[0,1.89,-12.13],[s*.79,1.79,-12.1],[s*1.39,1.49,-11.95],[s*1.71,1.29,-11.56],[s*1.85,1.19,-10.93]]
    for(let i=0;i<4;i++){
      h.quad(bottom[i],bottom[i+1],top[i+1],top[i],wind)
      for(const row of [bottom,top])h.bar(under,row[i],row[i+1],.049)
      h.bar(paint,top[i],bottom[i],.046)
    }
    h.bar(paint,bottom[4],top[4],.047)
    // Sponsons, service doors, round windows, low cargo hatches.
    h.loft([[-5.9,.05,.05],[-5,.47,.54],[-3.9,.72,.74],[1.8,.77,.8],[4.8,.66,.72],[6.5,.36,.38],[7.2,.06,.05]].map(([z,w,r])=>ellipse(1.97*s,-1.27,z,w,r,20)),under)
    h.box(ridge,s*2.589,-1.34,.3,.052,.25,7.36)
    for(const z of [-8.5,-5.75,-1.6,2.6,5.55]){
      h.cyl(gap,2.157*s,.09,z,.286,.055,.286,0,0,PI/2)
      h.cyl(nickel,2.191*s,.09,z,.254,.028,.254,0,0,PI/2)
      h.cyl(wind,2.201*s,.09,z,.211,.04,.211,0,0,PI/2)
    }
    for(const z of [-9.23,-7.77,4.83,6.12]){
      h.bar(gap,[2.07*s,-.68,z],[2.18*s,.02,z],.021)
      h.bar(gap,[2.18*s,.02,z],[2.01*s,.91,z],.021)
    }
    h.box(orange,s*2.137,.45,5.57,.045,.099,1.04)
    h.bar(iron,[2.056*s,.724,-9.6],[2.056*s,.724,6.01],.017)
    // Wing cross-sections, with segmented flaps and separate spoilers.
    const foil=(span,y,z,chord,thick)=>{
      const section=[]
      for(let i=0;i<28;i++){
        const a=TAU*i/28,t=.5-.5*cos(a)
        section.push([s*span,y+thick*sin(a)*(1-.66*t)+.06*sin(PI*t),z+chord*t])
      }
      return section
    }
    const wing=(u,dy=0)=>foil(u,1.79+u*.026+dy,-4.88+u*.145,7.34-u*.229,.812-u*.024)
    const ribs=[.01,2.4,4.1,6,8.15,10.06,12.34,14.4,16.3,17.42,18.3,18.78]
    const wingRings=ribs.map(x=>wing(x))
    wingRings.push(foil(19.05,2.31,-2.1,2.74,.248),foil(19.3,2.32,-1.94,2.31,.10),foil(19.42,2.33,-1.24,.75,.03))
    h.loft(wingRings,paint,s>0,true,(i,j)=>.96+.092*sin(i*8.15)+(j===0?-.2:0))
    for(const x of ribs.slice(1)){
      const strip=x===17.42?orange:gap
      const hi=x===17.42?.59:.023
      h.loft([wing(x,.027),wing(x+hi,.027)],strip,s>0)
    }
    for(const j of [2,8,9,13]){
      const pts=ribs.map(x=>wing(x,.021)[j])
      for(let i=1;i<pts.length;i++)h.bar(j===2?ridge:gap,pts[i-1],pts[i],j===9?.036:.024)
    }
    for(const u of [3.3,7.04,9.12,12.18,13.8,16.8]){
      const z=2.46-u*.084,y=1.79+u*.026
      h.bulb(under,u*s,y-.17,z-.52,.129,.19,1.06)
      h.box(brushed,u*s,y-.028,z,.083,.061,.42)
    }
    for(const x of [7.5,13.36,15.2]){
      const pt=wing(x,.008)[6]
      h.cyl(gap,...pt,.275,.04,.275)
      h.cyl(ridge,pt[0],pt[1]+.023,pt[2],.247,.018,.247)
      h.box(under,pt[0],pt[1]+.037,pt[2],.28,.018,.048)
    }
    // Four turboprops with cooling ducts, reduction gearbox, exhaust pipes.
    for(const u of [5.06,10.8]){
      const x=u*s,y=1.28+u*.024,z=-7.18+u*.13
      const pod=[[-.03,.21],[.16,.68],[.46,.848],[1.12,.889],[2.5,.825],[4,.697],[6,.39],[7.3,.17],[7.72,.05]]
      h.loft(pod.map(([d,w])=>ellipse(x,y+.045*d,z+d,w,w*.96,28)),ridge)
      for(const d of [.7,1,2.1]){
        const v=d<1?.89:d<2?.906:.863
        h.loft([ellipse(x,y+.045*d,z+d,v,v*.96,28),ellipse(x,y+.045*d,z+d+.05,v,v*.96,28)],gap)
      }
      h.bulb(gap,x,y-.58,z+.65,.594,.42,1.05)
      h.bulb(rubber,x,y-.63,z-.146,.457,.277,.314)
      h.cyl(iron,x,y,z-.009,.61,.219,.61,PI/2)
      h.cyl(rubber,x,y,z-.118,.49,.032,.49,PI/2)
      h.bulb(nickel,x,y,z-.39,.334,.334,.648)
      for(const t of sides){
        h.cyl(iron,x+.587*t,y-.352,z+2.6,.229,1.79,.229,PI/2)
        h.cyl(brushed,x+.587*t,y-.352,z+3.46,.248,.18,.248,PI/2)
        h.cyl(rubber,x+.587*t,y-.352,z+3.57,.217,.066,.217,PI/2)
      }
    }
    // Horizontal stabilisers.
    const tail=u=>foil(u,2.77+u*.085,9.07+u*.49,5.28-u*.315,.53-u*.037)
    h.loft([tail(.01),tail(2),tail(4),tail(6),tail(7.46),foil(7.71,3.4,13.04,2.42,.09),foil(7.85,3.4,13.61,1.41,.03)],ridge,s>0)
    for(const j of [2,9,10]){
      const a=tail(.5)[j],b=tail(7.46)[j]
      h.bar(gap,a,b,.032)
    }
    h.bar(orange,tail(7.4)[1],tail(7.4)[13],.083)
    // Passenger jump doors and rail beneath the tail.
    h.bar(gap,[s*1.7,-.47,6.86],[s*.7,1.54,13.04],.066)
    h.bar(ridge,[s*1.62,-.62,6.86],[s*.66,1.4,13.04],.059)
  }
  const finAt=(y,z,l,t)=>seq(24,j=>{
    const a=j*TAU/24,f=.5-.5*cos(a)
    return [t*sin(a)*(1-.68*f),y,z+f*l]
  })
  h.loft([[1.74,2.45,12.24,.64],[2.82,5.17,9.67,.51],[3.38,7.56,7.36,.44],[4.15,8.51,6.39,.395],[8.45,11.31,4.23,.26],[9.46,11.92,3.82,.225],[9.65,12.12,3.51,.112]].map(v=>finAt(...v)),paint)
  h.loft([finAt(9.46,11.92,3.82,.228),finAt(9.75,12.16,3.48,.083),finAt(9.83,12.4,2.96,.008)],orange)
  // Three bands follow the taper of the fin.
  const band=y=>{
    const f=(y-4.15)/4.3
    return finAt(y,mix(8.51,11.31,f)-.016,mix(6.39,4.23,f)+.034,mix(.395,.26,f)+.014)
  }
  for(const [y,hue] of [[6.92,fin],[7.16,white],[7.4,fin]])h.loft([band(y),band(y+.239)],hue)
  for(const s of sides){
    h.bar(gap,[s*.175,3.14,13.39],[s*.103,9.61,14.82],.036)
    h.bar(ridge,[s*.111,3.05,14.49],[s*.064,9.52,15.7],.038)
  }
  h.bar(dark,[0,2.22,-9.32],[0,2.97,-9.1],.045)
  h.bar(dark,[0,2.97,-9.1],[0,8.79,11.49],.012)
  h.bulb(ridge,0,2.32,-6.8,.49,.323,.86)
  h.bulb(lamp,0,2.56,15.944,.115,.119,.211)
  // Curved paddle blades. Geometry is repeated four times with independent
  // phases. The transparent disc conveys motion between display refreshes.
  for(let i=0;i<6;i++){
    const a=TAU*i/6
    const pt=(r,x,z)=>[x*cos(a)-r*sin(a),x*sin(a)+r*cos(a),z]
    const row=(r,o,w,t)=>[pt(r,o-w,-t),pt(r,o+w,t)]
    const edges=[row(.21,0,.09,.124),row(.62,0,.19,.09),row(1.56,.082,.226,.055),row(2.057,.195,.162,.024),row(2.19,.25,.123,.012),row(2.225,.265,.098,.006)]
    for(let j=1;j<edges.length;j++)prop.quad(...edges[j-1],edges[j][1],edges[j][0],j===4?gold:j===5?white:rubber)
  }
  return {hull:h.geometry(),blade:prop.geometry()}
}
const olive=swatch(0x69714d,.62,.18),oliveEdge=swatch(0x7d8260,.54,.24)
const bronze=swatch(0x99432d,.29,.31),burnished=swatch(0xc15a36,.35,.32)
const cloth=swatch(0x393631,.85,.025),seat=swatch(0x574e42,.86,.036)
const helmet=swatch(0x474e41,.47,.21),jacket=swatch(0x595c42,.85,.01)
const hide=swatch(0x825c43,.81,.005)
const wheelbase=jeep=>jeep?1.38:1.336
const axle=jeep=>jeep?.844:.805
const radius=jeep=>jeep?.392:.327
function buildWheel(jeep){
  const h=new Hull(),r=radius(jeep),wide=jeep?.139:.117,s=jeep?.495:.597
  const p=(a,rad,x)=>[x*wide,r*rad*cos(a),r*rad*sin(a)]
  const ring=(x,rad)=>seq(32,j=>p(j*TAU/32,rad,x))
  h.loft([ring(-.985,s),ring(-1,.739),ring(-.84,.93),ring(-.666,1),ring(.69,1),ring(.91,.934),ring(1,.798),ring(.998,s)],tyre,false,true,(i,j)=>.85+.11*(j%2))
  h.loft([ring(-.974,.01),ring(-.976,s),ring(1.03,s),ring(1.04,s-.072),ring(.88,s-.11),ring(.91,.06)],jeep?iron:nickel)
  h.cyl(carbon,wide*.93,0,0,r*(s-.08),.035,r*(s-.08),0,0,PI/2)
  h.cyl(brushed,wide,0,0,r*.207,.047,r*.207,0,0,PI/2)
  h.cyl(iron,wide+.031,0,0,r*.134,.036,r*.134,0,0,PI/2)
  h.loft([ring(1,.805),ring(1.028,.821),ring(.986,.844)],carbon)
  h.loft([ring(1,s+.015),ring(1.029,s+.037),ring(1,s+.056)],rubber)
  for(let j=0;j<7;j++){
    const a=TAU*j/7
    h.stamp(rodGeo,nickel,...p(a,.159,1.197),.0093,.021,.0093,0,0,PI/2)
    const b=a+TAU/14
    const blade=(ratio,theta,depth)=>p(b+theta,ratio,depth)
    h.quad(blade(.15,-.245,1.178),blade(.15,.16,1.178),blade(s-.03,.149,1.067),blade(s-.03,-.036,1.067),jeep?brushed:nickel)
  }
  for(let j=0;j<36;j++){
    const a=j*TAU/36
    for(const t of sides){
      const offset=jeep?.086:.052
      const q=(da,x,k)=>p(a+da,t*x,k)
      h.quad(q(-offset,0,.997),q(.037,0,.997),q(.105,.783,.99),q(.03,.783,.99),rubber)
      h.quad(q(.03,.783,.99),q(.105,.783,.99),q(.105,.954,.91),q(.03,.954,.91),tyre)
      h.quad(q(.03,.783,.99),q(.03,.954,.91),q(-.01,.92,.906),q(-.01,.681,.977),carbon)
    }
  }
  return h.geometry()
}
// Block numerals embossed directly on the registration plates.
function registration(h,y,z,series){
  const out=Math.sign(z)
  h.box(rubber,0,y,z,.581,.155,.037)
  h.box(linen,0,y,z+.02*out,.538,.124,.011)
  h.box(under,-.228*out,y,z+.03*out,.052,.109,.008)
  const lines=[[0,1],[1,.5],[1,-.5],[0,-1],[-1,-.5],[-1,.5],[0,0]]
  for(let i=0;i<series.length;i++){
    const digit=+series[i]
    const lit=[63,6,91,79,102,109,125,7,127,111][digit]
    const x=(i-(series.length-1)*.5)*.084+.025
    lines.forEach(([a,b],n)=>{
      if(lit&(1<<n))h.box(rubber,(x+.021*a)*out,y+b*.04,z+.028*out,a?.009:.047,a?.041:.009,.009)
    })
  }
}
function buildDriver(jeep){
  const h=new Hull(),y=jeep?1.52:1.196
  const x=-.412,z=-.285
  h.bulb(jacket,x,y-.4,z,.234,.34,.15,.092)
  h.bulb(carbon,x,y-.412,z+.03,.211,.28,.151)
  h.bulb(hide,x,y,z,.117,.161,.143)
  h.bulb(rubber,x,y-.047,z-.031,.119,.122,.128)
  h.bulb(helmet,x,y+.067,z,.151,.124,.175)
  h.bulb(windowTint,x,y+.005,z-.085,.126,.055,.103)
  h.bar(carbon,[x-.15,y+.021,z-.019],[x+.15,y+.021,z-.019],.019)
  for(const s of sides){
    h.bulb(iron,x+s*.134,y,z,.038,.071,.053)
    const hand=[x+s*.149,y-.285,z-.325]
    const elbow=[x+s*.263,y-.45,z-.117]
    h.bar(jacket,[x+s*.183,y-.261,z-.008],elbow,.089)
    h.bulb(jacket,...elbow,.083,.086,.084)
    h.bar(jacket,elbow,hand,.067)
    h.bulb(rubber,...hand,.059,.053,.06)
  }
  return h.geometry()
}
function buildCar(jeep){
  const h=new Hull(),glass=new Hull(),shell=jeep?olive:bronze,lip=jeep?oliveEdge:burnished
  const r=radius(jeep),base=jeep?.442:.302,line=jeep?1.152:.881,top=jeep?1.895:1.463
  const axleZ=wheelbase(jeep),axleX=axle(jeep)
  const nose=jeep?-2.07:-2.119,tail=jeep?1.96:2.126
  const windZ=jeep?-.932:-1.044,roofZ=jeep?-.617:-.411
  const backZ=jeep?1.9:1.627,endZ=jeep?1.809:.946
  const belt=jeep?.905:.921,roofW=jeep?.812:.708
  const mirror=jeep?1.041:1.018
  const rail=jeep?iron:nickel
  // Chassis and underbody, transmission, axles and prop shaft.
  h.box(rubber,0,base-.054,0,1.342,.24,3.98)
  h.box(carbon,0,base-.113,0,.54,.23,2.77)
  for(const s of sides){
    const zz=s*axleZ
    h.bar(iron,[-.872,r,zz],[.872,r,zz],.091)
    h.bulb(rubber,0,r,zz,.198,.155,.223)
    h.box(rubber,.636*s,base+.213,0,.132,.583,3.74)
    for(const k of sides)h.bar(iron,[s*.694,r,zz],[s*.538,line*.86,zz+.18*k],.052)
  }
  h.bar(carbon,[0,r-.027,axleZ],[0,r-.027,-axleZ],.057)
  // The cut-out follows each arch. The wheel is never drawn over a door.
  const extent=z=>jeep?line-.034*max(0,-z-.97):line-.101*max(0,-z-.91)-.062*max(0,z-1.42)
  for(const s of sides){
    const side=s*(jeep?.91:.938),outer=s*(jeep?.98:.967)
    const path=[[base,nose]]
    for(const zz of [-axleZ,axleZ]){
      const radius=r+(jeep?.128:.089)
      path.push([base,zz-radius])
      for(let j=1;j<=14;j++){
        const a=PI*j/14
        path.push([base+(r+(jeep?.093:.055))*sin(a),zz-radius*cos(a)])
      }
    }
    path.push([base,tail])
    const ring=([y,z])=>{
      const w=side*(1-.029*max(0,abs(z)-1.56)),l=extent(z)
      return [[s*.667,y,z],[w*.984,y,z],[w,min(y+.055,l),z],[w,l-.038,z],[w*.952,l,z],[s*.65,l-.02,z]]
    }
    h.loft(path.map(ring),shell,false,false,(i,j)=>[.45,.62,.91,1.12,1,1][j])
    for(const t of sides){
      const zz=t*axleZ
      const ri=r+(jeep?.116:.083)
      const rz=r+(jeep?.124:.082)
      for(let i=0;i<14;i++){
        const arc=(j,k,x)=>[x,base+(ri+k)*sin(PI*j/14),zz-(rz+k)*cos(PI*j/14)]
        const a=arc(i,0,outer),b=arc(i+1,0,outer)
        h.quad(a,b,arc(i+1,.046,outer),arc(i,.046,outer),jeep?carbon:lip)
        h.quad(arc(i,.046,outer),arc(i+1,.046,outer),arc(i+1,.066,side*.995),arc(i,.066,side*.995),jeep?iron:lip)
        h.quad(a,b,arc(i+1,0,s*.667),arc(i,0,s*.667),rubber,.48)
      }
      h.box(tyre,s*axleX,r*.703,zz+rz,.221,r*.78,.041)
    }
    h.box(iron,s*.878,base-.02,0,.19,.087,1.71)
    if(jeep){
      h.box(iron,s*.957,base-.024,.04,.122,.065,1.6)
      for(let i=0;i<24;i++)h.box(brushed,s*.97,base+.012,.743-i*.062,.104,.015,.013)
      h.box(linen,side*1.005,line-.116,-.005,.011,.078,3.564)
      h.box(dark,side*1.006,line-.178,-.005,.012,.021,3.56)
      for(const z of [-.87,.173]){
        for(const y of [line-.172,line-.385]){
          h.box(iron,side*1.017,y,z,.036,.047,.142)
          h.bar(nickel,[side*1.037,y-.038,z],[side*1.037,y+.038,z],.011)
        }
      }
    }else{
      h.box(nickel,side*1.006,line-.048,.12,.021,.018,2.888)
      h.box(carbon,side*1.005,base+.144,.014,.028,.074,1.795)
    }
    // Panel gaps follow the rear wheel well. Separate handles and locks.
    for(const [z,y0] of [[-.857,base+.035],[.227,base+.02],[1.224,base+r+.098]]){
      const at=clamp(y0,base+.02,line-.013)
      h.bar(dark,[side*1.008,line-.04,z],[side*1.008,at,z],.008)
      if(z>0.8)h.bar(dark,[side*1.008,at,z],[side*1.008,base+.019,.778],.009)
    }
    for(const z of [.076,1.047]){
      const y=line-(jeep?.245:.117)
      h.box(rubber,side*1.011,y,z,.023,.064,.216)
      h.box(rail,side*1.036,y+.006,z,.026,.031,.173)
    }
    // Real, recessed panes. Pillars are tapered and carry matte rubber seals.
    const bottom=(z,dy=.026)=>[s*belt,line+dy,z]
    const upper=(z,dy=-.047)=>[s*roofW,top+dy,z]
    const posts=jeep?[[windZ,roofZ],[.199,.204],[1.153,1.157],[backZ,endZ]]:[[windZ,roofZ],[.21,.206],[backZ,endZ]]
    for(let i=0;i<posts.length;i++){
      const [b,t]=posts[i],width=!i?.086:i===posts.length-1?(jeep?.113:.21):.092
      const pillar=(off,k)=>[bottom(b+off),upper(t+off)].map(([x,y,z])=>[x*k,y,z])
      if(i){
        const [b0,t0]=posts[i-1]
        glass.quad(bottom(b0),bottom(b),upper(t),upper(t0),windowTint)
        h.bar(rubber,bottom(b0),bottom(b),.035)
        h.bar(rubber,upper(t0),upper(t),.037)
      }
      h.bar(carbon,bottom(b),upper(t),width*.36)
      const [a,d]=pillar(-width*.5,1.043),[b1,c]=pillar(width*.5,1.043)
      h.quad(a,b1,c,d,i===1?carbon:shell)
      if(i===0||i===posts.length-1)h.bar(lip,bottom(b),upper(t),width*.389)
    }
    h.bar(rail,[s*belt,line+.006,windZ],[s*belt,line+.006,backZ],.018)
    // Mirrors, separate glass and mounting brackets.
    h.bar(carbon,[s*belt,line+.037,windZ+.17],[s*mirror,line+.142,windZ+.116],.028)
    h.box(carbon,s*mirror,line+.17,windZ+.119,.203,.13,.094,0,s*.27)
    h.box(nickel,s*mirror,line+.17,windZ+.162,.163,.091,.022,0,s*.27)
    // Upholstery and cabin detail visible through side windows.
    for(const z of [-.205,.817]){
      h.box(seat,s*.406,base+.15,z,.632,.204,.594)
      h.box(cloth,s*.406,base+.414,z+.252,.594,.631,.198,.168)
      h.box(seat,s*.406,base+.432,z+.18,.455,.531,.095,.168)
      h.box(cloth,s*.406,base+.824,z+.31,.367,.221,.149,.117)
      h.bar(brushed,[s*.405,base+.643,z+.303],[s*.405,base+.845,z+.303],.028)
    }
    // Roof gutters and tie-down frame.
    h.bar(rail,[s*roofW,top-.026,roofZ],[s*roofW,top-.026,endZ],.024)
    if(jeep){
      for(const z of [-.378,.56,1.526])h.bar(iron,[s*.687,top,z],[s*.687,top+.121,z],.032)
      h.bar(carbon,[s*.687,top+.124,-.43],[s*.687,top+.124,1.594],.039)
    }
    // LED clusters and indicators, tail reflectors.
    const y=line-(jeep?.284:.175)
    if(jeep){
      const x=s*.651
      h.cyl(iron,x,y,nose-.068,.169,.145,.169,PI/2)
      h.cyl(nickel,x,y,nose-.148,.136,.021,.136,PI/2)
      h.cyl(lamp,x,y,nose-.163,.113,.019,.113,PI/2)
      for(const k of [-1,0,1])h.box(nickel,x+k*.051,y,nose-.177,.01,.198,.013)
      h.box(amber,s*.816,y+.135,nose-.044,.091,.089,.073)
      h.box(carbon,s*.704,y+.015,tail+.046,.283,.364,.099)
      for(let i=0;i<3;i++)h.box([red,white,amber][i],s*.71,y-.101+.116*i,tail+.104,.211,.096,.036)
      h.box(red,s*.764,base+.041,tail+.132,.139,.058,.022)
    }else{
      h.box(carbon,s*.632,y,nose-.059,.457,.172,.122)
      h.box(lamp,s*.584,y,nose-.129,.294,.13,.045)
      h.box(amber,s*.823,y,nose-.117,.101,.117,.045)
      h.box(iron,s*.628,line-.206,tail+.012,.494,.197,.082)
      h.box(red,s*.598,line-.206,tail+.051,.38,.157,.052)
      h.box(amber,s*.817,line-.206,tail+.057,.082,.14,.037)
      for(let j=-1;j<2;j++)h.box(dark,s*.61,line-.208+j*.052,tail+.079,.391,.008,.006)
    }
  }
  // Hood, cowl, passenger cabin and boot lid.
  const cap=(z,w,high,depth)=>[[-w,high-depth,z],[-w,high-.036,z],[-.936*w,high,z],[0,high+.024,z],[.936*w,high,z],[w,high-.036,z],[w,high-depth,z]]
  h.loft([cap(nose-.045,.794,extent(nose)-.04,.179),cap(nose+.06,.861,extent(nose)+.013,.217),cap(windZ,.883,line+.023,.219)],shell,false,false)
  h.box(shell,0,(base+extent(nose))*.5,nose,1.74,extent(nose)-base,.117)
  h.box(shell,0,(base+extent(tail))*.5,tail,1.765,extent(tail)-base,.093)
  h.box(carbon,0,base,0,1.766,.089,2.033)
  h.loft([cap(backZ-.05,belt,line+.017,.181),cap(tail-.069,.86,extent(tail)+.023,.204),cap(tail+.008,.817,extent(tail),.163)],shell,false,false)
  h.loft([cap(roofZ-.024,roofW,top-.011,.069),cap(roofZ+.151,roofW+.007,top+.019,.086),cap(endZ-.173,roofW+.007,top+.025,.096),cap(endZ+.043,roofW,top,.079)],jeep?linen:lip,false,false)
  for(const sign of sides){
    const z=sign<0?windZ:backZ,zt=sign<0?roofZ:endZ
    const bl=[-belt,line+.027,z],br=[belt,line+.027,z],tl=[-roofW,top-.056,zt],tr=[roofW,top-.056,zt]
    glass.quad(bl,br,tr,tl,windowTint)
    h.bar(rubber,bl,br,.033)
    h.bar(rubber,tl,tr,.036)
    if(sign>0&&!jeep){
      for(let k=1;k<=8;k++){
        const y=mix(bl[1],tl[1],k/9),a=mix(z,zt,k/9),w=mix(belt,roofW,k/9)
        h.bar(carbon,[-w,y,a],[w,y,a],.003)
      }
    }
    const front=(x,t)=>[x,mix(line+.028,top-.056,t),mix(windZ,roofZ,t)-.029]
    h.bar(carbon,front(sign*.46,.031),front(sign*.46+.184,.13),.014)
    h.bar(iron,front(sign*.46-.201,.093),front(sign*.46+.307,.147),.013)
    h.bar(lip,[sign*.51,extent(nose)+.013,nose+.097],[sign*.476,line+.049,windZ-.03],.019)
  }
  if(jeep){
    for(let i=0;i<6;i++)h.bar(iron,[-.69,top+.107,-.36+i*.374],[.69,top+.107,-.36+i*.374],.023)
    h.bar(iron,[.785,1.121,1.821],[.795,2.513,2.053],.009)
    h.box(carbon,.525,.904,tail+.151,.312,.446,.223)
    h.box(oliveEdge,.525,.902,tail+.248,.266,.397,.106)
    h.box(iron,.525,.902,tail+.314,.052,.415,.024)
    h.box(iron,.525,.902,tail+.318,.293,.051,.023)
    h.box(dark,0,line-.281,nose-.053,.896,.46,.107)
    for(let i=-5;i<=5;i++)h.box(oliveEdge,.082*i,line-.281,nose-.117,.032,.428,.03)
    h.box(iron,0,line-.351,nose-.14,.207,.112,.045)
    h.box(nickel,0,line-.349,nose-.164,.112,.023,.011)
  }else{
    h.box(rubber,0,line-.175,nose-.061,.796,.167,.086)
    for(let k=-2;k<=2;k++)h.box(nickel,0,line-.175+k*.034,nose-.112,.804,.01,.011)
    h.box(iron,0,line-.175,nose-.128,.088,.081,.017)
    h.box(lip,0,line-.018,tail,.907,.054,.084)
  }
  for(const s of sides){
    const z=(s===1?tail:nose)+s*.074
    h.box(carbon,0,base+.047,z,1.885,.175,.176)
    h.box(rail,0,base+.113,z+.084*s,1.779,.027,.039)
    for(const t of sides)h.box(rubber,.603*t,base+.045,z+.083*s,.103,.188,.107)
  }
  h.box(rubber,0,line-.166,windZ+.083,1.682,.306,.284)
  h.box(carbon,-.406,line-.024,windZ+.133,.532,.098,.172)
  const wheelY=jeep?1.199:.93
  h.bar(carbon,[-.411,line-.099,windZ],[-.411,wheelY,-.622],.037)
  for(let i=0;i<22;i++){
    const at=a=>[-.411+.175*cos(a),wheelY+.16*sin(a),-.622-.061*sin(a)]
    h.bar(rubber,at(i*TAU/22),at((i+1)*TAU/22),.018)
    if(i===0||i===11||i===17)h.bar(iron,[-.411,wheelY,-.622],at(i*TAU/22),.017)
  }
  h.bar(iron,[-.464,base-.13,tail-.3],[-.464,base-.141,tail+.139],.054)
  registration(h,base+.055,tail+.176,jeep?'47025':'62013')
  registration(h,base+.045,nose-.176,jeep?'47025':'62013')
  return {body:h.geometry(),glass:glass.geometry(),wheel:buildWheel(jeep),driver:buildDriver(jeep)}
}
function trafficShape(jeep){
  const h=new Hull(),paint=jeep?olive:bronze
  const w=jeep?.94:.92,y=jeep?1.141:.866,hgt=jeep?1.923:1.482,z0=jeep?-.935:-1.041,z1=jeep?1.963:1.634,b=jeep?.419:.294
  h.box(paint,0,(y+b)*.5,0,2*w,y-b,4.27)
  h.box(rubber,0,b,0,1.51,.19,4.12)
  const zt=jeep?1.828:.971,zf=jeep?-.61:-.418
  h.loft([[[-w,y,z0],[w,y,z0],[w,y,z1],[-w,y,z1]],[[-.74,hgt,zf],[.74,hgt,zf],[.74,hgt,zt],[-.74,hgt,zt]]],windowTint,false,false)
  h.box(jeep?linen:paint,0,hgt-.041,(zf+zt)*.5,1.61,.088,zt-zf)
  for(const s of sides){
    for(const [z,t] of [[z0,zf],[.173,.17],[z1,zt]])h.bar(paint,[w*s,y,z],[.76*s,hgt,t],.073)
    h.box(rubber,0,b+.03,s*2.15,1.91,.158,.156)
    for(const sign of sides){
      const zz=sign*wheelbase(jeep),r=radius(jeep)
      h.stamp(tube,tyre,.843*s,r,zz,r,.298,r,0,0,PI/2)
      h.stamp(tube,brushed,.993*s,r,zz,r*.49,.016,r*.49,0,0,PI/2)
    }
    h.box(lamp,.636*s,y-.215,-2.14,.316,.144,.08)
    h.box(red,.649*s,y-.215,2.14,.291,.153,.075)
  }
  if(jeep)h.stamp(tube,tyre,-.234,.995,2.176,.384,.277,.384,PI/2)
  return h.geometry()
}
function maskTexture(fn){
  const n=96,data=new Uint8Array(n*n*4)
  for(let i=0;i<n*n;i++){
    const u=((i%n)+.5)*2/n-1,v=((i/n|0)+.5)*2/n-1
    data.set([255,255,255,Math.round(255*clamp(fn(u,v)))],i*4)
  }
  const tex=new T.DataTexture(data,n,n)
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter
  tex.generateMipmaps=true;tex.needsUpdate=true
  return tex
}
function makeTransport(root,own,metal,disc,flare){
  const plane=child(root,'Atlas 37')
  const {hull,blade}=buildAircraft()
  draw(plane,own(hull),metal)
  const grounded=child(root,'Freighter')
  grounded.visible=false
  grounded.rotation.y=PI/2
  draw(grounded,hull,metal)
  for(const s of sides)for(const u of [5.06,10.8]){
    const prop=draw(grounded,blade,metal,u*s,1.28+u*.024,-7.41+u*.13)
    prop.rotation.z=s*u
  }
  const props=[],lights=[]
  const blur=own(new T.MeshBasicMaterial({map:disc,color:0xbec5ba,side:T.DoubleSide,transparent:true,opacity:.43,depthWrite:false}))
  const veil=own(new T.PlaneGeometry(4.5,4.5))
  own(blade)
  const lampGeo=own(new T.SphereGeometry(.129,8,7))
  const nav=(x,y,z,colour,flash=false)=>{
    const glow=new T.Sprite(own(new T.SpriteMaterial({map:flare,color:colour,opacity:.8,transparent:true,depthWrite:false,blending:T.AdditiveBlending})))
    glow.position.set(x,y,z);glow.scale.setScalar(1.46);plane.add(glow)
    const core=draw(plane,lampGeo,own(new T.MeshBasicMaterial({color:colour})),x,y,z,false)
    lights.push({core,glow,flash})
  }
  for(const s of sides){
    for(const u of [5.06,10.8]){
      const group=child(plane,'Turboprop',u*s,1.28+u*.024,-7.41+u*.13)
      const rotor=draw(group,blade,metal)
      rotor.rotation.z=s*u
      const mist=draw(group,veil,blur,0,0,-.015,false)
      props.push({rotor,mist,dir:s})
    }
    nav(s*19.362,2.362,-.496,s>0?0x45ffb3:0xff3120)
    nav(s*7.7,3.456,14.618,0xf4f7ff,true)
  }
  nav(0,9.876,15.08,0xff391e,true)
  const line=own(new T.PlaneGeometry(1,1))
  const wake=own(new T.MeshBasicMaterial({color:0xe9f7fe,transparent:true,depthWrite:false,side:T.DoubleSide,opacity:.32,
    map:own(maskTexture((x,z)=>Math.pow(1-abs(x),1.25)*Math.pow(1-abs(z),.84)))}))
  const streamers=[]
  for(const s of sides){
    for(let i=0;i<2;i++){
      const trace=draw(plane,line,wake,19.1*s,2.342,12.25,false)
      trace.rotation.x=-PI/2;trace.rotation.y=i*PI/2
      trace.scale.set(.23,26,1);streamers.push(trace)
    }
  }
  return (dt,camera,p,map,range)=>{
    const park=map?.airframe
    grounded.visible=!!park&&camera.position.distanceToSquared(park)<range*range
    if(park)grounded.position.copy(park)
    plane.visible=!!(p&&p.active!==false)
    if(!plane.visible)return
    plane.position.set(p.x,p.y,p.z)
    const t=p.time||0
    const dist=camera.position.distanceToSquared(plane.position)
    // Keep an exiting parachutist's camera outside the enclosed cargo volume.
    if(dist<220||dist>1900*1900){plane.visible=false;return}
    plane.rotation.set(.019+.005*sin(t*1.7),p.yaw,.017*sin(t*.71)+.011*sin(t*1.211),'YXZ')
    for(const {rotor,mist,dir} of props){
      rotor.rotation.z+=dt*dir*43.51
      rotor.visible=dist<720*720
      mist.rotation.z-=dt*dir*6.58
    }
    const phase=t%1.12,on=phase<.076||phase>.182&&phase<.244
    for(const {glow,core,flash} of lights){
      core.visible=glow.visible=(!flash||on)&&dist<840*840
      glow.material.opacity=flash?.91:.58
    }
    wake.opacity=.216+.056*sin(t*3.13)
    for(const trace of streamers)trace.scale.x=.209+.047*sin(t*2.95+trace.position.x)
  }
}
function makeCar(parent,assets,vehicle){
  const {metal,glass,burnt,shadow,wreck}=assets
  const jeep=vehicle.type==='jeep',set=jeep?assets.jeep:assets.sedan
  const root=child(parent,jeep?'Dune 4×4':'Riva 92')
  const chassis=child(root,'Suspension')
  const body=draw(chassis,set.body,metal)
  const panes=draw(chassis,set.glass,glass,0,0,0,false)
  const driver=draw(chassis,set.driver,metal)
  const far=draw(root,set.far,metal,0,0,0,false)
  const shade=draw(root,assets.sheet,shadow,0,.043,0,false)
  shade.rotation.x=-PI/2;shade.scale.set(3.55,6.35,1)
  shade.renderOrder=1
  const wheels=[]
  for(const s of sides)for(const t of sides){
    const mount=child(root,'Steering',s*axle(jeep),radius(jeep),t*wheelbase(jeep))
    const wheel=draw(mount,set.wheel,metal)
    if(s<0)wheel.rotation.y=PI
    wheels.push({mount,wheel,front:t<0})
  }
  let spare=null
  if(jeep){
    spare=draw(chassis,set.wheel,metal,-.237,1.025,2.116)
    spare.rotation.y=-PI/2
  }
  let prev=0,brake=0,lastV=null
  const contact=new V()
  return function(v,camera,g,quality,dt){
    if(!v){root.visible=false;return}
    root.position.set(v.x,v.y,v.z)
    const distance=camera.position.distanceToSquared(root.position)
    const isClose=distance<(quality?95*95:58*58)
    const visibleRange=g.graphics?.distance??(quality?800:400)
    root.visible=distance<visibleRange*visibleRange
    if(!root.visible)return
    const dead=v.hp<=0
    root.rotation.set(v.pitch||0,v.yaw,v.roll||0,'YXZ')
    far.visible=!isClose
    far.material=dead?wreck:metal
    chassis.visible=isClose;shade.visible=distance<148*148
    if(isClose){
      const speed=v.speed||0,snap=lastV!==v
      brake=mix(brake,snap?0:clamp((speed-prev)/max(.001,dt)*.0019,-.058,.039),1-exp(-10*dt))
      lastV=v;prev=speed
      chassis.rotation.x=brake+.0043*sin((v.wheel||0)*1.57)*min(1,abs(speed)*.17)
      chassis.position.y=dead?-.088:.009*sin((v.wheel||0)*.737)*min(1,abs(speed)*.14)
      driver.visible=!!v.driver&&!dead
      panes.visible=!dead
      body.material=dead?burnt:metal
      if(spare)spare.material=dead?burnt:metal
    }
    for(const {mount,wheel,front} of wheels){
      mount.visible=isClose
      if(!isClose)continue
      mount.rotation.y=front?v.steer||0:0
      wheel.rotation.x=(v.wheel||0)*.36/radius(jeep)
      const pos=mount.position
      contact.set(pos.x,0,pos.z).applyQuaternion(root.quaternion).add(root.position)
      const terrain=g.map?.ground?.(contact.x,contact.z)??v.y
      pos.y=radius(jeep)+clamp(terrain-contact.y,-.122,.132)
    }
  }
}
// Airborne dust and engine smoke use a fixed pool of world-space particles.
// Quads grow as they cool and remain behind after the source moves away.
function particulate(root,own,flake){
  const cap=108,geo=own(new T.PlaneGeometry(1,1))
  const mat=own(new T.MeshBasicMaterial({transparent:true,opacity:.42,map:flake,depthWrite:false}))
  const mesh=own(new T.InstancedMesh(geo,mat,cap))
  mesh.frustumCulled=false;mesh.userData.ignoreHits=true;mesh.count=0;mesh.renderOrder=3;root.add(mesh)
  const dust=seq(cap,()=>({p:new V(),age:0,ttl:0}))
  let head=0,time=0
  const pose=new T.Object3D(),color=new C(),atPoint=new V()
  const emit=(v,smoke,side)=>{
    const d=dust[head++%cap],x=smoke?.16:.84*side,z=smoke?-1.27:1.6
    const s=sin(v.yaw),c=cos(v.yaw)
    d.p.set(v.x+x*c+z*s,v.y+(smoke?1.1:.204),v.z-x*s+z*c)
    d.ttl=smoke?2.89:.74;d.age=0;d.smoke=smoke
    d.angle=head*13.143
    d.intensity=smoke?1:clamp(abs(v.speed)/23)
  }
  return (dt,camera,g,quality)=>{
    time-=dt
    if(time<0){
      time=quality?.056:.113
      for(const v of g.vehicles||[]){
        if(camera.position.distanceToSquared(atPoint.set(v.x,v.y,v.z))>240*240)continue
        if(abs(v.speed)>6){emit(v,false,-1);emit(v,false,1)}
        if(v.hp<116)emit(v,true,1)
      }
    }
    let count=0
    for(const d of dust)if(d.age<d.ttl){
      d.age+=dt
      const u=clamp(d.age/d.ttl)
      pose.position.copy(d.p)
      pose.position.y+=d.age*(d.smoke?1.54:.7)
      pose.position.x+=d.age*(.55+.41*sin(d.angle))
      pose.position.z+=d.age*.39*cos(d.angle)
      pose.quaternion.copy(camera.quaternion)
      pose.rotateZ(d.angle+u*1.06)
      const size=(d.smoke?3.68:1.98)*sqrt(u)*d.intensity*(1-u*u)
      pose.scale.setScalar(size)
      pose.updateMatrix()
      mesh.setMatrixAt(count,pose.matrix)
      mesh.setColorAt(count++,color.set(d.smoke?0x303538:0xbe9d76))
    }
    mesh.count=count;mesh.visible=!!count
    if(count)mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true
  }
}
export function createTransit(group){
  const root=child(group,'Transit')
  const resources=new Set()
  const own=r=>{resources.add(r);return r}
  const metal=own(enamel()),glass=own(enamel(true))
  const burnt=own(new T.MeshStandardMaterial({color:0x282728,metalness:.44,roughness:.83,side:T.DoubleSide}))
  const flare=own(maskTexture((x,y)=>Math.pow(max(0,1-sqrt(x*x+y*y)),2.61)))
  const disc=own(maskTexture((x,y)=>{
    const r=sqrt(x*x+y*y)
    return r>.992?0:(.19+(r>.925?.54:.06))*(.82+.18*cos(Math.atan2(x,y)*18+r*3))
  }))
  const shade=own(maskTexture((x,z)=>{
    const v=Math.pow(x*1.23,4)+Math.pow(z*1.11,4)
    return exp(-v*4.62)
  }))
  const shadow=own(new T.MeshBasicMaterial({map:shade,color:0x110e0d,opacity:.749,depthWrite:false,transparent:true,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}))
  const plane=makeTransport(root,own,metal,disc,flare)
  const flake=own(maskTexture((x,z)=>{
    const n=sin(14*x+12*z)*.57+sin(25*x-20*z)*.21+cos(7*x-16*z)*.29
    return max(0,1-sqrt(x*x+z*z))*(.98+.235*n)
  }))
  const particles=particulate(root,own,flake)
  const car=jeep=>{
    const a=buildCar(jeep)
    a.far=trafficShape(jeep)
    for(const geo of Object.values(a))own(geo)
    return a
  }
  const assets={metal,glass,burnt,shadow,wreck:burnt,sheet:own(new T.PlaneGeometry(1,1)),jeep:car(true),sedan:car(false)}
  const rigs=[]
  return {
    update(dt,camera,g,quality){
      root.visible=g.mode==='br'
      if(!root.visible)return
      plane(dt,camera,g.plane,g.map,g.graphics?.distance??(quality?800:400))
      const vehicles=g.vehicles||[]
      for(let i=rigs.length;i<vehicles.length;i++)rigs.push(makeCar(root,assets,vehicles[i]))
      for(let i=0;i<rigs.length;i++)rigs[i](vehicles[i],camera,g,quality,dt)
      particles(dt,camera,g,quality)
    },
    dispose(){
      root.removeFromParent()
      for(const o of resources)o.dispose()
      resources.clear();rigs.length=0
    }
  }
}

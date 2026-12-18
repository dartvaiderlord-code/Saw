import {edgeDistances,finishEdges} from './material-finish.js'
import {northernPrint,gallerySurface,lightBridges,gallerySculpture} from './bastion-gallery.js'
import {alpinePrint} from './bastion-prints.js'
import {fixtureModel} from './bastion-detail.js'
import {createWinter} from './bastion-winter.js'
import {radiance,roomsGLSL,lightingGLSL} from './bastion-light.js'
import {envelope,builtForm,facadeGLSL,insideGLSL} from './bastion-facade.js'
import {bespoke,dressRooms} from './bastion-art.js'
// Белый перевал. All structural faces are sourced from the collision model,
// including the surviving fragments of breakable partitions and hatches.
import * as T from './lib/three.module.min.js'
const PI=Math.PI,TAU=2*PI,cos=Math.cos,sin=Math.sin
const ink=0x293642, gold=0xe5ae62, rust=0xb74324,blue=0x17748b,
      metal=0x78878b, plaster=0xe5dcbd, dark=0x182027, cream=0xffebc5
const cube=new T.BoxGeometry(1,1,1)
const memo=new Map()
function color(c){if(!memo.has(c))memo.set(c,new T.Color(c));return memo.get(c)}
function rng(s=831){return ()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296)}
class Layer {
  constructor(){this.xyz=[];this.n=[];this.rgb=[];this.uv=[];this.k=[];this.faces=[];this.boxes=[]}
  v(x,y,z,u,v,w,c,kind,s=0,t=0){
    this.xyz.push(x,y,z);this.n.push(u,v,w);this.rgb.push(c.r,c.g,c.b)
    this.uv.push(s,t);this.k.push(kind)
  }
  box(x,y,z,w,h,d,col,kind=0,angle=0){
    const {position:p,normal:n}=cube.attributes,m=this.xyz.length/3,C=cos(angle),S=sin(angle),c=color(col)
    this.boxes.push(m,w,h,d)
    for(let j=0;j<p.count;j++){
      const a=p.getX(j)*w,b=p.getZ(j)*d
      this.v(x+a*C+b*S,y+p.getY(j)*h,z-a*S+b*C,n.getX(j)*C+n.getZ(j)*S,n.getY(j),-n.getX(j)*S+n.getZ(j)*C,c,kind)
    }
    for(const i of cube.index.array)this.faces.push(i+m)
  }
  quad(a,b,c,d,col,kind=0,s=0,t=0,w=1,h=1){
    const m=this.xyz.length/3
    const A=new T.Vector3().fromArray(a)
    // A doubled triangle can be submitted as (a,b,c,c) or (c,c,b,a).
    // For the reversed face use the second triangle, not a zero normal.
    const n=new T.Vector3().fromArray(b).sub(A).cross(new T.Vector3().fromArray(d).sub(A))
    if(n.lengthSq()<1e-20)n.fromArray(c).sub(A).cross(new T.Vector3().fromArray(d).sub(A))
    if(n.lengthSq()<1e-20)return
    n.normalize()
    const co=color(col)
    for(const [p,u,v] of [[a,s,t],[b,s+w,t],[c,s+w,t+h],[d,s,t+h]])this.v(...p,n.x,n.y,n.z,co,kind,u,v)
    this.faces.push(m,m+1,m+2,m,m+2,m+3)
  }
  pole(p,q,r,c,k=3,sides=6,taper=1){
    const a=new T.Vector3(...p),b=new T.Vector3(...q),v=b.clone().sub(a).normalize()
    const x=v.clone().cross(Math.abs(v.y)>.92?new T.Vector3(0,0,1):new T.Vector3(0,1,0)).normalize(),z=x.clone().cross(v)
    let last,top
    for(let i=0;i<=sides;i++){
      const f=TAU*i/sides
      const radial=x.clone().multiplyScalar(cos(f)*r).addScaledVector(z,sin(f)*r)
      const P=radial.clone().add(a).toArray(),Q=radial.multiplyScalar(taper).add(b).toArray()
      if(i)this.quad(last,top,Q,P,c,k)
      last=P;top=Q
    }
  }
  draw(group,material,shadow=true,ignore=false){
    if(!this.xyz.length)return
    const geo=new T.BufferGeometry()
    for(const [id,data,num] of [['position',this.xyz,3],['normal',this.n,3],['color',this.rgb,3],['skin',this.k,1],['uv',this.uv,2]]){
      geo.setAttribute(id,new T.Float32BufferAttribute(data,num))
    }
    geo.setIndex(this.faces)
    if(material.userData.edgeFinish)edgeDistances(geo,this.boxes)
    const part=new T.Mesh(geo,material)
    part.castShadow=shadow;part.receiveShadow=true;part.userData.ignoreHits=ignore
    group.add(part)
    return part
  }
}

// Keep all physical silhouettes in the common depth / shadow batch. Tiny
// indoor fittings have short visibility across these enclosed floors and
// can be culled in neighbourhoods without breaking cover or bullet tracers.
class Shell extends Layer{
  constructor(){
    super()
    this.trim=new Map()
  }
  near(x,y,z){
    const X=Math.round(x/14)*14,Y=Math.floor(y/3.6),Z=Math.round(z/12)*12,key=X+128*Z+65536*Y
    let tile=this.trim.get(key)
    if(!tile){
      tile={x:X,y:Y,z:Z,layer:new Layer()}
      this.trim.set(key,tile)
    }
    return tile.layer
  }
  box(x,y,z,w,h,d,c,k=0,angle=0){
    if(k!==1&&k!==2&&k<15&&y<10.763&&Math.abs(x)<33.89&&Math.abs(z)<19.89&&
       Math.min(w,h,d)<.145&&Math.max(w,h,d)<4.04){
      this.near(x,y,z).box(x,y,z,w,h,d,c,k,angle)
    }else super.box(x,y,z,w,h,d,c,k,angle)
  }
  finish(group,material){
    super.draw(group,material)
    for(const tile of this.trim.values()){
      tile.mesh=tile.layer.draw(group,material,false,true)
      delete tile.layer
    }
    for(const key of ['xyz','n','rgb','uv','k','faces','boxes'])delete this[key]
  }
  update(camera,high,reach){
    const p=camera.position
    for(const t of this.trim.values()){
      const dy=Math.abs(p.y-t.y*3.6-1.74)
      t.mesh.visible=dy<(t.y<0?5.24:7.2)&&Math.hypot(p.x-t.x,p.z-t.z,dy*1.9)<Math.min(reach,high?45:31)
    }
  }
}

let loaded
async function textures(){
  if(!loaded)loaded=Promise.all(['ochre','woodgrain','br-concrete','paving','grime','patina','br-sky','flaked','br-cliff','br-castle_wall_slates'].map(async name=>{
    const t=await new T.TextureLoader().loadAsync(new URL('./assets/'+name+'.webp',import.meta.url).href)
    t.wrapS=T.RepeatWrapping;t.wrapT=name==='br-sky'?T.ClampToEdgeWrapping:T.RepeatWrapping
    if(name==='br-sky')t.colorSpace=T.SRGBColorSpace
    t.anisotropy=name==='br-sky'?1:4
    return t
  }))
  return loaded
}
// One trilinear lookup replaces many lights on the walls and market stalls.
// The volume stores a square-root encoding, with four samples per vertical metre.
function lightField(lamps){
  const n=256,h=32,step=96/n,data=new Uint8Array(n*n*h);
  for(const [x,y,z,flux,r] of lamps){
    const c=(v)=>Math.max(0,Math.min(n,Math.floor((v+48)/step)));
    const lo=c(x-r),hi=c(x+r),depth=c(z+r);
    for(let k=c(z-r);k<depth;k++){
      const dz=(k+.5)*step-48-z;
      for(let j=Math.max(0,Math.floor((y-r)*4));j<Math.min(h,Math.ceil((y+r)*4));j++){
        const dy=(j+.5)*.25-y,d=dy*dy+dz*dz;
        if(d>r*r)continue;
        const base=(k*h+j)*n;
        for(let i=lo;i<hi;i++){
          const dx=(i+.5)*step-48-x;
          const d2=dx*dx+d;
          if(d2>=r*r)continue;
          const k=1.-d2/(r*r),a=flux*k*k/(d2+.19);
          const old=data[base+i];
          data[base+i]=Math.min(255,Math.round(Math.sqrt(old*old+a*21100)));
        }
      }
    }
  }
  const vol=new T.Data3DTexture(data,n,h,n);
  vol.format=T.RedFormat;vol.type=T.UnsignedByteType;
  vol.minFilter=vol.magFilter=T.LinearFilter;
  vol.unpackAlignment=1;vol.needsUpdate=true;
  return vol;
}

// Four storeys of softened contact shadows, independent of screen resolution.
function contact(map){
  const a=document.createElement('canvas')
  a.width=1024;a.height=4096
  const p=a.getContext('2d');p.fillStyle='#fff';p.fillRect(0,0,1024,4096)
  p.scale(10,10)
  for(const b of map.blocks){
    if(['floor','step','panel'].includes(b.kind))continue
    const level=Math.round(b.low/3.6)
    if(level>2||Math.abs(b.low-level*3.6)>.2)continue
    for(let i=1;i<=12;i++){
      const pad=.006*i*i
      p.fillStyle='rgba(0,0,0,.052)'
      p.beginPath()
      p.roundRect(51.2+b.x-b.w*.5-pad,51.2+(level+1)*102.4+b.z-b.d*.5-pad,b.w+2*pad,b.d+2*pad,pad)
      p.fill()
    }
  }
  // Aisle wear and smeared boot tracks are baked per floor. The same
  // mask applies to removable decking, so a breach clears the stains too.
  const r=rng(317)
  function smudge(x,z,u,v,angle,opacity){
    p.beginPath();p.ellipse(x,z,u,v,angle,0,TAU)
    p.fillStyle='rgba(11,18,21,'+opacity+')';p.fill()
  }
  for(let level=-1;level<3;level++){
    p.save();p.translate(51.2,51.2+(level+1)*102.4)
    for(const d of map.doors)if(d.y===3.6*level){
      const t=d.axis==='x'?1:0
      for(let j=-5;j<6;j++){
        const k=(r()-.5)*.185+(j%2?.17:-.17),u=.282*j
        const x=d.x+(t?u:k),z=d.z+(t?k:u)
        smudge(x,z,.068,.108,t*1.57+r()*.216,.086)
        smudge(x+.103*t,z+.103*(1-t),.061,.052,t*1.57,.087)
      }
    }
    if(!level)for(const s of [-1,1])for(const j of [-1,1]){
      p.strokeStyle='#15160f20';p.lineWidth=.131
      p.beginPath();p.moveTo(37*j,13*s)
      p.bezierCurveTo(17*j,12*s,27*j,32*s,4*j,31*s);p.stroke()
      p.beginPath();p.moveTo(37*j,15*s)
      p.bezierCurveTo(19*j,14*s,28*j,33.55*s,4*j,32.73*s);p.stroke()
    }
    for(let i=0;i<264;i++){
      const x=(r()-.5)*(level?51:76),z=(r()-.5)*(level?40:78)
      const angle=r()*TAU
      for(let j=0;j<11;j++)smudge(x+(r()-.5)*.33,z+(r()-.5)*.36,.011+r()*.104,.011+r()*.046,angle,r()*.157)
    }
    p.restore()
  }
  return new T.CanvasTexture(a)
}
function surface(maps,ao,lamps,high,clock,map){
  const mat=new T.MeshLambertMaterial({vertexColors:true})
  mat.userData.edgeFinish=true
  mat.customProgramCacheKey=()=>map.variant===1?'northern-gallery':'white-pass'
  mat.onBeforeCompile=sh=>{
    for(const [i,key] of ['wallTex','timber','cement','paving','oxide','patina','clouds','weathered','rock'].entries())sh.uniforms[key]={value:maps[key==='rock'?9:i]}
    Object.assign(sh.uniforms,{summit:{value:maps[10]},aoMapB:{value:ao},lampGrid:{value:lamps},tier:high,emberClock:clock})
    const vars='varying vec3 P,N;varying float K;varying vec2 chart;\n'
    sh.vertexShader=vars+'attribute float skin;\n'+sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      P=position;N=normal;K=skin;chart=uv;`)
    sh.fragmentShader=vars+`
    uniform sampler2D wallTex,timber,cement,paving,oxide,patina,clouds,weathered,rock,aoMapB,summit;
    uniform highp sampler3D lampGrid;
    uniform float tier,emberClock;
    float mortar(vec2 p,float w){
      vec2 t=abs(fract(p)-.5);
      vec2 edge=smoothstep(vec2(.5-w)-max(fwidth(p),vec2(.0001)),vec2(.5-w),t);
      return max(edge.x,edge.y);
    }
    `+sh.fragmentShader.replace('#include <normal_fragment_maps>',`
      vec2 st=abs(N.y)>.58?P.xz:vec2(abs(N.x)>.5?P.z:P.x,P.y);
      float level=clamp(floor((P.y+.017)/3.6),-1.,2.),fh=P.y-level*3.6;
      vec2 ext=P.xz+N.xz*.037;
      float inside=${insideGLSL(map)};
      float exterior=1.-inside;
      vec2 uvAO=vec2(.5,5./8.-level/4.)+P.xz*vec2(1./102.4,-1./409.6);
      float ao=texture2D(aoMapB,uvAO).r;
      ao=mix(ao,1.,smoothstep(.01,.69,fh)+step(10.79,P.y)*(1.-smoothstep(.01,.69,fh)));
      float dirt=texture2D(oxide,st*.242).r;
      float bump=texture2D(patina,st*.72).r;
      float abrasion=smoothstep(.611,.784,(1.-dirt)*.39+bump*.61);
      // Plaster, paint, floor finish and the colour temperature of fixtures
      // are tied to the room, not to a particular viewing direction.
${roomsGLSL}
      float spec=.05;
      vec3 c=diffuseColor.rgb;
${facadeGLSL}
      }else if(K>13.5){
        // These markings are projected from the whole panel, so they tear
        // with the cells instead of reappearing on the sides of each cut.
        float h=fract(st.y*4.527);
        c*=texture2D(timber,st.yx*vec2(.487,.327)).rgb*2.77;
        c*=.57+.57*smoothstep(.0,.071,h);
        vec2 halfSpan=abs(chart-.5);
        float margin=.5-max(halfSpan.x,halfSpan.y);
        float seam=1.-smoothstep(.036,.042,margin);
        float stripe=step(.523,fract((st.x+st.y)*3.617));
        vec3 stencil=mix(vec3(.046,.027,.014),vec3(1.,.391,.028),stripe);
        c=mix(c,stencil,seam*(.91-.18*dirt));
        if(abs(N.y)>.6){
          float ridge=abs(chart.y+.664*halfSpan.x-.614);
          float second=abs(chart.y+.664*halfSpan.x-.763);
          if(min(ridge,second)<.031&&halfSpan.x<.223)c=mix(c,vec3(1.,.412,.024),.849);
        }else{
          // Paired screw rows and splintered veneer belong to the panel.
          // Facings vary by storey and use a common worn orange cut mark.
          float weather=clamp((bump-.25)*1.82+.23*dirt,.0,1.);
          vec3 inlay=level<-.5?vec3(.17,.11,.078):level<.5?vec3(.047,.158,.136):
                     level<1.5?vec3(.304,.069,.022):vec3(.043,.099,.159);
          vec2 uv=vec2(fract(chart.x*4.),chart.y);
          float stop=abs(uv.x-.5);
          float joint=1.-smoothstep(.482,.5,stop);
          float wash=1.-smoothstep(.254,.289,chart.y);
          vec3 aged=mix(c,inlay*(.36+1.07*bump),wash*.79);
          if(halfSpan.y<.45&&halfSpan.x<.475){
            c=aged*mix(.507,1.,joint)*(.952+.072*fract(floor(chart.x*4.)*.729));
            float nick=abs(chart.y-.271);
            if(nick<.012||abs(nick-.022)<.002)c=mix(c,vec3(.623,.359,.137),weather);
            if(abs(halfSpan.y-.416)<.004)c*=.517;
            vec2 bolt=vec2((stop-.442)*3.6,(fract(chart.y*11.)-.5));
            float distBolt=length(bolt);
            if(distBolt<.047)c=vec3(mix(.057,.416,1.-smoothstep(.017,.024,distBolt)));
            float edge=max(halfSpan.x,.86*halfSpan.y);
            if(abs(edge-.101)<.006)c=mix(c,inlay,weather*.862);
            float crossMark=abs(halfSpan.x*.925-halfSpan.y);
            if(crossMark<.013&&halfSpan.x<.076)c=mix(c,vec3(.758,.168,.007),.62+weather*.376);
            if(halfSpan.y>.36&&halfSpan.y<.382&&halfSpan.x<.124)c=mix(c,inlay,weather*.78);
          }
        }
      }else if(K>12.5){
        c=vec3(.037,.009,.003);
      }else if(K>11.5){
        c=vec3(.23,.13,.05)*(.6+.5*dirt);
      }else if(K>10.5){
        // Wind-blown cornices have grey translucent ice under fresh powder.
        float drift=texture2D(oxide,st*vec2(.33,1.82)).g;
        float frost=texture2D(patina,st*2.7).r;
        c*=mix(vec3(.48,.62,.768),vec3(.97,.989,1.03),smoothstep(.15,.64,drift*.64+.36*bump+.26*N.y));
        c*=.85+.28*frost;
        spec=.37;
      }else if(K>9.5){
        vec3 grey=texture2D(rock,st*vec2(.362,.367)).rgb;
        c*=pow(grey,vec3(2.22))*1.743;
        bump=grey.r;
      }else if(K>8.5){
        vec2 board=chart;
        float plank=floor(board.y);
        float dt=fract(board.y);
        float joint=smoothstep(.0,.057,dt)*(1.-smoothstep(.948,1.,dt));
        c*=texture2D(timber,vec2(board.y*.101+fract(plank*1.768),board.x*.716)).rgb*2.89;
        c*=.39+joint*.71+.094*sin(plank*8.33);
        float u=abs(board.x-.5);
        float stroke=abs((board.y*.063+u*.689)-.54);
        if((stroke<.047||abs(stroke-.169)<.032)&&u<.374&&bump<.743)c=mix(c,vec3(.928,.482,.067),.806);
        if(abs(u-.439)<.018)c*=.632;
        float bolt=length(vec2((u-.439)*11.,dt-.49));
        if(bolt<.102)c=mix(vec3(.132),vec3(.529),1.-smoothstep(.0,.187,bolt));
      }else if(K<.5){
        c*=.65+.56*bump;
      }else if(K<1.5){
        float base=texture2D(wallTex,st*.429).r;
        float face=abs(N.y);
        bool stone=exterior>.5?level<.5||mod(floor(st.x/4.4),4.)==1.:
          (level<.5?cell!=3.&&cell!=1.:level<1.5?cell==2.||cell==5.:cell==5.);
        bool cedar=exterior>.5||fh<1.132||(level>.5&&level<1.5&&(cell<1.||cell==4.));
        vec2 grain=vec2(st.y*.363,st.x*.298);
        float board=fract(st.y*4.298);
        float start=floor(st.y*4.298);
        grain.x+=fract(start*.673)*.893;
        vec3 wood=texture2D(timber,grain).rgb;
        wood*=wood*vec3(1.491,.747,.339)*(.938+.182*cos(start*6.47));
        wood*=.744+.293*smoothstep(.018,.074,board);
        if(face<.5){
          if(stone){
            vec3 grey=texture2D(rock,st*.331).rgb;
            bump=grey.r;
            c=pow(grey,vec3(2.063))*vec3(1.227,1.226,1.281);
          }else if(cedar){
            c=wood;
            if(interior&&fh<1.132)c*=vec3(.671,.661,.74);
          }else{
            c*=vec3(1.139,1.111,1.16)*(.376+base*.789);
            if(cell==3.)c*=vec3(.641,.857,.911);
          }
          if(interior){
            if(level<-.5){
              vec2 brick=vec2(st.x*2.644,st.y*6.312);
              brick.x+=.5*mod(floor(brick.y),2.);
              vec3 brickColor=vec3(.334,.119,.052)*(.261+base*1.324);
              brickColor*=.756+.459*fract(dot(floor(brick),vec2(5.739,3.387)));
              c=mix(brickColor,vec3(.131,.113,.093),mortar(brick,.046));
              if(cell==1.||cell==4.)c=c*.627+vec3(.06,.11,.124)*bump;
              if(fh<1.012)c*=vec3(.513,.524,.624);
              if(abs(fh-1.078)<.048)c=vec3(.069,.077,.079);
            }else if(level<.5){
              if(fh<1.12)c=mix(c,skirt*(.53+.65*bump),.59);
              float lines=abs(fh-2.737);
              if(lines<.074)c*=vec3(.21,.493,.481);
              if(lines<.018)c=mix(c,vec3(.529,.411,.183),.74);
            }else if(level<1.5){
              if(!stone&&!cedar)c=mix(c,vec3(.381,.093,.042)*(.87+base*.46),.74);
              if(fh<1.12&&fh>.091&&!stone){
                float groove=abs(fract(st.x*1.414)-.5);
                float inset=min((.46-groove)*.664,min(fh-.196,.993-fh));
                c*=inset>.01?.873:1.;
                c*=1.-.739*(1.-smoothstep(.007,.016,abs(inset)));
                c*=1.+.376*(1.-smoothstep(.006,.012,abs(inset-.041)));
              }
            }else{
              if(!stone&&fh>1.104){
                vec2 printUV=abs(fract(st*vec2(4.37,3.071))-.5);
                float damask=abs(printUV.x+printUV.y-.414);
                vec3 indigo=vec3(.037,.144,.221);
                if(cell==1.||cell==3.||cell==4.)c=mix(c,indigo*(.796+.741*base),.924);
                else c*=vec3(.907,.959,1.066);
                c*=1.-.14*(1.-smoothstep(.011,.032,damask));
              }
              if(fh>2.987)c=mix(c,wood,.71);
              if(fh<1.12)c*=vec3(.597,.634,.731);
            }
            if(abs(fh-1.104)<.025)c=skirt*1.89;
            c*=.47+.53*smoothstep(.07,.112,fh);
            c*=.51+.49*smoothstep(0.,.61,fh);
            c*=1.-.36*smoothstep(2.794,3.378,fh);
          }
        }else c*=.67+.52*base;
      }else if(K<2.5){
        vec2 t=st*.353;
        vec3 a=texture2D(paving,t).rgb;
        vec2 floorUV=st*tileFreq;
        if(level<.5)floorUV.x+=mod(floor(floorUV.y),2.)*.5;
        vec3 tile=c*(.357+texture2D(cement,t).r*1.471);
        if(interior&&level<.5){
          tile*=vec3(.393,.512,.7);
          float slab=fract(sin(dot(floor(floorUV),vec2(17.697,39.066)))*843.119);
          tile*=.842+.37*slab;
          if(abs(abs(room.y)-.975)<.031&&abs(room.x)<9.512)tile=vec3(.488,.312,.089);
        }
        tile*=1.-mortar(floorUV,.006)*.346;
        tile*=1.-.053*mod(floor(floorUV.x)+floor(floorUV.y),2.);
        c=mix(c*a*2.23,tile,inside);spec=.48;
        if(N.y>.61&&interior){
          if(parquet>.0){
            vec2 uv=vec2((st.x-st.y)*3.08,(st.x+st.y)*.413);
            float plank=floor(uv.x);
            uv.y+=fract(plank*.538);
            vec3 stain=texture2D(timber,vec2(uv.x*.048,uv.y*.884)).rgb;
            c=mix(c,stain*stain*vec3(1.4,.717,.352)*(.886+.179*sin(plank*3.))* (1.-mortar(uv,.006)*.476),parquet);
          }
          if(carpet>.0){
            vec2 inset=abs(vec2(mod(abs(P.x)+3.125,6.25)-3.125,abs(P.z)-6.));
            float border=max(inset.x*.3676,inset.y*.289);
            if(level>1.5&&abs(room.y)<2.74&&abs(room.x)<9.33)border=abs(P.z)*.653;
            vec3 fabric=skirt*(.456+.43*bump+.191*dirt);
            if(level>1.5){
              float woven=sin(st.x*168.)*sin(st.y*179.);
              fabric*=1.+.058*woven;
              vec2 pattern=abs(fract((st+vec2(.76,.1))*1.157)-.5);
              float diamonds=abs(pattern.x+pattern.y-.388);
              if(diamonds<.044)fabric+=vec3(.045,.056,.057);
              if(abs(border-.814)<.013||abs(border-.891)<.007)fabric+=vec3(.419,.219,.095);
            }
            float piping=min(abs(border-.997),abs(border-.954));
            if(piping<.009)fabric+=vec3(.246,.151,.056);
            if(border<1.) {
              vec2 motif=abs(fract((st+.23)*2.43)-.5);
              float chevron=abs(motif.x+motif.y-.41);
              float rim=abs(border-.864);
              fabric+=vec3(.471,.262,.074)*(.11+.57*(1.-smoothstep(.001,.014,rim)))*step(chevron,.112);
              c=mix(c,fabric,carpet);spec=.057;
            }
          }
        }
        if(interior&&level<-.5&&N.y>.5){
          c=texture2D(cement,st*.234).rgb*vec3(.416,.407,.421)*(.623+.547*bump);
          c*=1.-mortar(st*.583,.007)*.284;
        }
        if(inside>.5&&N.y<-.7){
          vec3 grain=texture2D(timber,st*vec2(.34,.28)).rgb;
          c=grain*grain*vec3(1.687,1.069,.774)*(1.-mortar(st*vec2(.13,5.9),.023)*.449);
          if(level<.5)c=vec3(.271,.275,.294)*(.782+.638*bump)*(1.-mortar(st*.717,.004)*.478);
          if(level>1.5)c=mix(c,vec3(.81,.716,.549)*(.826+.436*dirt),.69);
        }
        if(!interior&&N.y>.5&&P.y>2.9){
          vec2 deck=st*vec2(.48,6.11);
          float wear=texture2D(oxide,P.xz*.169).r;
          float edge=fract(deck.y);
          float joint=smoothstep(.0,.067,edge);
          float n=fract(floor(deck.y)*.693);
          float stripe=texture2D(timber,deck.yx*vec2(.049,.758)+n).r;
          vec3 wood=vec3(.419,.251,.148)*stripe*(.872+.284*n)*(.411+.619*joint);
          float dust=smoothstep(.402,.687,wear*.74+.302*dirt);
          c=mix(wood,vec3(.871,.911,.962)*(.74+.45*bump),dust);
          if(P.y>=10.79)c=vec3(.897,.949,1.)*(.914+.169*bump);
          spec=.181;
        }
      }else if(K<3.5){
        c*=.221+1.38*bump;
        c=mix(c,vec3(.2,.087,.039),abrasion*.6);
        spec=.56;
      }else if(K<4.5){
        c*=texture2D(timber,st.yx*vec2(.53,.328)).rgb*2.52;
      }else if(K<5.5){
        float h=fract(st.y*4.4);
        c*=texture2D(timber,st.yx*vec2(.37,.247)).rgb*2.84;
        c*=.52+.45*smoothstep(.0,.068,h);
        float gap=abs(fract(st.x*1.082)-.5);
        float nail=length(vec2(gap,h-.41)*vec2(5.2,1.));
        c*=1.-.68*(1.-smoothstep(.029,.072,nail));
        c*=.76+.24*smoothstep(0.,.24,fh);
      }else if(K<6.5){
        float h=fract(st.x*5.6);
        c*=mix(.52,1.,step(.052,h))+.37*step(.92,h);
        c*=.3+1.36*bump;
        float scratch=texture2D(oxide,st*vec2(.363,2.317)).r;
        c=mix(c,vec3(.357,.106,.061),smoothstep(.632,.747,dirt*.57+.47*scratch)*.579);
        spec=.51;
      }else if(K<7.5){
        c*=texture2D(rock,st*.140).rgb*1.54;
      }else if(K<8.5){
        c*=texture2D(cement,st*.316).rgb*2.69;
      }
${map.variant===1?gallerySurface:''}
      c*=K>10.5?1.:.703+.446*dirt;
      diffuseColor.rgb=c*mix(1.,ao,1.-step(10.79,P.y));
      float microHeight=0.;
      if(tier>.5){
        float pores=texture2D(oxide,st*mat2(2.12,-.47,.47,2.12)).r;
        float closeUp=1.-smoothstep(2.,9.,length(vViewPosition));
        float porous=1.-smoothstep(.15,.55,spec);
        float relief=mix(.0015,.0048,porous);
        if(K==10.||K==16.||K==7.)relief=.021;
        // The contour of a displaced board, chip or tile stays locked to
        // its painted detail while the player turns or changes FOV.
        microHeight=relief*(.65*bump+.44*dot(c,vec3(.21,.72,.07)))+.0012*pores*closeUp;
        diffuseColor.rgb*=1.+clamp(pores-.48,-.29,.29)*(.16+.27*porous)*closeUp;
      }
    `).replace('#include <opaque_fragment>',lightingGLSL)
    finishEdges(sh,{
      tier:'tier',radius:'K==2.?.001:mix(.016,.006,spec)',height:'microHeight',
      roughness:'.76-.49*spec+.27*(dirt-.5)',
      metal:'(K==3.||K==6.||K==17.)?.66:0.',
      sun:'vec3(-68.,40.,34.)',wear:'K==2.?0.:.12+.32*conductor+.19*abrasion'
    })
  }
  return mat
}

function antenna(t,lit,x,y,z,w,height){
  const at=(i,h)=>[x+cos(i*TAU/3)*w*(1-.78*h),y+h*height,z+sin(i*TAU/3)*w*(1-.78*h)]
  for(let i=0;i<3;i++)for(let j=0;j<10;j++){
    const a=at(i,j*.1),b=at(i,(j+1)*.1),c=at(i+1,j*.1),d=at(i+1,(j+1)*.1)
    const paint=j%4<2?cream:rust
    t.pole(a,b,.079,paint,3,6)
    t.pole(a,c,.046,paint,3,5)
    t.pole(a,d,.036,paint,3,5)
    t.pole(b,c,.036,paint,3,5)
    if(j===5||j===8)t.box(a[0],a[1],a[2],.34,1.26,.21,cream,3,i*TAU/3)
  }
  t.pole([x,y+height*.91,z],[x,y+height+1.96,z],.079,metal)
  lit.box(x,y+height+1.92,z,.18,.23,.18,0xff3118)
}
function fern(t,x,y,z,r,rand){
  for(let k=0;k<16;k++){
    const a=rand()*TAU,w=.095+rand()*.19,h=(.231+rand()*.7)*r
    const c=[0x4b732c,0x799130,0x354e24,0x2f633c][k%4]
    const u=cos(a),v=sin(a),X=u*r*.53,Z=v*r*.53
    const A=[x,y,z],B=[x+X-v*w*.69,y+h,z+Z+u*w*.69],C=[x+X*1.56,y+h*.954,z+Z*1.56],D=[x+X+v*w*.69,y+h,z+Z-u*w*.69]
    t.quad(A,B,C,D,c);t.quad(A,D,C,B,c)
  }
}

function printShop(){
  const a=document.createElement('canvas')
  a.width=2048;a.height=4096
  const c=a.getContext('2d'),ink=new Layer(),dict=new Map()
  c.scale(.5,.5)
  const rand=rng(133)
  function tile(name,bg,fg){
    const key=name+'|'+bg+'|'+fg
    if(dict.has(key))return dict.get(key)
    const id=dict.size,x=id%8*512,y=Math.floor(id/8)*128
    c.fillStyle=bg;c.fillRect(x,y,512,128)
    c.fillStyle=c.strokeStyle=fg;c.lineWidth=3
    c.strokeRect(x+7,y+7,498,114)
    c.textAlign='center';c.textBaseline='middle'
    c.font='bold 82px Cond, sans-serif'
    c.fillText(name,x+256,y+63,460)
    for(let j=0;j<1324;j++){
      c.fillStyle=rand()>.4?'#1e242b27':'#fff7c61e'
      c.fillRect(x+rand()*512,y+rand()*128,rand()*6,rand()*3)
    }
    const uv=[x/4096+.0005,1-(y+128)/8192+.0002,.124,.0152]
    dict.set(key,uv);return uv
  }
  function label(name,x,y,z,nx,nz,size,bg='#17445a',fg='#ffedc3'){
    const at=(u,v)=>[x+nz*u*size,y+v*size*.25,z-nx*u*size]
    ink.quad(at(-.5,-.5),at(.5,-.5),at(.5,.5),at(-.5,.5),cream,0,...tile(name,bg,fg))
  }
  function finish(group){
    const map=new T.CanvasTexture(a)
    map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
    const m=new T.MeshLambertMaterial({map,emissiveMap:map,emissive:0x64615c})
    ink.draw(group,m,false,true)
    return map
  }
  return {label,finish}
}

// Face coordinates for a destructible piece, including the floor panels.
// u increases with x or z. v is world height on standing bulkheads.
function face(b,t){
  const X=b.axis==='x',Y=b.axis==='y'
  const span=X?b.d:b.w,rise=Y?b.d:b.h-b.low,thickness=X?b.w:Y?b.h-b.low:b.d
  const at=(u,v,j)=>[b.x+(X?j:u),Y?(b.low+b.h)*.5+j:b.low+v,b.z+(Y?v-b.d*.5:X?u:j)]
  const box=(u,v,j,w,h,d,c,k)=>t.box(...at(u,v,j),X?d:w,Y?d:h,Y?h:X?w:d,c,k)
  return {span,rise,thickness,at,box}
}

function shutter(p){return p.kind==='window'||p.kind==='door'}
function panelShape(t,map,panel){
  // Adjacent cells form individual planks. Their painted hazard stripes,
  // bolts and seams stay attached to each surviving board after impacts.
  if(shutter(panel)&&!panel.reinforced){
    const {span:L,rise:H,thickness:D,at,box}=face(panel,t)
    const {cols,rows,cells}=panel,sw=L/cols,sh=H/rows
    for(let j=0;j<rows;j++)for(let i=0;i<cols;){
      if(!cells[j*cols+i]){i++;continue}
      const start=i
      while(i<cols&&cells[j*cols+i])i++
      const first=t.xyz.length/3
      const x=(i+start)*sw*.5-L*.5,h=sh*(j+.5),width=(i-start)*sw
      box(x,h,0,width,sh-.006,D,0xbe8958,9)
      for(let n=first;n<t.xyz.length/3;n++){
        const coord=panel.axis==='x'?t.xyz[3*n+2]-panel.z:t.xyz[3*n]-panel.x
        t.uv[2*n]=coord/L+.5
        t.uv[2*n+1]=(t.xyz[3*n+1]-panel.low)/sh
      }
      const rand=rng(100*i+panel.id+70*j)
      for(const sign of [-1,1]){
        if(sign===-1&&!start||sign===1&&i===cols)continue
        const u=x+sign*width*.5
        for(let k=0;k<5;k++){
          const Y=(j+(k+.5)/5)*sh,Z=(rand()-.5)*D*.72
          const A=at(u,Y-sh*.109,Z-.022),B=at(u,Y+sh*.108,Z+.015),Q=at(u+sign*(rand()*.085+.012),Y,Z)
          t.quad(A,B,Q,Q,0x88512e);t.quad(B,A,Q,Q,0xbf905e)
        }
      }
    }
    return
  }
  for(const b of map.blocks){
    if(b.panel!==panel)continue
    const p=b.panel
    const first=t.xyz.length/3
    t.box(b.x,(b.h+b.low)*.5,b.z,b.w,b.h-b.low,b.d,p.reinforced?0x456171:p.axis==='y'?0xc99961:0xd4a471,p.reinforced?6:14)
    if(!p.reinforced)for(let i=first;i<t.xyz.length/3;i++){
      t.uv[2*i]=.5+(p.axis==='x'?(t.xyz[i*3+2]-p.z)/p.d:(t.xyz[i*3]-p.x)/p.w)
      t.uv[2*i+1]=p.axis==='y'?.5+(t.xyz[i*3+2]-p.z)/p.d:(t.xyz[i*3+1]-p.low)/(p.h-p.low)
    }
  }
  {
    const b=panel
    const {span:L,rise:H,thickness:D,at,box}=face(b,t)
    if(!b.removed){
      for(const s of [-1,1]){
        const j=s*(D/2+.009)
        if(b.reinforced){
          for(const f of [.14,.49,.84]){
            box(0,H*f,j,L,.127,.051,ink,3)
            box(0,H*f,j+s*.031,L,.042,.012,rust,3)
            for(let i=-L*.5+.13;i<L*.5;i+=.334)box(i,H*f,j+s*.035,.051,.051,.022,metal,3)
          }
          for(const q of [-1,1]){
            box(q*L*.403,H/2,j+s*.069,.18,H,.057,0xab351b,3)
            box(q*L*.403,H/2,j+s*.113,.052,H,.04,0x4b3a2d,3)
            for(const f of [.16,.48,.82])box(q*L*.403,H*f,j+s*.15,.234,.282,.051,0x303639,3)
          }
        }else{
          for(const q of [-1,1]){
            box(q*(L*.5-.139),H*.5,j,.076,H,.021,0x885838,4)
            for(let i=.18;i<H;i+=.405){
              const u=q*(L*.5-.139),d=j+s*.024
              const pos=(v,w)=>at(u+v*.018,i+w*.018,d)
              t.quad(pos(-1,-1),pos(1,-1),pos(1,1),pos(-1,1),ink,3)
              t.quad(pos(-1,1),pos(1,1),pos(1,-1),pos(-1,-1),ink,3)
            }
          }
        }
      }
    }else if(b.removed<b.cols*b.rows){
      const du=L/b.cols,dv=H/b.rows
      const solid=(i,j)=>i>=0&&j>=0&&i<b.cols&&j<b.rows&&b.cells[j*b.cols+i]
      // Braces are clipped against surviving cells. A bullet through a
      // panel no longer makes all of its intact metalwork disappear.
      for(const sign of [-1,1]){
        const col=Math.max(0,Math.min(b.cols-1,Math.floor(b.cols*(.5+sign*.397))))
        const u=(col+.5)*du-L/2,width=Math.min(du*.9,b.reinforced?.147:.061)
        for(let row=0;row<b.rows;){
          if(!solid(col,row)){row++;continue}
          const start=row
          while(row<b.rows&&solid(col,row))row++
          for(const s of [-1,1]){
            const d=s*(D/2+.011),v=(start+row)*dv/2,len=(row-start)*dv
            box(u,v,d,width,len,.027,b.reinforced?0x993721:0x794729,b.reinforced?3:4)
            for(let i=start+1;i<row;i+=4)box(u,(i+.5)*dv,d+s*.019,.031,.041,.016,ink,3)
          }
        }
      }
      // Only a severed edge gets fibers or peeled metal. Fully opened
      // doorways have no surviving braces, handles, or protruding edges.
      for(let j=0;j<b.rows;j++)for(let i=0;i<b.cols;i++){
        if(!solid(i,j))continue
        const a=(i+.5)*du-L*.5,h=(j+.5)*dv
        for(const [dui,dvi] of [[1,0],[0,1],[-1,0],[0,-1]]){
          if(i+dui<0||j+dvi<0||i+dui>=b.cols||j+dvi>=b.rows||solid(i+dui,j+dvi))continue
          const r=rng(375181+33233*i+61443*j+135255*dui+18171*dvi)
          // Fold two lips of the exposed skin in different directions.
          const cut=(u,v,s)=>at(a+dui*(du*.5+v)-dvi*u*du,h+dvi*(dv*.5+v)+dui*u*dv,s)
          for(const side of [-1,1]){
            const front=side*(D*.5+.002)
            const A=cut(-.51,-.026,front),B=cut(.51,-.026,front)
            const C=cut(.43,.021+r()*.022,front*(.72+r()*.58))
            const Q=cut(-.47,.013+r()*.024,front*(.76+r()*.69))
            const ink=b.reinforced?0x242e39:0x68432a
            const heat=b.reinforced?0x211d1c:0x614024
            const edge=cut(-.471,-.054-r()*.064,front),point=cut(.372,-.094-r()*.029,front)
            t.quad(edge,point,B,A,heat);t.quad(A,B,point,edge,heat)
            t.quad(A,B,C,Q,ink);t.quad(B,A,Q,C,ink)
          }
          for(let n=-1;n<=1;n++){
            const splinter=.011+r()*.045,u=a+dui*du*.5+n*dvi*du*.317,v=h+dvi*dv*.5+n*dui*dv*.317
            const A=at(u-dvi*du*.118,v-dui*dv*.118,-D*.417),B=at(u+dvi*du*.142,v+dui*dv*.142,D*.411)
            const C=at(u-dvi*du*.073+dui*splinter,v-dui*dv*.077+dvi*splinter,D*.091)
            const tint=b.reinforced?metal:r()>.33?0xa06b3f:0x683916
            t.quad(A,B,C,C,tint)
            t.quad(B,A,C,C,tint)
          }
        }
      }
    }
  }
}

// Undamaged walls use a single draw call. Detach only the changed parts
// when the first shot cuts a panel, subsequent damage updates that mesh.
function panels(group,map,material,siteMaterial){
  const t=new Layer(),mark=new Layer(),parts=[]
  for(const p of map.panels){
    const start=t.faces.length
    panelShape(t,map,p)
    parts.push({p,start,end:t.faces.length,revision:p.changed,prior:p.cells.slice(),removed:p.removed})
  }
  const base=t.draw(group,material,true,true)
  const site=map.site||map.sites[0],decals=[]
  for(let j=0;j<72;j++){
    const a=j/72*TAU,c=j%9<3?0xff7a25:0xfecd75
    const x=site.x+sin(a)*site.r,z=site.z+cos(a)*site.r
    const p=map.panels.find(p=>p.axis==='y'&&p.h===site.y&&Math.abs(x-p.x)<p.w*.5&&Math.abs(z-p.z)<p.d*.5)
    if(p){
      const u=Math.floor(((x-p.x)/p.w+.5)*p.cols),v=Math.floor(((z-p.z)/p.d+.5)*p.rows)
      decals.push({p,id:u+v*p.cols,start:mark.faces.length})
    }
    mark.box(x,site.y+.013,z,.154,.012,j%9?.054:.24,c,0,a)
  }
  const marker=mark.draw(group,siteMaterial,false,true)
  const stencil=marker.geometry.index.array.slice()
  function clipPaint(){
    // A target circle painted on removable decking must fall away with it.
    for(const {p,id,start} of decals){
      if(p.cells[id])marker.geometry.index.array.set(stencil.subarray(start,start+36),start)
      else marker.geometry.index.array.fill(0,start,start+36)
    }
    if(decals.length)marker.geometry.index.needsUpdate=true
  }
  clipPaint()
  const release=mesh=>{
    if(!mesh)return
    group.remove(mesh)
    mesh.geometry.dispose()
  }
  // Each band appears as the operator unrolls the reinforcement.
  // Use the same panel frame as the simulation, including roof hatches.
  const installs=new Map()
  function roll(p){
    const t=new Layer(),cuts=[0],{span:L,rise:H,thickness:D,box:trim}=face(p,t)
    for(let i=0;i<14;i++){
      const y=H*(i+.5)/14
      for(const s of [-1,1]){
        const d=D*.5+.024
        trim(0,y,s*d,L,H/14-.002,.047,i%3?0x48535d:0x566673,6)
        trim(0,y-H/28+.012,s*(d+.022),L,.023,.021,metal,3)
        for(const side of [-1,1]){
          trim(side*.397*L,y,s*(d+.027),.128,H/14,.024,0xb73619,3)
          trim(side*.397*L,y,s*(d+.042),.042,.043,.022,gold,3)
        }
      }
      cuts.push(t.faces.length)
    }
    return {mesh:t.draw(group,material,true,true),cuts}
  }
  function advance(g){
    for(const [key,o] of installs){
      const action=o.a.install
      if(!g.actors?.includes(o.a)||action?.kind!=='reinforce'||action.start!==o.start||action.panel!==o.panel||map.panels[o.panel]?.reinforced){
        release(o.mesh);installs.delete(key)
      }
    }
    for(const a of (g.actors||[])){
      const action=a.install
      if(action?.kind!=='reinforce')continue
      if(!installs.has(a)){
        const p=map.panels.find(p=>p.id===action.panel)
        if(!p||p.reinforced)continue
        installs.set(a,{...roll(p),a,panel:action.panel,start:action.start})
      }
      const {mesh,cuts}=installs.get(a)
      mesh.geometry.setDrawRange(0,cuts[Math.max(0,Math.min(14,Math.ceil(14*(g.clock-action.start)/action.duration)))])
    }
  }
  const building=new Set()
  return {advance,animate(dt){
    for(const part of building){
      if(!part.mesh){building.delete(part);continue}
      part.time+=dt
      const geo=part.mesh.geometry
      const ready=Math.min(part.p.rows,1+Math.floor(part.time*part.p.rows/1.06))
      geo.setDrawRange(Math.max(0,geo.index.count-ready*36),ready*36)
      part.mesh.position.y=.026*Math.sin(part.time*part.p.rows*3.14/1.06)
      if(ready===part.p.rows){
        part.mesh.position.y=0
        geo.setDrawRange(0,Infinity)
        building.delete(part)
      }
    }
  },update(g,bits){
    clipPaint()
    for(const part of parts){
      const {p,start,end,revision,mesh}=part
      if(p.changed===revision)continue
      if(part.start!==part.end){
        base.geometry.index.array.fill(0,start,end)
        base.geometry.index.needsUpdate=true
        part.start=end
      }
      release(mesh)
      building.delete(part)
      if(p.removed>part.removed)bits.emit(p,part.prior,g)
      if(shutter(p)&&!p.removed&&p.removed<part.removed){
        part.time=0
        building.add(part)
      }
      part.prior.set(p.cells);part.removed=p.removed
      const next=new Layer()
      panelShape(next,map,p)
      part.mesh=next.draw(group,material,true,true)
      part.revision=p.changed
    }
  },dispose(){
    for(const o of installs.values())release(o.mesh)
    release(base);release(marker)
    for(const part of parts)release(part.mesh)
  }}
}

// A pillowed cap made of three irregular loops, with snow curling over
// the lee edge. No additional draw call and no hard square snow slabs.
function snowCap(t,b){
  const {x,z,w,d,h}=b,seed=x*43.1+z*13.7,len=20
  const p=(j,band)=>{
    const a=TAU*j/len,c=cos(a),s=sin(a)
    const U=Math.sign(c)*Math.abs(c)**.32,V=Math.sign(s)*Math.abs(s)**.32
    const f=sin(seed+17*c-5*s)*.012+cos(seed+12*s)*.014
    const gap=[.013,.064,-.074][band]+f
    const y=[-.009,.044,.098][band]+f*(band===0?1.31:.68)+.01*s
    return [x+U*(w*.5+gap),h+y,z+V*(d*.5+gap)]
  }
  const center=[x,h+.123,z]
  for(let i=0;i<len;i++){
    for(let j=0;j<2;j++)t.quad(p(i,j),p(i,j+1),p(i+1,j+1),p(i+1,j),0xe5f0ff,11)
    t.quad(p(i,2),center,p(i+1,2),p(i+1,2),0xeff8ff,11)
    if(i%4===0){
      const a=p(i,1)
      t.pole(a,[a[0],h-.036-.129*Math.abs(cos(seed+i)),a[2]],.025,0xd1e4f6,11,5,.11)
    }
  }
}

function modelProp(t,lit,b,rand,labels,map){
  if(b.sector==='yard'&&['container','crate','barrier','supply','planter'].includes(b.kind)||b.sector==='roof'&&['barrier','supply'].includes(b.kind)){
    snowCap(t,b)
  }
  if(map.variant===1&&b.kind==='sculpture')return gallerySculpture(t,lit,b,labels)
  if(builtForm(t,lit,b,map)||fixtureModel(t,lit,b,labels)||bespoke(t,lit,b,rand,labels))return
  const {kind,x,z,w,d,low:y,h:top}=b,H=top-y,Y=y+H/2
  const box=t.box.bind(t)
  if(kind==='wall'||kind==='pillar'){
    box(x,Y,z,w,H,d,plaster,1)
  }else if(kind==='floor'){
    box(x,Y,z,w,H,d,0xd0c2a8,2)
  }else if(kind==='step'){
    box(x,Y,z,w,H,d,0x874b29,4)
    box(x,top+.006,z-Math.sign(x)*d*.394,w,.012,.052,0xcdb589,3)
  }else if(kind==='rail'){
    const X=w>d
    box(x,y+.139,z,w,.289,d,0xcdbbaf,10)
    box(x,top+.019,z,w,.091,d,0xf7fbff,11)
    for(let j=0;j<3;j++)box(x,top-.049-j*.257,z,X?w:.087,.071,X?.087:d,0x69371b,4)
    const count=Math.ceil(Math.max(w,d)/1.59)
    for(let j=0;j<=count;j++)box(x+(X?(j/count-.5)*w:0),Y,z+(X?0:(j/count-.5)*d),.101,H,.101,metal,3)
  }else if(kind==='server'||kind==='cabinet'){
    const rack=kind==='server'
    const count=Math.ceil(w/.89)
    box(x,Y,z,w-.018,H,d-.069,ink,3)
    for(let i=0;i<count;i++){
      const u=x-w/2+(i+.5)*w/count,W=w/count
      for(const s of [-1,1]){
        const v=z+s*(d*.5-.024)
        box(u,Y,v,W-.021,H-.023,.046,rack?dark:0x7c908e,3)
        for(const q of [-1,1])box(u+q*(W*.5-.022),Y,v+s*.031,.034,H,.042,rack?metal:ink,3)
        if(rack){
          for(let f=.187;f<H-.05;f+=.153){
            box(u,y+f,v+s*.031,W*.82,.128,.035,0x384651,3)
            box(u,y+f,v+s*.048,W*.67,.084,.026,dark)
            for(let l=0;l<3;l++)if(rand()>.34)lit.box(u+W*(.212-l*.058),y+f,v+s*.068,.018,.015,.011,l?0x45cfbe:gold)
          }
        }else{
          for(let j=0;j<6;j++)box(u,top-.152-.037*j,v+s*.03,W*.628,.018,.027,ink)
          box(u+W*.312,Y,v+s*.057,.063,.168,.054,ink,3)
          labels.label('МРС  /  88',u,top-.51,v+s*.038,0,s,.39)
        }
      }
    }
  }else if(kind==='container'){
    freight(t,labels,b)
  }else if(kind==='planter'){
    box(x,Y,z,w,H,d,0xb69772,8)
    box(x,top-.073,z,w+.085,.164,d+.085,cream,1)
    box(x,top+.004,z,w-.158,.031,d-.154,0x47311f)
    const front=Math.abs(z)>10
    for(let i=0;i<Math.ceil(w*d*2.34);i++){
      const u=x+(rand()-.5)*(w-(front?1.19:.71))
      if(b.sector!=='yard')fern(t,u,top,z+(rand()-.5)*(d-.63),front?.273+rand()*.27:.405+rand()*.37,rand)
    }
  }else if(kind==='antenna'){
    box(x,y+.57,z,w,1.14,d,0x758385,6)
    antenna(t,lit,x,y+1.14,z,Math.min(w,d)*.437,H-1.14)
  }else if(kind==='desk'){
    box(x,Y-.015,z,w-.053,H-.066,d-.068,0x824932,4)
    box(x,top-.037,z,w,.086,d,0xb7814f,4)
    for(const q of [-1,1])box(x+q*(w/2-.049),Y-.033,z,.078,H-.066,d,ink,3)
    for(const sign of [-1,1]){
      box(x,y+.057,z+sign*(d*.5-.03),w-.129,.106,.026,ink,3)
      box(x,top-.189,z+sign*(d*.5-.03),w-.131,.031,.034,0x593727,4)
      box(x,top-.146,z+sign*(d*.5-.033),w-.141,.081,.019,0xa66036,4)
      for(const q of [-1,1])box(x+q*w*.341,top-.145,z+sign*(d*.5-.013),w*.123,.029,.027,gold,3)
    }
    for(let n=0;n<6;n++)box(x+(rand()-.5)*(w-.38),top+.012+n*.002,z+(rand()-.5)*(d-.36),.23,.003,.31,n%3?0xeadcba:0xb8cabd,0,rand()-.5)
    box(x,top+.038,z,.46,.069,.26,ink,3)
    for(let i=0;i<7;i++)box(x-.159+.052*i,top+.08,z,.031,.033,.117,i%3?metal:rust,3)
  }else if(kind==='barrier'){
    box(x,Y,z,w,H,d,0xbcb49a,10)
    for(let i=0;i<Math.max(w,d);i+=.59){
      const X=w>d,q=i-Math.max(w,d)*.5+.174
      box(x+(X?q:0),top-.166,z+(X?0:q),X?.293:w+.013,.244,X?d+.013:.293,0xbe491f,3)
    }
  }else if(kind!=='panel'){
    const wood=kind==='crate'||b.mat==='wood'
    const edge=wood?0x845237:ink
    box(x,Y,z,w,H,d,wood?0xb48552:0x6c7761,wood?4:3)
    if(kind==='crate'&&H>.4&&Math.min(w,d)>.51){
      // Vertical cleats, plank joins, steel straps and stamped fasteners.
      const count=Math.max(2,Math.round(H/.218))
      for(const q of [-1,1]){
        for(let i=1;i<count;i++){
          const v=y+H*i/count
          box(x,v,z+q*d*.5,w-.02,.008,.008,0x513627,4)
          box(x+q*w*.5,v,z,.008,.008,d-.02,0x513627,4)
        }
        for(const a of [-1,1]){
          const u=x+q*(w*.5-.026),v=z+a*(d*.5-.043)
          box(u,Y,v,.098,H,.087,0x573623,4)
          box(u,Y,v,.116,H*.979,.041,0x45535b,3)
          box(x+q*(w*.5-.124),Y,z+a*(d*.5+.031),.038,H,.016,0x47535c,3)
          for(const j of [-1,1]){
            const f=Y+j*(H*.5-.116)
            box(u,f,v,.134,.112,.129,0x606465,3)
            box(u,f,v+.071*a,.024,.024,.022,0xb7aa86,3)
            box(x+q*(w*.5-.124),f,z+a*(d*.5+.043),.047,.048,.021,0xb7aa86,3)
          }
        }
      }
    }
    for(const s of [-1,1]){
      box(x+s*(w/2-.13),Y,z,.091,H+.033,d+.047,edge,wood?4:3)
      box(x,Y+s*(H/2-.117),z,w+.044,.081,d+.036,edge,wood?4:3)
      if(w>.8)labels.label(wood?'СКЛОН  04':'БЛОК  72',x,Y,z+s*(d*.5+.011),0,s,.57,'#e1d4a4','#392917')
      for(const q of [-1,1])box(x+q*(w/2-.127),Y,z+s*(d/2+.025),.076,.137,.019,metal,3)
    }
  }
}

// Each storey has its own lintel colour and wayfinding signs.
function finishArchitecture(t,lit,labels,map,lights){
  const box=t.box.bind(t),light=lit.box.bind(lit)
  const sign=labels.label
  for(const door of map.doors){
    const {x,y,z,axis}=door,A=axis==='x',width=A?door.d:door.w
    const {box:trim}=face({...door,low:y,h:y+2.57},t)
    const trimColor=map.variant===1?[0x344f62,0x245047,0x276064,0x714434][Math.round(y/3.6)+1]:y<0?0x753e28:y>7?0x293f53:y?0x7b3d29:0x265349
    for(const s of [-1,1]){
      trim(s*(width*.5+.046),1.28,0,.153,2.61,.384,trimColor,4)
      trim(s*(width*.5+.115),1.31,0,.016,2.62,.319,gold,3)
      trim(s*(width*.5+.046),.191,0,.143,.38,.38,ink,3)
    }
    trim(0,2.62,0,width+.227,.15,.385,trimColor,4)
    for(const s of [-1,1]){
      const nx=A?s:0,nz=A?0:s,level=Math.round(y/3.6)
      const room=map.rooms.find(a=>Math.abs(a.y-y)<.01&&Math.abs(a.x-x+nx*.65)<a.w/2&&Math.abs(a.z-z+nz*.65)<a.d/2)
      const text=room?room.name.toUpperCase():door.exterior?'ВЫХОД':A?(x>0?'ВОСТОК':'ЗАПАД'):'ПЕРЕХОД'
      sign((level<0?'−1':'0'+(level+1))+'  /  '+text,x+nx*.151,y+2.962,z+nz*.151,nx,nz,1.68,['#613724','#194637','#882d19','#253958'][level+1])
    }
  }
  // Open lintels connect the mezzanines without suggesting a doorway
  // where a defender can erect a barricade. The brass caps mark the ends.
  for(const a of map.archways||[]){
    if(a.graphOnly)continue
    const X=a.axis==='x',width=X?a.d:a.w
    if(!Number.isFinite(width)||!Number.isFinite(a.y))continue
    const {box:trim}=face({...a,low:a.y,h:a.y+3.36},t)
    for(const q of [-1,1]){
      trim(q*(width*.5+.064),1.642,0,.193,3.284,.349,0x57301d,4)
      for(const y of [.187,2.88])trim(q*(width*.5+.064),y,0,.203,.087,.378,gold,3)
    }
    trim(0,3.183,0,width+.339,.331,.349,0x55311e,4)
  }
  for(const p of map.panels){
    if(p.kind==='door')continue
    const {span:L,rise:H,box:trim}=face(p,t)
    for(const s of [-1,1]){
      const sill=p.axis==='y'
      trim(s*(L/2+.051),H/2,0,.101,H+.009,sill?.277:.317,ink,3)
      trim(s*(L/2+.051),H/2,0,.041,H-.008,sill?.291:.326,0xd0a156,3)
      trim(0,H/2+s*(H/2-.031),0,L+.209,.07,sill?.271:.298,ink,3)
    }
  }
  // Rails follow the stair flights, including the offset annex.
  for(const a of map.stairs){
    for(const q of [-1,1]){
      const x=a.x+q*(a.w*.5-.06)
      t.pole([x,a.y+1.046,a.z-a.dir*a.d*.492],[x,a.y+4.63,a.z+a.dir*a.d*.492],.051,0x8c5030,4)
      for(let j=0;j<9;j++){
        const h=j/8
        box(x,a.y+.614+h*3.32,a.z+(h-.5)*a.d*a.dir*.924,.055,1.111,.055,ink,3)
      }
    }
  }
}

export async function createBastion(scene,map,quality){
  const maps=(await textures()).slice()
  const group=new T.Group(),background=scene.background,fog=scene.fog
  scene.add(group)
  scene.background=new T.Color(0xdeeaf1);scene.fog=new T.Fog(0xdeeaf1,26,181)
  const sun=new T.DirectionalLight(0xffdbb1,2.91)
  sun.position.set(-68,40,34)
  const reach=63
  Object.assign(sun.shadow.camera,{left:-reach,right:reach,top:reach,bottom:-reach,near:3,far:174})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(3072,3072);sun.shadow.normalBias=.018;sun.shadow.bias=-.000137
  const ambient=new T.HemisphereLight(0xc7dbff,0xe1dfdb,1.244)
  group.add(ambient,sun,sun.target)
  const high={value:1},clock={value:0},t=new Shell(),lit=new Layer(),out=new Layer()
  const labels=printShop(),rand=rng(),lights=[]
  const winter=await createWinter(group,map,maps,clock,high)
  maps.push(winter.horizon)
  for(const b of map.blocks)modelProp(t,lit,b,rand,labels,map)
  finishArchitecture(t,lit,labels,map,lights)
  envelope(t,lit,out,labels,map,lights)
  const decor=appointments(group,map,lights,labels)
  const lamps=lightField(lights),field=radiance(map,lights),ao=contact(map),mat=surface(maps,ao,field,high,clock,map)
  const lampMat=new T.MeshBasicMaterial({vertexColors:true,color:new T.Color(2.8,2.8,2.8)})
  const siteMat=new T.MeshBasicMaterial({vertexColors:true})
  decor.finish(mat,lampMat)
  t.finish(group,mat);out.draw(group,mat,false,true)
  lit.draw(group,lampMat,false,true)
  const atlas=labels.finish(group),bits=shatter(group)
  let active=map,marked=map.site,revision=map.revision,parts=panels(group,map,mat,siteMat)
  const setQuality=on=>{
    sun.castShadow=!!on
    high.value=+!!on
    if(!on&&sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null}
  }
  setQuality(quality)
  const mist=scene.fog
  let detailReach
  function setDistance(metres){
    // The clip plane follows the player's chosen draw distance. Begin
    // whitening the valley before it so distant objects never cut to black.
    const d=Math.max(45,Math.min(220,metres))
    mist.near=Math.min(34,d*.485)
    mist.far=d*.997
    detailReach=7.8+d*.123
  }
  setDistance(quality?150:70)
  return {group,sun,lamps,actorField:field,setQuality,setDistance,update(dt,camera,g){
    clock.value+=dt;winter.update(dt,camera,g)
    if(active!==g.map||marked!==g.map.site){
      parts.dispose();bits.reset()
      active=g.map;marked=active.site;revision=g.map.revision
      parts=panels(group,g.map,mat,siteMat)
    }else if(revision!==g.map.revision){
      parts.update(g,bits)
      revision=g.map.revision
    }
    parts.advance(g);parts.animate(dt);bits.tick(dt,g)
    decor.update(camera,high.value,detailReach);t.update(camera,high.value,detailReach)
  },dispose(){
    winter.dispose();group.removeFromParent();scene.background=background;scene.fog=fog;bits.dispose();decor.dispose()
    const materials=new Set([mat,lampMat,siteMat])
    group.traverse(o=>{if(o.isMesh||o.isPoints||o.isLine){o.geometry.dispose();materials.add(o.material)}})
    for(const m of materials)m.dispose()
    sun.dispose();lamps.dispose();field.dispose();ao.dispose();atlas.dispose()
  }}
}

// Corrugated freight shells, with a heavy end frame and separate latch bars.
function freight(t,labels,b){
  const {x,z,w,d,low:y,h:top}=b,H=top-y,X=d>w,W=Math.max(w,d),D=Math.min(w,d)
  const box=(i,j,k,u,v,l,c,s=3)=>t.box(x+(X?k:i),y+j,z+(X?i:k),X?l:u,v,X?u:l,c,s)
  const id=Math.round(Math.abs(x*219-z*145)),variant=(Math.floor(id*.473)+Math.floor(Math.abs(z)*1.51))%6
  const paint=[0x975033,0x2d7386,0x926625,0x5e6b4b,0x78392b,0x4c6271][variant]
  box(0,H/2,0,W-.08,H-.069,D-.089,paint)
  for(const q of [-1,1]){
    for(let i=0;i<19;i++)
      box((i-9)*W*.049,H/2,q*(D*.5-.042),W*.028,H-.139,.094,paint)
    for(const a of [-1,1]){
      box(a*(W/2-.054),H/2,q*(D/2-.062),.113,H,.128,ink)
      box(0,H/2+a*(H/2-.073),q*(D/2-.04),W,.147,.092,paint)
      box(q*(W/2-.037),H/2,a*D*.24,.059,H-.22,D*.466,paint)
      box(q*(W/2+.028),H/2,a*D*.15,.056,H-.18,.053,metal)
      for(let k=0;k<3;k++)box(q*(W/2+.044),H*(.16+k*.32),a*D*.15,.077,.103,.141,ink)
      box(q*(W/2+.081),H*.42,a*D*.191,.052,.057,.31,metal)
    }
    const v=q*(D/2+.016)
    const serial=['СЕВЕР','ФИРН','СПУСК','СНЕГ','ТУР','ВОСТОК'][variant]
    labels.label(serial+'  /  '+(id%90+10),x+(X?v:0),y+H*.61,z+(X?0:v),X?q:0,X?0:q,2.19,variant%2?'#713026':'#143848')
    const u=W*.363
    labels.label('ТАРА  '+(2090+id%792),x+(X?v:u),y+H*.832,z+(X?u:v),X?q:0,X?0:q,.778,'#f1c663','#25211e')
    for(const side of [-1,1]){
      box(side*(W*.5-.126),H-.113,v,.189,.187,.042,0xf7c14a)
      for(let n=0;n<3;n++)box(side*(W*.5-.319-.172*n),.199,v,.093,.067,.019,cream)
    }
  }
}
// Breakage is determined by the simulation's actual cell delta, not by the
// type of tool. Isolated cutouts therefore fly from the correct board even
// when several pellets have been integrated in a single rendered frame.
function shatter(group){
  const count=384,particles=[],dust=[],frame=new T.Object3D()
  const col=new T.Color(),rand=rng(141)
  const wood=new T.BoxGeometry()
  // Sheared tips tumble and bounce like split boards, not perfect cubes.
  const pos=wood.attributes.position
  for(let i=0;i<pos.count;i++){
    pos.setX(i,pos.getX(i)*(.79+.279*pos.getY(i)+.133*pos.getZ(i)))
    pos.setY(i,pos.getY(i)*(.86-.224*pos.getX(i)))
  }
  wood.computeVertexNormals()
  const chips=new T.InstancedMesh(wood,new T.MeshLambertMaterial(),count)
  chips.count=0;chips.instanceMatrix.setUsage(T.DynamicDrawUsage);chips.frustumCulled=false
  chips.userData.ignoreHits=true;group.add(chips)
  const geo=new T.BufferGeometry(),xyz=new T.BufferAttribute(new Float32Array(96*3),3)
  const data=new T.BufferAttribute(new Float32Array(96*3),3)
  geo.setAttribute('position',xyz);geo.setAttribute('phase',data);geo.setDrawRange(0,0)
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`attribute vec3 phase;varying vec3 life;
      void main(){
        life=phase;
        vec4 pos=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*pos;
        gl_PointSize=clamp(phase.x*349./max(.57,-pos.z),2.,239.);
      }`,
    fragmentShader:`varying vec3 life;
      float hash(vec2 p){return fract(1234.735*sin(dot(p,vec2(.872,32.713))));}
      float snoise(vec2 p){
        vec2 q=floor(p),a=fract(p);a=a*a*(3.-2.*a);
        return mix(mix(hash(q),hash(q+vec2(1,0)),a.x),mix(hash(q+vec2(0,1)),hash(q+vec2(1,1)),a.x),a.y);
      }
      void main(){
        vec2 p=gl_PointCoord-.5;
        vec2 uv=p*4.+life.z+life.x*.26;
        float g=snoise(uv)+.47*snoise(uv*2.262);
        float a=(1.-smoothstep(.09,.499,length(p)))*g*g*.368*life.y;
        gl_FragColor=vec4(mix(vec3(.239,.192,.137),vec3(.76,.65,.5),g*.572),a);
        #include <colorspace_fragment>
      }`
  })
  const arcs=[]
  const sparkGeo=new T.BufferGeometry(),sparkPos=new T.BufferAttribute(new Float32Array(96*6),3)
  sparkGeo.setAttribute('position',sparkPos);sparkGeo.setDrawRange(0,0)
  const sparkMat=new T.LineBasicMaterial({color:0xffbb44,blending:T.AdditiveBlending,depthWrite:false,transparent:true})
  const sparks=new T.LineSegments(sparkGeo,sparkMat)
  sparks.frustumCulled=false;sparks.userData.ignoreHits=true;group.add(sparks)
  const plume=new T.Points(geo,mat)
  plume.frustumCulled=false;plume.renderOrder=8;group.add(plume)
  function reset(){arcs.length=0;sparkGeo.setDrawRange(0,0);particles.length=0;dust.length=0;chips.count=0;geo.setDrawRange(0,0)}
  function emit(p,prior,g){
    const diff=[]
    for(let j=0;j<prior.length;j++)if(prior[j]&&!p.cells[j])diff.push(j)
    if(!diff.length)return
    const xPlane=p.axis==='x',hatch=p.axis==='y',slat=shutter(p)
    const {span:L,rise:H,at}=face(p)
    const size=Math.min(1,.26+.7*Math.sqrt(diff.length*.031))
    const volume=(g.graphics?.density??1)
    const burst=Math.ceil(Math.min(58,3+diff.length*1.46)*volume)
    for(let i=0;i<burst;i++){
      const j=diff[(rand()*diff.length)|0],u=((j%p.cols+rand())/p.cols-.5)*L,v=(Math.floor(j/p.cols)+rand())/p.rows*H
      const a=rand()*TAU,dir=(rand()>.5?1:-1)
      const e=at(u,v,.073*dir)
      const speed=size*(2.43+rand()*3.7)
      const f=(xPlane?dir:cos(a)*.426)*speed,h=(hatch?dir*.51+rand()*.271:.5+rand()*.53)*speed
      const z=(!xPlane&&!hatch?dir:sin(a)*.493)*speed
      if(i%4===0&&g.graphics?.particleLife!==0)dust.push({x:e[0],y:e[1],z:e[2],dx:f*.305,dy:h*.149,dz:z*.305,age:0,size,seed:rand()*56})
      if(p.reinforced&&g.graphics?.particleLife!==0&&arcs.length<96){
        arcs.push({x:e[0],y:e[1],z:e[2],dx:f*1.15,dy:h*rand()*1.93,dz:z*1.15,age:.104+rand()*.322})
      }
      if(g.graphics?.fragmentLife===0)continue
      const chunk=rand()<.27&&diff.length>4
      const w=chunk?(rand()*.55+.26)*size*(slat?1.32:.821):.036+rand()*.17
      const height=chunk?.042+rand()*.134:.009+rand()*.052,d=chunk?.043:.012
      const gravity=g.ground?.(e[0]+f*.062,e[2]+z*.062,e[1]-.043)
      const floor=Number.isFinite(gravity)&&gravity<e[1]?.024+gravity:hatch?p.low-3.33:p.low+.017
      particles.push({x:e[0],y:e[1],z:e[2],dx:f,dy:h,dz:z,spin:(rand()-.5)*21,a,b:rand()*1.25,c:rand()*1.87,age:0,
        floor,w,h:height,d,ink:p.reinforced?(rand()<.44?0x303843:0x94948d):[0xd1a673,0x8f542b,0xc77e41,0xb28f72][j%4]})
    }
    if(particles.length>count)particles.splice(0,particles.length-count)
    if(dust.length>96)dust.splice(0,dust.length-96)
  }
  function tick(dt,g){
    if(arcs.length||sparkGeo.drawRange.count){
      let k=0
      for(const a of arcs){
        if((a.age-=dt)<=0)continue
        a.dy-=dt*22.7
        a.x+=dt*a.dx;a.y+=dt*a.dy;a.z+=dt*a.dz
        const t=Math.min(a.age,.038)
        sparkPos.setXYZ(k*2,a.x,a.y,a.z)
        sparkPos.setXYZ(k*2+1,a.x-a.dx*t,a.y-a.dy*t,a.z-a.dz*t)
        arcs[k++]=a
      }
      arcs.length=k;sparkGeo.setDrawRange(0,k*2)
      sparkPos.needsUpdate=true
    }
    if(!particles.length&&!dust.length&&!chips.count&&!geo.drawRange.count)return
    const step=Math.min(dt,.063),ttl=g.graphics?.fragmentLife??9,smokeTTL=g.graphics?.particleLife??1.44
    let n=0
    for(const p of particles){
      if((p.age+=dt)>=ttl)continue
      if(!p.still){
        p.dy-=13.5*step
        p.x+=p.dx*step;p.y+=p.dy*step;p.z+=p.dz*step
        p.b+=p.spin*step;p.c+=p.spin*step*.387
        if(p.dy<0&&g.ground){
          const real=g.ground(p.x,p.z,p.y-p.dy*step+.017)
          if(Number.isFinite(real))p.floor=real+.014
        }
        if(p.y<p.floor){
          p.y=p.floor
          p.dx*=.524;p.dz*=.524;p.dy*=-.276;p.spin*=.607
          if(p.dy<1.1){p.still=true;p.c=0;p.b=Math.PI*.5;p.y+=p.d*.5}
        }
      }
      frame.position.set(p.x,p.y,p.z)
      frame.rotation.set(p.b,p.a,p.c,'YXZ')
      frame.scale.set(p.w,p.h,p.d);frame.updateMatrix()
      chips.setMatrixAt(n,frame.matrix)
      chips.setColorAt(n,col.setHex(p.ink))
      particles[n++]=p
    }
    particles.length=chips.count=n
    if(n){chips.instanceMatrix.needsUpdate=true;chips.instanceColor.needsUpdate=true}
    n=0
    for(const p of dust){
      if((p.age+=dt)>=smokeTTL)continue
      const drift=1-Math.exp(-2.3*p.age),diameter=.26+.86*p.size*drift
      xyz.setXYZ(n,p.x+p.dx*drift,p.y+p.dy*drift,p.z+p.dz*drift)
      data.setXYZ(n,diameter,(1-p.age/smokeTTL)*(.89-.51*drift),p.seed)
      dust[n++]=p
    }
    geo.setDrawRange(0,n);dust.length=n
    if(n){xyz.needsUpdate=true;data.needsUpdate=true}
  }
  return {reset,emit,tick,dispose(){chips.dispose()}}
}

// Lodge art collection. Illustrations on desks and instruments are drawn
// into a single sheet, including analog meters, nautical charts and diagrams.
function lodgePrints(gallery){
  const a=document.createElement('canvas');a.width=a.height=2000
  const c=a.getContext('2d'),r=rng(17)
  c.scale(400/512,400/512)
  const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h)}
  const disc=(x,y,size,col,stroke=false,lw=3)=>{
    c.beginPath();c.arc(x,y,size,0,TAU)
    if(stroke){c.strokeStyle=col;c.lineWidth=lw;c.stroke()}
    else{c.fillStyle=col;c.fill()}
  }
  function text(str,x,y,size,col){
    c.font='bold '+size+'px Cond,sans-serif';c.fillStyle=col;c.textAlign='center'
    c.fillText(str,x,y,458)
  }
  function path(pairs,col,w=4,fill=false){
    c.beginPath()
    for(const [x,y] of pairs)c.lineTo(x,y)
    c.lineWidth=w;c.strokeStyle=c.fillStyle=col
    if(fill)c.fill();else c.stroke()
  }
  const paper='#f3deb8',navy='#123447',red='#b33b21',mint='#68ecd0',pale='#e3ceaa'
  for(let n=0;n<25;n++){
    c.save()
    c.translate(n%5*512,Math.floor(n/5)*512)
    c.beginPath();c.rect(0,0,512,512);c.clip()
    rect(0,0,512,512,[0,2,4,5,7,9,10,11,13,14,15].includes(n)?navy:paper)
    if(gallery&&(n===10||n===11))northernPrint(n,c,r,rect,disc,text,path)
    else if(n>=16)alpinePrint(n,c,r,rect,disc,text,path)
    else if([0,1,2,3].includes(n)){
      // Contour maps of ski runs, mountain passes and winter trails.
      const ocean=n%2?'#9ebac0':'#113f54',line=n%2?'#6f7972':'#82a6a5'
      rect(0,0,512,512,ocean)
      for(let i=0;i<13;i++){
        rect(42*i,0,1,512,line);rect(0,42*i,512,1,line)
      }
      for(let j=0;j<4;j++){
        const x=[26,467,263,438][j],y=[137,376,296,124][j]
        const size=[146,171,62,42][j]
        for(let k=7;k>=0;k--){
          c.beginPath()
          for(let i=0;i<134;i++){
            const q=TAU*i/133,radius=(size+k*7)*(1+.214*sin(q*3+j+n)+.08*sin(q*7)+.048*cos(q*23+n))
            c.lineTo(x+cos(q)*radius,y+sin(q)*radius)
          }
          c.strokeStyle=line;c.lineWidth=1
          if(k)c.stroke()
          else{
            c.fillStyle=n===2?'#2b635f':n===0?'#769080':'#e0c893';c.fill()
            c.strokeStyle=paper;c.lineWidth=3;c.stroke()
          }
        }
      }
      const lineColor=n%2?red:mint
      path([[23,394],[147,301],[214,156],[305,121],[479,214]],lineColor,4)
      for(const [x,y] of [[147,301],[214,156],[305,121]]){
        disc(x,y,9,lineColor);disc(x,y,16,lineColor,true,2)
      }
      rect(21,18,241,53,navy);text(['ПЕРЕВАЛ','ЭКСПЕДИЦИЯ','МЕТЕОСТАНЦИЯ','ТРАССЫ'][n],142,53,26,paper)
      rect(316,439,173,48,paper);text('55° 09′  /  07',401,473,25,navy)
    }else if(n===4){
      // Circular sweep monitor.
      for(let j=1;j<6;j++)disc(256,256,j*44,'#397964',true,3)
      for(let i=0;i<16;i++)path([[256,256],[256+220*sin(i*PI/8),256+220*cos(i*PI/8)]],'#608879',2)
      for(let i=0;i<400;i++)disc(94+r()*333,130+r()*244,2+r()*4,'#44ee8943')
      for(let i=0;i<32;i++){
        const a=i*.023-2.15
        path([[256,256],[256+217*sin(a),256+217*cos(a)]],'rgba(119,255,172,'+(i/47)+')',6)
      }
      for(const x of [172,313,336])disc(x,294+cos(x)*69,6,mint)
      text('РЛС   /   08',122,48,27,mint)
    }else if(n===5||n===9||n===13){
      const hue=n===5?mint:n===9?'#ffd590':'#98dbe4'
      for(let i=0;i<15;i++){
        rect(16+32*i,82,1,359,'#52737d');rect(16,82+25*i,448,1,'#52737d')
      }
      for(let j=0;j<3;j++){
        const points=[]
        for(let i=25;i<482;i++){
          const v=n===13?sin(i*.016+j)*.54:cos(i*.166+j*7)*cos(i*.028+j)
          points.push([i,148+119*j+v*44+r()*8])
        }
        path(points,hue,3)
      }
      text(n===5?'СИГНАЛ    89.3':n===9?'КАНАЛЫ    01–03':'ВЕТЕР   •   4.8 м/с',251,58,34,hue)
      for(let i=0;i<26;i++)rect(27+i*18,475,9,r()*17+5,hue)
    }else if(n===6||n===12){
      const x=256,y=256
      disc(x,y,250,navy);disc(x,y,237,paper)
      for(let i=0;i<60;i++){
        const q=i*PI/30
        path([[x+211*sin(q),y-211*cos(q)],[x+(i%5?199:181)*sin(q),y-(i%5?199:181)*cos(q)]],navy,i%5?2:8)
        if(i%5===0)text(''+(n===6?(i/5||12):i*2),x+154*sin(q),y-154*cos(q)+11,31,navy)
      }
      text(n===6?'ПИК':'кПа',256,339,23,red)
      if(n===6)path([[x,y],[x-79,y-71]],navy,15)
      path([[x,y],[374,133]],n===6?navy:red,n===6?9:12)
      disc(x,y,15,red)
    }else if(n===7){
      rect(0,0,512,512,'#182127')
      disc(256,256,228,'#03090b');disc(256,256,208,'#d4c6aa',true,8)
      disc(256,256,151,'#32404a')
      disc(256,256,142,'#a59574',true,3)
      disc(256,256,121,'#242d34')
      disc(256,256,68,'#030709');disc(256,256,53,'#323940')
      for(let i=0;i<7000;i++)disc(r()*512,r()*512,1.8,'#090c0d60')
    }else if(n===8){
      rect(0,0,512,101,red);text('ЯНВАРЬ',251,74,59,paper)
      for(let i=0;i<30;i++)text(String(i+1),54+i%7*67,178+Math.floor(i/7)*65,35,i%7>=5?red:navy)
      disc(54+5*67,228,29,red,true,4)
    }else if(n===10||n===11){
      const warm=n===10
      rect(0,0,512,512,warm?'#efae7f':'#3d6989')
      disc(warm?149:369,147,88,paper)
      for(let row=0;row<4;row++){
        const col=['#b4c9c5','#6392a4','#31546c',navy][row]
        const h=214+row*52
        for(let i=-1;i<5;i++){
          const x=i*153+83*row%143,y=h-r()*144
          path([[x-163,h+92],[x,y],[x+206,h+92]],col,2,true)
          path([[x-51,y+(h+92-y)*.313],[x,y],[x+117,y+(h+92-y)*.57],[x+44,y+42],[x+33,y+61],[x+6,y+34]],paper,2,true)
        }
      }
      for(let j=0;j<73;j++){
        const x=r()*512,y=378+42*r(),h=24+r()*119
        path([[x-h*.169,y],[x,y-h],[x+h*.179,y]],navy,1,true)
      }
      rect(0,372,512,149,navy)
      text(warm?'БЕЛЫЙ ПЕРЕВАЛ':'СЕВЕРНЫЙ ПИК',256,439,48,paper)
      text(warm?'А Л Ь П Ы   /   2 4 8 0  М':'З И М А    1 9 6 8',256,485,26,'#ffe18b')
    }else if(n===14){
      for(let i=0;i<7;i++)rect(73*i,0,74,383,['#bfbdb7','#cdbc39','#5aa7b7','#88ad39','#b94587','#c04b42','#1d4a8b'][i])
      rect(24,193,464,125,navy);text('В  ЭФИРЕ',256,282,86,paper)
      for(let j=0;j<29;j++)rect(28+j*16,441,6,38,'#dce6dd')
    }else{
      for(let i=0;i<6;i++)for(let j=0;j<9;j++){
        rect(11+j*55,15+i*79,44,61,'#223948')
        rect(15+j*55,21+i*79,36,46,r()>.77?'#e4ae58':'#1b5060')
      }
    }
    for(let i=0;i<4600;i++)rect(r()*512,r()*512,r()*4,2,r()>.6?'#03061927':'#fae7cc0c')
    c.restore()
  }
  const texture=new T.CanvasTexture(a);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4
  return texture
}

function appointments(group,map,lights,labels){
  const layers=[],tex=lodgePrints(map.variant===1),printMaterial=new T.MeshLambertMaterial({map:tex,emissiveMap:tex,emissive:0x6c6a64})
  const walnut=0x75442e,brass=0xdfa45b,canvas=0xd9c59e,clay=0xb95734,indigo=0x345876,ice=0x60e7df
  const rand=rng(55)
  // Decorative sets are batched by quadrant on each floor and culled as
  // a unit, with no new collision, navigation or hitscan proxies.
  function bay(x,y,z,nx=0,nz=1){
    let tile=layers.find(l=>l.x===Math.round(x/14)*14&&l.y===Math.floor(y/3.6)&&l.z===Math.round(z/12)*12)
    if(!tile){tile={x:Math.round(x/14)*14,y:Math.floor(y/3.6),z:Math.round(z/12)*12,solid:new Layer(),lit:new Layer(),prints:new Layer()};layers.push(tile)}
    const t=tile.solid,lit=tile.lit,prints=tile.prints
    const at=(u,v,h)=>[x+nz*u+nx*h,y+v,z-nx*u+nz*h]
    const B=(u,v,h,w,l,d,c,k=3)=>t.box(...at(u,v,h),nx?d:w,l,nx?w:d,c,k)
    const G=(u,v,h,w,l,d,c)=>lit.box(...at(u,v,h),nx?d:w,l,nx?w:d,c)
    const L=(u,v,h,rate=.53,r=2.85)=>lights.push([...at(u,v,h),rate,r])
    const line=(a,b,w,c,k=3)=>t.pole(at(...a),at(...b),w,c,k,5)
    const glow=(a,b,w,c)=>lit.pole(at(...a),at(...b),w,c,3,7)
    const paperUV=id=>[id%5*.2+.001,.801-Math.floor(id/5)*.2,.198,.198]
    function rug(id,w,d){
      const a=w/2,b=d/2
      prints.quad(at(-a,.008,b),at(a,.008,b),at(a,.008,-b),at(-a,.008,-b),cream,0,...paperUV(id))
    }
    function shade(u,v,h,d,r,s,c,kind=3){
      t.pole(at(u,v,h),at(u,v+d,h),r,c,kind,12,s/r)
    }
    function plate(id,u,v,h,w,H=w){
      prints.quad(at(u-w/2,v-H/2,h),at(u+w/2,v-H/2,h),at(u+w/2,v+H/2,h),at(u-w/2,v+H/2,h),cream,0,...paperUV(id))
    }
    const label=(name,u,v,h,size,bg,fg)=>labels.label(name,...at(u,v,h),nx,nz,size,bg,fg)
    function framed(id,u,v,h,w,H=w,frame=walnut){
      B(u,v,h,w+.11,H+.11,.053,frame,4)
      B(u,v,h+.029,w+.048,H+.048,.019,canvas)
      plate(id,u,v,h+.041,w,H)
    }
    function screen(id,u,v,h,w,H=w*.701){
      if(v<.71){
        B(u,v*.5,h,.111,v,.075,ink)
        B(u,.022,h,w*.537,.042,.157,dark)
      }
      B(u,v,h,w+.063,H+.066,.088,dark)
      B(u,v,h+.045,w+.032,H+.025,.014,ink)
      plate(id,u,v,h+.055,w,H)
      G(u+w*.389,v-H*.5-.015,h+.057,.024,.009,.01,id%2?ice:gold)
    }
    function circle(u,v,h,r,c,rc=0){
      for(let j=0;j<18;j++){
        const a=j*TAU/18,b=(j+1)*TAU/18
        const coord=(t,r)=>at(u+cos(t)*r,v+sin(t)*r,h)
        t.quad(coord(a,r),coord(b,r),coord(b,rc),coord(a,rc),c,3)
      }
    }
    function reel(u,v,h,r){
      circle(u,v,h,r,dark)
      circle(u,v,h+.003,r*.961,metal)
      circle(u,v,h+.006,r*.887,ink)
      circle(u,v,h+.008,r*.763,0x433425)
      for(let i=0;i<3;i++){
        const a=i*TAU/3
        line([u,v,h+.026],[u+cos(a)*r*.826,v+sin(a)*r*.826,h+.026],r*.124,metal)
      }
      circle(u,v,h+.051,r*.232,canvas);circle(u,v,h+.056,r*.128,ink)
    }
    function bookshelf(u,v,h,w,H,N=5,files=false){
      B(u,v,h,w,H,.158,files?ink:walnut,files?3:4)
      for(const s of [-1,1])B(u+s*(w/2-.017),v,h+.055,.053,H,.196,files?metal:walnut,files?3:4)
      for(let i=0;i<N;i++){
        const Y=v-H*.5+(H/N)*i
        B(u,Y+.031,h+.07,w,.056,.221,files?metal:walnut,files?3:4)
        let x=-w*.5+.073
        while(x<w*.5-.16){
          const width=files?.157:.054+rand()*.074
          const l=(H/N-.066)*(files?.953:.639+.339*rand())
          const paint=[0x743429,0xcb8b47,0x344535,0xa68b63,0x7c7257,0x334758][Math.floor(rand()*6)]
          B(u+x+width/2,Y+.061+l/2,h+.125,width-.004,l,.096,paint,0)
          if(rand()<.64)B(u+x+width/2,Y+.05+l*.723,h+.176,width*.67,files?.091:.023,.008,canvas)
          x+=width
          if(!files&&rand()<.102)x+=.126
        }
      }
    }
    function instrument(u,v,h,w,paint=indigo){
      B(u,v,h,w,.327,.263,paint)
      for(const i of [-1,1]){
        B(u+i*w*.427,v,h+.129,.012,.291,.02,metal)
        B(u+i*w*.338,v,h+.142,.097,.097,.058,dark)
        B(u+i*w*.338,v+.018,h+.172,.011,.045,.006,cream)
      }
      B(u,v+.058,h+.137,w*.48,.112,.013,ink)
      for(let i=-7;i<=7;i++)G(u+i*w*.026,v+.061,h+.145,.007,i%3?.059:.086,.009,i===3?rust:gold)
      for(let i=-3;i<=3;i++)B(u+i*w*.06,v-.073,h+.141,w*.044,.066,.028,i%2?canvas:dark)
    }
    function keyboard(u,v,h,w){
      B(u,v,h,w,.031,.232,ink)
      for(let i=-5;i<=5;i++)for(let j=0;j<4;j++)
        B(u+i*w*.085,v+.021,h+(j-1.5)*.052,.074*w,.018,.044,i===4&&j===2?rust:metal)
    }
    function sheets(u,v,h,w,count=6){
      for(let j=0;j<count;j++){
        const x=u+(rand()-.5)*w*.56,z=h+(rand()-.5)*w*.312
        B(x,v+j*.006,z,w*.41,.006,w*.51,j%3?palePaper:canvas,0)
        for(let i=0;i<6;i++)B(x,v+j*.006+.0037,z+.024*(i-2.5),w*(.146+rand()*.142),.001,.006,ink)
      }
    }
    function toolRack(u,v,h,w,H){
      B(u,v,h,w,H,.099,0x4b4c43)
      for(const q of [-1,1])B(u,v+q*(H*.5-.039),h+.053,w,.066,.071,metal)
      for(let i=0;i<9;i++){
        const x=u+(i-4)*w*.093,Y=v+H*.268
        const d=(.389+.229*rand())*H
        const paint=[clay,gold,dark][i%3]
        B(x,Y-d*.5,h+.089,.036,d,.042,metal)
        if(i%2===0){
          B(x,Y,h+.089,.124,.068,.059,metal)
          B(x,Y-d+.026,h+.098,.071,.198,.066,paint)
        }else{
          B(x,Y-.021,h+.092,.066,.184,.076,paint)
          for(const q of [-1,1])line([x,Y-d+.056,h+.098],[x+q*.063,Y-d-.032,h+.098],.016,metal)
        }
      }
    }
    function lid(u,v,h,r,c){
      const count=12
      for(let i=0;i<count;i++){
        const a=TAU*i/count,b=TAU*(i+1)/count
        const A=at(u,v,h),B=at(u+r*cos(a),v,h+r*sin(a)),C=at(u+r*cos(b),v,h+r*sin(b))
        t.quad(A,C,B,B,c)
      }
    }
    function pot(u,v,h,R=1){
      const p=(x,y,z)=>at(u+x*R,v+y*R,h+z*R)
      t.pole(p(0,0,0),p(0,.187,0),.112*R,0x934528,0,9,1.32)
      t.pole(p(0,.177,0),p(0,.22,0),.157*R,0xbc6c49,0,9)
      lid(u,v+.221*R,h,.149*R,0x56381d)
      for(let j=0;j<19;j++){
        const a=j*2.53,tall=.461+rand()*.359,x=cos(a),z=sin(a),w=.026+rand()*.043,d=.18+rand()*.18
        const A=p(0,.217,0),B=p(x*d*.63+z*w,tall*.92,z*d*.63-x*w),C=p(d*x,tall,z*d),D=p(x*d*.63-z*w,tall*.92,z*d*.63+x*w)
        const c=[0x648034,0x356137,0x9b9e45,0x47752b][j%4]
        t.quad(A,B,C,D,c);t.quad(A,D,C,B,c)
      }
    }
    function mug(u,v,h,paint){
      t.pole(at(u,v,h),at(u,v+.111,h),.054,paint,0,10,1.08)
      lid(u,v+.112,h,.056,cream)
      lid(u,v+.114,h,.047,0x482718)
      line([u+.039,v+.091,h],[u+.091,v+.083,h],.009,paint)
      line([u+.091,v+.083,h],[u+.091,v+.034,h],.009,paint)
      line([u+.091,v+.034,h],[u+.042,v+.024,h],.009,paint)
    }
    function conduit(points,paint=ink,width=.014){
      for(let j=1;j<points.length;j++)line(points[j-1],points[j],width,paint)
    }
    function clipboard(u,v,h){
      B(u,v,h,.488,.572,.037,walnut,4)
      B(u,v,h+.022,.429,.529,.007,canvas)
      B(u,v+.234,h+.031,.213,.064,.011,metal)
      for(let i=0;i<18;i++)B(u-.046*rand(),v+.164-i*.021,h+.031,.208+rand()*.116,.009,.004,i===0?clay:ink)
      B(u+.132,v-.218,h+.031,.093,.035,.005,clay)
    }
    function bin(u,v,h){
      t.pole(at(u,v,h),at(u,v+.37,h),.124,0x506562,3,9,1.34)
      t.pole(at(u,v+.332,h),at(u,v+.38,h),.177,ink,3,9)
      lid(u,v+.381,h,.166,dark)
      for(let j=0;j<6;j++)B(u+(rand()-.5)*.212,v+.383+rand()*.035,h+(rand()-.5)*.18,.09,.043,.08,j%3?canvas:cream)
    }
    function alertLamp(u,v,h,c){
      B(u,v,h,.246,.349,.114,ink)
      G(u,v,h+.073,.197,.274,.108,c)
      for(let i=-1;i<=1;i++)B(u,v+i*.092,h+.129,.227,.019,.032,ink)
      L(u,v,h+.294,.18,1.239)
    }
    function wallKit(u,v,h,base){
      B(u,v,h,.589,.72,.128,base)
      for(let i=-1;i<=1;i++){
        B(u,v+i*.203,h+.082,.459,.142,.059,metal)
        B(u-.124,v+i*.203,h+.121,.167,.08,.027,ink)
        G(u+.091,v+i*.203,h+.121,.033,.038,.016,ice)
        B(u+.158,v+i*.203,h+.124,.041,.036,.037,rust)
      }
      for(const q of [-1,1])B(u+.168*q,1.659,h-.013,.042,3.207,.02,base)
    }
    const palePaper=0xf3dfb9
    return {B,G,L,at,line,glow,plate,rug,shade,lid,label,framed,screen,circle,reel,bookshelf,instrument,keyboard,sheets,toolRack,pot,mug,bin,alertLamp,wallKit,clipboard,conduit}
  }
  // The tall cabinets in narrow return corridors face along X. Preserve
  // the walkable envelope while turning the wide faces into service bays.
  for(const b of map.blocks){
    if(b.kind!=='cabinet'&&b.kind!=='server'||b.w>=b.d)continue
    const x=Math.sign(b.x),s=Math.abs(b.x)<16&&Math.abs(b.x)>13?x:-x
    const f=bay(b.x+s*b.w*.5,b.low,b.z,s,0)
    const H=b.h-b.low,W=b.d-.03
    if(b.kind==='cabinet'){
      const lab=b.x<0,over=b.low>2
      const n=Math.max(2,Math.floor(W/.53)),w=W/n
      for(let i=0;i<n;i++){
        const u=-W*.5+w*(i+.5)
        f.B(u,H*.5,.003,w-.024,H-.084,.029,lab?(over?0x327679:0x65797b):(over?0xa78d62:0x778278))
        for(let j=0;j<4;j++)f.B(u,H-.21-.041*j,.023,w*.629,.021,.03,ink)
        f.B(u,H-.476,.019,w*.53,.11,.024,ink)
        f.label('РС   '+(14+i),u,H-.476,.036,w*.474,'#ded0b2','#302f2b')
        f.B(u+w*.312,H*.46,.033,.051,.195,.04,metal)
        f.B(u+w*.31,H*.468,.053,.024,.101,.043,dark)
        f.B(u,.145,.021,w*.443,.037,.018,ink)
      }
      if(W>2.5&&b.sector==='main'&&map.variant!==1){
        f.label(lab?(over?'НАБЛЮДЕНИЯ':'РЕМОНТ'):(over?'КОНТРОЛЬ':'ПРИЁМ ГРУЗОВ'),0,2.577,-.771,1.966,lab?'#234d66':'#8a442c')
        if(over)f.L(-.18,2.23,.31,.217,1.741)
      }
    }else{
      for(const q of [-1,1]){
        const u=q*W*.247
        f.B(u,H*.5,.018,W*.448,H-.12,.047,ink)
        for(let i=0;i<13;i++){
          const y=.201+.137*i
          f.B(u,y,.049,W*.407,.114,.03,dark)
          for(let j=0;j<3;j++)f.G(u-.301+j*.046,y,.071,.022,.011,.015,(i+j)%4?ice:gold)
          f.B(u+.188,y,.063,.233,.056,.015,i%3?metal:walnut)
        }
      }
      f.L(0,1.123,.171,.247,1.74)
    }
  }
  for(const s of [-1,1]){
    const a=bay(9.37*s,0,0,-s,0)
    a.framed(s>0?0:1,0,1.701,.07,1.93,1.37)
    a.label(s>0?'ВОСТОК':'ЗАПАД',0,2.719,.087,1.816,s>0?'#90532f':'#164762')
    a.L(0,2.441,.471,.578,2.812)
    const b=bay(9.37*s,3.6,0,-s,0)
    b.framed(s>0?11:10,0,1.667,.064,2.078,1.449)
    b.L(0,2.446,.459,.715,2.85)
    // Distinct stair paint is visible from either landing.
    const rail=bay(12.859*s,0,0,-s,0)
    for(let i=0;i<3;i++){
      const y=2.84+i*.136
      rail.line([-3.69,y-1.845,.022],[3.7,y+1.85,.022],.036,s>0?clay:indigo)
    }
    for(const n of [-1,1]){
      const v=bay(9.644*s,0,n*2.023,s,0)
      const y=(s*n>0?4.5:2.7)
      v.framed(s>0?10:11,0,y,.078,1.266,1.152)
      v.L(.062,y+.291,.361,.443,2.23)
    }
  }
  dressRooms(map,bay,lights)
  if(map.variant===1)lightBridges(map,bay,lights)
  return {
    finish(mat,lamp){
      for(const tile of layers)tile.meshes=[
        tile.solid.draw(group,mat,false,true),tile.lit.draw(group,lamp,false,true),
        tile.prints.draw(group,printMaterial,false,true)].filter(Boolean)
      for(const t of layers){delete t.solid;delete t.lit;delete t.prints}
    },
    update(camera,high,reach){
      const p=camera.position
      for(const t of layers){
        const dy=Math.abs(p.y-1.63-t.y*3.6)
        // The gallery overlooks the upper chandelier and the hearth across
        // both levels. Keep these two landmarks visible from either end.
        const atrium=map.variant===1&&t.x===0&&((t.y===2&&t.z===0)||(t.y===1&&t.z===12))
        const range=Math.max(atrium?23:0,Math.min(reach*.76,high?34:24))
        const show=dy<6.17&&Math.hypot(p.x-t.x,dy*2.29,p.z-t.z)<range
        for(const o of t.meshes)o.visible=show
      }
    },
    dispose(){tex.dispose();printMaterial.dispose()}
  }
}

// Shared geometry and destructible batches for the coastal station.
export {Layer, panels, shatter, contact, printShop, lightField}

// Alpine resort. Visible, load-bearing edges are taken from the same
// plan as the bullet simulation. Floorplates change size at every level.
const snow=0xf4faff,iron=0x293441,dark=0x162331,copper=0xb67b3e,
      bronze=0x795335,cedar=0x8d4d2b,walnut=0x4a271b,ash=0x69341d,
      ivory=0xebe2cb,stone=0xb7b3ac
const sides=[-1,1],step=3.6
const abs=Math.abs,ceil=Math.ceil,min=Math.min,max=Math.max
// Navigation includes the terrace at the top of each extension. The
// outside finish and illumination stop at that height, one storey sooner.
function storeys(map){
  const core=map.footprints?.[3]||map.footprint
  return [0,step,step*2].map(base=>core.concat((map.wings||[]).filter(w=>w.top>base+.1)
    .map(w=>[(w.x0+w.x1)/2,(w.z0+w.z1)/2,w.x1-w.x0,w.z1-w.z0])))
}
export function insideGLSL(map){
  const levels=storeys(map)
  const flat=new Map()
  for(const [i,lev] of levels.entries())for(const rect of lev)flat.set(rect.join(' '),[...rect,(i+1)*step])
  return '('+Array.from(flat.values(),([x,z,w,d,y])=>
    '(P.y<'+(y-.024).toFixed(3)+'&&abs(ext.x-('+x.toFixed(3)+'))<'+(w*.5+.015).toFixed(3)+'&&abs(ext.y-('+z.toFixed(3)+'))<'+(d*.5+.015).toFixed(3)+')'
  ).join('||')+'?1.:0.)'
}

// Material slots reserved for the envelope. The cold reflection and the
// warm louvres behind the glass move at different rates when strafing.
export const facadeGLSL=`
      if(K>18.5){
        vec2 plank=vec2(st.x*5.45,st.y*.274);
        float tone=fract(floor(plank.x)*.719);
        vec2 grain=vec2(plank.x*.065,plank.y+tone);
        c*=texture2D(timber,grain).rgb*2.99*(.824+.405*tone);
        c*=1.-.54*mortar(plank,.028);
        spec=.135;
      }else if(K>17.5){
        // Weathered pale plaster with a dark washed base.
        c*=.535+.327*dirt+.42*texture2D(wallTex,st*.281).r;
        c*=.72+.28*smoothstep(.0,.58,fh+.195*bump);
        spec=.024;
      }else if(K>16.5){
        float board=st.x*1.612;
        c*=.741+.218*fract(floor(board)*.577)+bump*.32;
        c*=1.-.568*mortar(vec2(board,.5),.013);
        c+=vec3(.068)*smoothstep(.937,.986,fract(board));
        spec=.566;
      }else if(K>15.5){
        float washed=smoothstep(.05,.46,fh);
        c*=pow(texture2D(rock,st*.236).rgb,vec3(1.937))*2.379*(.825+.175*washed);
        spec=.098;
      }else if(K>14.5){
        vec3 r=reflect(normalize(P-cameraPosition),normalize(N));
        float fringe=pow(1.-abs(dot(normalize(P-cameraPosition),normalize(N))),2.);
        float angle=atan(r.z,r.x)*.159155+.5;
        float elev=asin(clamp(r.y,-1.,1.));
        vec2 glassUV=vec2(.06+.94*fract(angle*2.+.184),clamp(.255+elev*.709,.014,.977));
        vec3 horizon=texture2D(summit,glassUV).rgb;
        float vista=sin(angle*51.)*.059+.117*texture2D(rock,vec2(angle*5.73,.7)).r;
        vec3 view=mix(vec3(.033,.074,.123),horizon*.88+vec3(.024,.069,.102),smoothstep(vista-.216,vista+.043,r.y));
        float shade=fract(st.x*4.21-(r.z+r.x)*1.67);
        vec3 drape=c*(.43+.331*dirt+.274*smoothstep(.329,.873,shade));
        float blinds=smoothstep(.85,.97,sin(st.x*4.47+fh*3.3+angle*3.6));
        c=mix(drape*(.627+.15*blinds),view,.399+.531*fringe);
        c+=.055*smoothstep(.742,.986,dirt);
        spec=.94;
`

function frame(t,lit,x,y,z,nx,nz){
  const at=(u,v,q)=>[x+nz*u+nx*q,y+v,z-nx*u+nz*q]
  const B=(u,v,q,w,h,d,c,k=4)=>t.box(...at(u,v,q),nx?d:w,h,nx?w:d,c,k)
  const G=(u,v,q,w,h,d,c)=>lit.box(...at(u,v,q),nx?d:w,h,nx?w:d,c)
  const beam=(a,b,r,c,k=4,n=4)=>t.pole(at(...a),at(...b),r,c,k,n)
  return {at,B,G,beam}
}
function double(t,a,b,c,d,col,k=4){
  t.quad(a,b,c,d,col,k);t.quad(d,c,b,a,col,k)
}

export function builtForm(t,lit,b,map){
  if(b.kind==='ridgeBlock')return true
  if(b.kind==='ridge'){
    const across=map.blocks.some(p=>p.kind==='ridgeBlock'&&p.x===b.x&&p.z===b.z&&p.w===b.w)
    if(across){
      // Rotate a single local gable definition round the east lookout.
      const pos=([u,v,f])=>[b.x+f,v,b.z-u]
      const rotate=layer=>({
        box(x,y,z,w,h,d,c,k){layer.box(b.x+z,y,b.z-x,d,h,w,c,k)},
        pole(a,p,...rest){layer.pole(pos(a),pos(p),...rest)},
        quad(a,p,q,r,...rest){layer.quad(pos(a),pos(p),pos(q),pos(r),...rest)}
      })
      gable(rotate(t),rotate(lit),{...b,x:0,z:0,w:b.d,d:b.w})
    }else gable(t,lit,b)
    return true
  }
  const {x,z,w,d,h,low}=b
  if(b.kind==='parapet'){
    const X=w>d,span=X?w:d,stained=Math.abs(z)>23&&x<0,edge=stained?walnut:dark
    const plank=(u,v,W,H,D,c,k)=>t.box(x+(X?u:0),v,z+(X?0:u),X?W:D,H,X?D:W,c,k)
    plank(0,(h+low)/2,span,h-low-.052,.174,stained?cedar:iron,stained?19:17)
    plank(0,low+.138,span,.193,.205,edge,4)
    plank(0,h-.068,span+.039,.115,.264,edge,4)
    plank(0,h+.016,span+.058,.068,.28,snow,11)
    const n=ceil(span/2.24)
    for(let j=0;j<=n;j++){
      const p=(j/n-.5)*(span-.17)
      plank(p,(h+low)/2,.139,h-low,.252,edge,stained?4:3)
      plank(p,h-.212,.16,.057,.262,copper,3)
    }
    return true
  }
  if(b.kind==='lookout'){
    t.box(x,(h+low)/2,z,w,h-low,d,h<low+1?stone:dark,h<low+1?16:17)
    if(h<low+1)t.box(x,h-.047,z,w+.053,.093,d+.053,copper,3)
    return true
  }
  if(b.kind==='roofBlock'){
    t.box(x,(h+low)/2,z,w+.142,h-low,d+.142,iron,17)
    t.box(x,h-.015,z,w+.294,.109,d+.294,snow,11)
    t.box(x,low+.045,z,w+.19,.093,d+.19,walnut,4)
    return true
  }
  return false
}

function gable(t,lit,{x,z,w,d,h,low:y}){
  const rise=4*(h-y),eave=rise*.215,lift=rise-eave,abuts=z< -20
  t.box(x,y+eave/2,z,w,eave,d,cedar,19)
  for(const sign of sides){
    const {at,B,G,beam}=frame(t,lit,x,y,z+sign*d*.5,0,sign)
    const trim=abuts&&sign===1
    if(!trim){
    double(t,at(-w/2,eave,0),at(0,rise,0),at(w/2,eave,0),at(0,eave,0),walnut,19)
    B(0,eave,.093,w+.382,.219,.286,walnut)
    B(0,eave-.112,.125,w+.442,.033,.171,copper,3)
    const rafter=(u,r=.125)=>[u*w*.5,rise-lift*abs(u),r]
    for(let i=-4;i<=4;i++){
      const u=i*.19,m=rise-lift*abs(u),W=w*.077
      if(i===0){
        B(0,rise*.492,.123,.199,rise,.222,walnut)
        continue
      }
      const H=m-eave-lift*.078-.203
      if(H>.12){
        B(u*w*.5,eave+.102+H/2,.032,W,H,.046,0xebae6f,15)
        B(u*w*.5,eave+.112,.062,W,.105,.019,0xbb7145,3)
        B(u*w*.5,eave+.156+.34*H,.054,W,.046,.044,walnut)
      }
      const P=u-Math.sign(u)*.095,h=rise-lift*abs(P)
      B(P*w*.5,(h+eave)/2,.086,.112,h-eave,.139,walnut)
    }
    for(const q of sides){
      beam(rafter(0),rafter(q*1.08),.141,walnut)
      beam([w*.077*q,eave+.025,.162],rafter(.533*q,.162),.124,cedar)
      beam([w*.326*q,.081,.117],[w*.40*q,eave+.018,.126],.076,walnut)
      beam(rafter(0,.294),rafter(q*1.115,.294),.171,cedar)
      beam(rafter(0,.428),rafter(q*1.118,.428),.041,copper,3)
      beam([w*.314*q,eave+.071,.121],rafter(.802*q,.121),.085,cedar)
      for(let i=0;i<7;i++)G(...rafter(q*(.168+i*.136),.371),.061,.075,.063,0xffbd64)
    }
    }
    const P=(u,v,q)=>[x+sign*u*(w*.5+.342),y+rise+.12+v-u*lift*(1+.684/w),z+q*(d*.5+(abuts&&q>0?.011:.494))]
    for(const [v,c,k] of [[-.141,walnut,4],[.179,snow,11]]){
      double(t,P(0,v,-1),P(0,v,1),P(1,v,1),P(1,v,-1),c,k)
      const lip=v<0?walnut:snow
      for(const q of sides)double(t,P(0,v,q),P(1,v,q),P(1,0,q),P(0,0,q),lip,k)
      double(t,P(1,v,-1),P(1,v,1),P(1,0,1),P(1,0,-1),lip,k)
    }
    for(let i=-3;i<=3;i++)t.box(x+sign*(w*.5-.02),y+eave*.48,z+i*d*.155,.51,.138,.15,walnut,4)
  }
}

// The outline is the union of the occupied wings. Evaluate both sides
// of every cut so no flashings pass through the interior of an extension.
const contains=(plan,x,z)=>plan.some(([a,b,w,d])=>abs(x-a)<w*.5&&abs(z-b)<d*.5)
function boundaries(plan){
  const coords=(n)=>[...new Set(plan.flatMap(r=>sides.map(q=>r[n]+q*r[n+2]/2)))].sort((a,b)=>a-b)
  const runs=[]
  for(const vertical of [false,true]){
    const A=coords(vertical?0:1),B=coords(vertical?1:0)
    for(const a of A){
      let first=null,last
      for(let i=0;i<B.length;i++){
        const b=(B[i]+B[i+1])*.5
        const side=off=>vertical?contains(plan,a+off,b):contains(plan,b,a+off)
        const n=i<B.length-1?Number(side(-.15))-Number(side(.15)):0
        if(last!==n){
          if(first!=null){
            const center=(first+B[i])/2
            runs.push([vertical?a:center,vertical?center:a,vertical?last:0,vertical?0:last,B[i]-first])
          }
          first=n?B[i]:null
          last=n
        }
      }
    }
  }
  return runs
}

// Attach a continuous sheet to the actual unbroken part of a wall.
// For a wall shared with a lower wing only the exposed portion survives.
function panels(plan,b,visit){
  if(b.kind!=='wall'||b.h-b.low<3.2||b.low<-.05||min(b.w,b.d)>.42)return
  const X=b.w<b.d,point=X?b.x:b.z,center=X?b.z:b.x,width=X?b.d:b.w
  for(const [x,z,nx,nz,len] of plan){
    if(X!==!!nx||abs(point-(X?x:z))>.045)continue
    const mid=X?z:x
    const a=max(mid-len/2,center-width/2),c=min(mid+len/2,center+width/2)
    if(c-a<.26)continue
    visit(X?x:(a+c)/2,b.low,X?(a+c)/2:z,nx,nz,c-a)
  }
}
function canopy(t,f,u,v,w,d,drop=.465){
  const {B,at,beam}=f
  const point=(side,q,dy)=>at(u+side*w/2,v+dy-q*drop,.136+(d-.136)*q)
  for(const [y,c,k] of [[-.125,walnut,4],[.092,snow,11]]){
    double(t,point(-1,0,y),point(1,0,y),point(1,1,y),point(-1,1,y),c,k)
    for(const s of sides)double(t,point(s,0,y),point(s,1,y),point(s,1,0),point(s,0,0),c,k)
  }
  B(u,v-drop-.065,d,w+.048,.152,.169,walnut)
  B(u,v-drop+.056,d,w+.065,.095,.189,snow,11)
  for(const sign of sides){
    const x=u+sign*(w/2-.214)
    beam([x,v-drop-.64,.192],[x,v-drop-.095,d-.126],.082,walnut)
  }
  const n=ceil(w/.166)
  for(let i=0;i<n;i++){
    const noise=Math.sin(i*131.31+w*14)
    if(noise<-.226)continue
    const x=u+((i+.57+noise*.154)/n-.5)*w
    t.pole(at(x,v-drop+.008,d+.044),at(x,v-drop-.136-.152*noise,d+.077),.034+noise*.018,0xcdeaff,11,4,.022)
  }
}
function panes(f,u,v,w,h,tint,count,style){
  const {B,G}=f
  const edge=style?walnut:dark
  B(u,v,.158,w+.043,h+.044,.114,edge,4)
  B(u,v,.224,w-.104,h-.122,.024,tint,15)
  for(const q of sides){
    B(u+q*(w*.5-.035),v,.205,.094,h,.14,edge,3)
    B(u,v+q*(h*.5-.035),.204,w,.097,.158,edge,3)
  }
  for(let j=1;j<count;j++)B(u+(j/count-.5)*w,v,.246,.063,h-.128,.067,edge,3)
  if(h>1.42)B(u,v+h*.271,.249,w-.087,.048,.054,edge,3)
  if(style){
    B(u,v-h*.5,.244,w+.17,.099,.218,ash)
    B(u,v-h*.5+.068,.291,w+.182,.06,.142,snow,11)
    for(const q of sides){
      B(u+q*(w*.5+.139),v,.174,.247,h,.104,0x24534f,19)
      for(const d of sides)B(u+q*(w*.5+.148),v+d*h*.348,.226,.235,.043,.055,iron,3)
    }
  }else if(tint!==0x46667a){
    G(u,v+h/2-.165,.244,w-.186,.019,.031,0xfaa159)
  }
}
function lantern(f,lights,u,v){
  const {at,B,G}=f
  B(u,v,.238,.187,.557,.216,iron,3)
  G(u,v,.339,.148,.387,.107,0xffbe75)
  B(u,v+.299,.304,.227,.082,.309,dark,3)
  B(u,v+.359,.31,.25,.046,.312,snow,11)
  B(u,v-.232,.309,.208,.073,.286,dark,3)
  B(u,v,.391,.022,.398,.022,dark,3)
  lights.push([...at(u,v,.506),.784,2.68,[1.41,.684,.329]])
}
function sign(f,labels,nx,nz,u,v,w,text,bg='#1c3540',fg='#ffdf92',q=.256){
  const {B,at}=f
  B(u,v,q,w+.136,w*.25+.104,.087,walnut)
  B(u,v+w*.125+.072,q+.017,w+.18,.066,.152,snow,11)
  labels.label(text,...at(u,v,q+.046),nx,nz,w,bg,fg)
}
function sunburst(f,u,v,q,r){
  // Forged brass compass rose, also used to recognise the observatory.
  const {beam}=f,p=(i,d)=>[u+Math.sin(i)*r*d,v+Math.cos(i)*r*d,q]
  for(let i=0;i<24;i++){
    const t=i*Math.PI/12
    beam(p(t,.822),p(t+Math.PI/12,.822),.029*r,copper,3)
    if(i%3===0){
      const d=i%6===0?1.078:.792
      for(const s of sides)beam(p(t,d),p(t+s*Math.PI/4,.226),.034*r,copper,3)
    }
  }
}
function cladding(t,lit,labels,lights,x,y,z,nx,nz,w,gallery){
  const f=frame(t,lit,x,y,z,nx,nz)
  const {B,G,beam,at}=f
  const top=y>7,ground=y<.1
  const stones=(x<-24.8&&z>-.8)||(x>-12&&x<1&&z<-12&&nx!==1)
  const east=x>24.94&&z>-4.09
  const stage=x<-10&&z>20.14
  const portico=abs(x)<5.12&&z>20.14
  const hangar=x>12&&z>20.14||x<-25.08
  const north=z<-20.14
  const light=0xe2a063,cold=0x46667a
  let [c,k]=ground?[stone,16]:top?[cedar,19]:[0xa1663d,5]
  if(hangar)[c,k]=[0x495763,17]
  else if(portico)[c,k]=[walnut,19]
  else if(stage)[c,k]=ground?[0xc9bfa7,16]:[0x874130,19]
  else if(north)[c,k]=ground?[0xb7b7b4,16]:[0x673724,19]
  else if(east)[c,k]=top?[0x50616b,17]:[0x844d30,19]
  else if(stones)[c,k]=[y?0xc2b8a6:0xb4ada1,16]
  else if(!ground&&((nx>0&&z<0)||(z<0&&x<0)||(nz>0&&x>9&&x<23)))[c,k]=top?[0x6a331d,19]:[ivory,18]
  else if(!ground&&x>-6&&x<6&&nz>0)[c,k]=[0x623722,19]
  if(gallery){
    if(ground)[c,k]=[0x75948d,16]
    else if(top)[c,k]=[stage?0x9b6438:0x1f4948,19]
    else [c,k]=[east||hangar?0x254c4a:0xe3cfaa,18]
    if(w>1.57)G(0,3.192,.184,w-.34,.037,.052,0xffbd69)
  }
  // Set the outer face 4 cm forward of the structural 24 cm wall. The
  // projected cladding ends precisely at a destructible panel or aperture.
  B(0,1.707,.139,w-.003,3.407,.052,c,k)
  if(w<.56)return
  if(ground)B(0,.163,.151,w,.317,.101,iron,8)
  if(portico){
    if(nx&&w>1.4)panes(f,0,1.827,w-.515,2.49,0xbe8651,4,false)
    if(nz){
      B(0,1.717,.165,w-.04,3.37,.152,stone,16)
      B(0,.457,.251,w+.02,.861,.151,iron,17)
      lantern(f,lights,0,1.968)
    }
    return
  }
  for(const sign of sides){
    const u=sign*(w/2-.106)
    if((w<1.49&&sign===1)||stones||north&&ground)continue
    B(u,1.668,.166,.17,3.336,.15,hangar?dark:walnut,hangar?3:4)
    B(u,.286,.193,.189,.567,.179,hangar?dark:iron,3)
    if(!hangar)B(u,2.952,.197,.203,.032,.16,copper,3)
  }
  if(w<1.79)return
  if(stones){
    if(ground&&w>3.56){
      const len=min(w*.68,4.1)
      // Braced firewood bins built into the blind masonry.
      B(0,.821,.183,len,1.287,.177,walnut)
      for(let i=0;i<8;i++){
        const u=(i%2?.032:-.019)
        B(u,.311+i*.143,.267,len-.15,.122,.076,i%3?ash:cedar)
      }
      for(let i=-1;i<=1;i++)B(i*(len/2-.075),.819,.286,.088,1.391,.124,iron,3)
      B(0,1.535,.246,len+.109,.072,.354,snow,11)
    }else if(top&&w>3.5){
      for(let i=-1;i<=1;i++)B(i*.57,1.952,.175,.292,1.49,.073,dark,17)
      canopy(t,f,0,3.562,w-.186,1.32,.793)
    }
  }else if(hangar){
    if(w>2.63){
      if(w<6.5)canopy(t,f,0,3.349,w-.197,.872,.378)
      const W=min(w-.723,4.81)
      panes(f,0,2.489,W,.744,cold,ceil(W/.801),false)
      const n=ceil(W/.686)
      for(let j=0;j<n;j++)B((j+.5-n*.5)*W/n,2.488,.264,.03,.758,.088,dark,3)
      B(0,1.974,.233,W+.14,.136,.234,dark,3)
      if(w>4.41)sign(f,labels,nx,nz,0,1.194,2.663,x<0?'СНЕГОХОДЫ':'АНГАР   02','#37424b')
    }
    B(0,.479,.193,w,.067,.05,0xd0a550,3)
  }else if(stage){
    if(ground&&w>3.1){
      canopy(t,f,0,3.278,w-.188,.914,.331)
      sign(f,labels,nx,nz,0,1.522,min(w-.95,3.41),'ПРОКАТ   /   SKI','#9c311f')
      lantern(f,lights,-w*.5+.374,2.048)
    }else if(!ground&&w>1.58&&w<2.92){
      // Patinated brass star in the slim bay beside the climbing line.
      sunburst(f,0,1.787,.211,min(.724,w*.315))
    }else if(y>0&&w>2.92){
      panes(f,0,1.802,w-.738,2.49,light,ceil(w/1.031),false)
      canopy(t,f,0,3.52,w-.197,.816,.313)
      for(const q of sides)beam([q*(w*.5-.294),2.381,.213],[q*(w*.5-.294),3.142,.745],.084,walnut)
    }
  }else if(north){
    if(nz<0){
      if(ground){
        B(0,1.705,.18,w*.322,3.389,.08,iron,17)
        sign(f,labels,nx,nz,0,1.631,3.11,'ОБСЕРВАТОРИЯ','#0a2539')
        for(const q of sides)lantern(f,lights,w*.118*q,1.707)
      }else{
        B(0,1.705,.18,w*.322,3.389,.081,iron,17)
        sunburst(f,0,1.797,.261,1.278)
        for(const q of sides)panes(f,w*.316*q,1.765,w*.257,2.228,cold,3,false)
      }
    }else if(!ground&&w>3.74)panes(f,0,1.81,w-.95,1.762,light,4,false)
  }else if(east){
    if(w>3.137){
      const count=ceil(w/1.417)
      if(w>8.37&&ground){
        for(const q of sides)panes(f,q*w*.257,1.817,w*.417,2.4,cold,4,false)
      }else if(top||w>6.443){
        panes(f,0,1.799,w-.518,2.582,top?cold:light,count,false)
        if(top){
          canopy(t,f,0,3.577,w-.111,1.241,.723)
          const n=ceil(w/.81)
          for(let j=0;j<n;j++)B((j+.5-n*.5)*(w-.461)/n,1.82,.354,.065,2.79,.24,cedar)
        }
      }else for(const q of sides)beam([q*(w*.5-.237),.116,.212],[-q*(w*.5-.237),3.196,.212],.097,walnut)
    }
  }else if(w>3.3&&nz>0&&abs(x)<6&&!ground){
    panes(f,0,1.752,w-.542,2.707,y>7?light:cold,4,false)
    B(0,.281,.232,w-.15,.136,.227,walnut)
    if(top)canopy(t,f,0,3.581,w-.074,1.233,.627)
    for(const q of sides)beam([q*(w*.5-.139),2.4,.174],[q*(w*.5-.778),3.281,.211],.084,cedar)
  }else if(ground){
    if(w>3.294&&z>-17.3){
      const W=min(w-.923,3.84)
      panes(f,0,2.149,W,1.159,cold,ceil(W/1.043),false)
      B(0,1.447,.229,W+.214,.147,.241,ash)
    }
  }else if(w>2.56){
    if(w>4.3&&(top||nz<0)){
      const n=Math.floor((w-.341)/2.641)
      for(let i=0;i<n;i++)panes(f,(i+.5-n*.5)*(w-.354)/n,1.788,min((w-.459)/n-.776,2.027),1.733,light,2,true)
      if(top)canopy(t,f,0,3.554,w-.158,1.327,.672)
    }else{
      B(0,1.622,.171,.152,3.18,.156,walnut)
      for(const s of sides){
        const u=s*(w/2-.192)
        beam([u,3.185,.171],[0,.116,.171],.081,walnut)
      }
    }
  }
}
export function envelope(t,lit,out,labels,map,lights){
  const levels=storeys(map),runs=levels.map(boundaries)
  for(const [index,level] of runs.entries())for(const [x,z,nx,nz,w] of level){
    const y=(index+1)*step,f=frame(t,lit,x,y,z,nx,nz)
    const {B,G,beam}=f
    const roof=!levels[index+1]||!contains(levels[index+1],x-.318*nx,z-.318*nz)
    const depth=roof?.604:.334
    B(0,-.144,.146,w+.213,.249,depth,roof?walnut:ash)
    if(roof&&index===2){
      // Broad alpine bargeboard set well below the roof exit.
      B(0,-.305,.292,w+.212,.18,.482,walnut)
      B(0,-.308,.522,w+.231,.052,.053,bronze,3)
      B(0,-.242,.423,w+.254,.076,.362,snow,11)
    }
    B(0,-.02,.178,w+.261,.086,depth+.047,snow,11)
    if(roof&&index!==2&&w>3.32){
      B(0,-.311,.294,w+.219,.159,.401,walnut)
      B(0,-.362,.461,w+.216,.03,.058,copper,3)
    }
    B(0,-.214,.163+depth/2,w+.223,.046,.037,copper,3)
    if(roof){
      const n=ceil(w/.812)
      for(let j=0;j<n;j++){
        const u=(j+.5-n/2)*w/n
        B(u,-.348,.213,.139,.177,.557,walnut)
        if(j%5===1&&nz>=0)G(u,-.411,.391,.126,.086,.119,0xffbf66)
      }
    }
    for(const q of sides){
      B(q*(w/2-.064),-1.88,.124,.224,3.371,.257,groundSkin(x,z,index),index>0?4:16)
      if(roof)beam([q*(w/2-.069),-1.041,.183],[q*(w/2-.069),-.338,.457],.069,walnut)
    }
  }
  for(const b of map.blocks){
    const r=runs[Math.round(b.low/step)]
    if(r)panels(r,b,(...p)=>cladding(t,lit,labels,lights,...p,map.variant===1))
  }
  for(const d of map.doors){
    if(!d.exterior)continue
    const X=d.axis==='x',nx=X?Math.sign(d.x):0,nz=X?0:Math.sign(d.z)
    const f=frame(t,lit,d.x,d.y,d.z,nx,nz)
    const {B,beam}=f
    const entrance=abs(d.x)<2&&d.z>10
    const title=entrance?(d.y?'ЛОДЖИЯ':'РЕЦЕПЦИЯ'):d.y>7?'СМОТРОВАЯ':d.y>0?(d.x<0?'ДОЗОР':'ВЕРАНДА'):d.z>24?d.x<0?'ПРОКАТ':'ПОГРУЗКА':d.x<-31?'ГАРАЖ':X?d.x>0?'ВОСТОК':'ЗАПАД':d.z>0?'ЮЖНЫЙ ВХОД':'СЕВЕРНЫЙ ВХОД'
    const W=(X?d.d:d.w)+.668
    sign(f,labels,nx,nz,0,2.914,min(W-.297,2.56),title,entrance?'#82331e':'#203e3e','#ffdf95',.324)
    for(const q of sides){
      const u=q*(W*.5-.074)
      B(u,1.602,.195,.201,3.147,.272,walnut)
      lantern(f,lights,u,2.073)
      beam([u,2.491,.314],[u-q*.363,2.643,.314],.056,cedar)
    }
  }
  // Steel returns and protected slit edges on the west observation
  // point. Frames use the upper and lower wall fragments, leaving the
  // entire visible opening and both counter-angles unobstructed.
  for(const b of map.blocks){
    if(b.kind!=='lookout'||b.h-b.low>.96||b.h===b.low)continue
    const level=b.h-b.low<.8?b.low+.047:b.h-.047
    t.box(b.x,level,b.z,b.w+.067,.087,b.d+.067,iron,3)
    t.box(b.x,level+.036,b.z,b.w+.079,.019,b.d+.079,copper,3)
  }
  for(const wing of map.wings||[]){
    if(!wing.porch)continue
    const f=frame(t,lit,(wing.x1+wing.x0)/2,0,wing.z1,0,1)
    const {B,beam,G}=f
    // Wide portico lettering sits on the continuous parapet. The left
    // rope still has a clear run from the courtyard to the deck.
    B(0,3.988,.148,4.23,.866,.161,iron,17)
    for(const q of sides){
      // Folded copper shade with snow cap over the stone piers.
      canopy(t,f,q*3.635,3.544,1.438,.781,.263)
    }
    labels.label(map.variant===1?'СЕВЕРНАЯ ГАЛЕРЕЯ':'БЕЛЫЙ ПЕРЕВАЛ',...f.at(0,3.988,.239),0,1,3.338,'#193444','#ffe4a3')
    for(const q of sides){
      B(q*1.918,3.988,.239,.076,.659,.044,copper,3)
      beam([q*2.979,2.364,.214],[q*2.211,3.307,.214],.102,walnut)
      B(q*3.432,.474,.243,1.29,.921,.191,stone,16)
      B(q*3.558,1.013,.208,1.12,.095,.343,walnut)
      B(q*3.558,1.071,.249,1.179,.045,.298,snow,11)
    }
    for(let j=-4;j<=4;j++)G(j*.616,3.094,.217,.116,.054,.144,0xffbf6c)
  }
}
function groundSkin(x,z,index){
  return index?x>20?iron:walnut:stone
}

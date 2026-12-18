// Hand-authored modular silhouettes. Geometry goes into the existing district
// batches, sharing their material, shadow and detail passes.
const {hypot,sin,cos,PI}=Math
const iron=0x454443,white=0xded4ba,gold=0xe2a436,green=0x43574f,rust=0x9f432c,glass=0x6e756e
const signs=[-1,1]
function beam(batch,a,b,r,c,design=4){
  const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],len=hypot(x,y,z)||1
  const d=hypot(x,z)
  const u=d?[z/d,0,-x/d]:[1,0,0]
  const v=[y*u[2]/len,(z*u[0]-x*u[2])/len,-y*u[0]/len]
  const pt=(a,k,i)=>[0,1,2].map(j=>a[j]+r*(k*u[j]+i*v[j]))
  for(let i=0;i<4;i++){
    const a0=pt(a,1,-1),a1=pt(a,1,1),b0=pt(b,1,-1),b1=pt(b,1,1)
    batch.quad(a0,a1,b1,b0,u,c,design)
    for(let k=0;k<3;k++){const w=u[k];u[k]=v[k];v[k]=-w}
  }
}

export function monument(t,s){
  const {coarse:A,trim:B,accents:C}=t
  const {x:X,z:Z,y:Y,height:h,kind,w,d}=s
  const box=(b,x,y,z,w,h,d,c,k=4)=>b.box(X+x,Y+y,Z+z,w,h,d,c,k)
  const tube=(b,x,y,z,h,r,R,c,k=4,n=12)=>b.tube(X+x,Y+y,Z+z,h,r,R,c,k,n)
  const pt=(x,y,z)=>[X+x,Y+y,Z+z]
  const span=(b,x,y,z,u,v,j,r,c,k)=>beam(b,pt(x,y,z),pt(u,v,j),r,c,k)
  const pane=(x,y,z,sx,sz,w,h,c=glass)=>A.face(X+x,Y+y,Z+z,sx,sz,w,h,c,10)
  function truss(x,y,z,H,width,c,step=4){
    const count=Math.ceil(H/step),spacing=H/count
    for(const i of signs)for(const j of signs)box(A,x+i*width,y,z+j*width,.32,H,.32,c)
    for(let i=0;i<count;i++)for(const j of signs){
      const u=i%2?width:-width
      const v=y+i*spacing
      span(A,x-u,v,z+width*j,x+u,v+spacing,z+width*j,.095,c)
      span(A,x+width*j,v,z-u,x+width*j,v+spacing,z+u,.095,c)
      box(B,x,v,z+width*j,width*2,.12,.14,c)
      box(B,x+width*j,v,z,.14,.12,width*2,c)
    }
  }
  if(kind==='cooler'){
    // Flared, weather-streaked concrete shells with open throats.
    const r=t=>10.4+7.86*(t-.784)**2+1.12*t**7
    for(let i=0;i<14;i++){
      const j=.069+.931*i/14,k=j+.931/14
      tube(A,0,h*j,0,h*(k-j),r(j),r(k),i<2?0x706d61:0xafa89a,14,28)
    }
    tube(A,0,h-.46,0,.55,12.46,12.46,0x6c6456,4,28)
    tube(A,0,h+.072,0,.058,11.82,11.82,0x302d26,4,28)
    tube(A,0,-2,0,h*.07+2,12.69,12.69,0x4c4842,5,24)
    for(let i=0;i<34;i++){
      const a=PI*i/17,u=a+.092
      for(const v of [a,a+.184])span(B,14.81*sin(v),-1,14.81*cos(v),14.41*sin(u),h*.072,14.41*cos(u),.209,0x8d857b)
    }
    for(const a of signs){
      box(A,a*10.7,3,0,.66,h*.84,.66,0x5f5345,5)
      for(let j=0;j<8;j++)box(B,a*10.7,4+j*5,0,.78,.2,.79,iron)
    }
  }else if(kind==='mast'||kind==='headframe'){
    const steel=kind==='headframe'?0x7e5133:0x787b75
    box(A,0,-2,0,w,5.17,d,0x918674,2)
    truss(0,3,0,h-5,w*.45,steel)
    if(kind==='mast'){
      for(let i=0;i<4;i++){
        const y=h*.56+i*h*.119
        box(A,0,y,0,5.48,.23,4.47,iron)
        for(const q of signs){
          box(A,q*2.1,y,0,.64,2.98,.6,i%2?0xd7d3c2:0xa4563a)
          box(B,q*1.75,y+1.18,0,1.55,.12,.15,iron)
        }
      }
      box(A,0,h-2,0,.62,4,.62,white)
      box(A,0,h+1.78,0,.58,.74,.58,0xdd3821)
      for(const j of signs)span(B,0,h*.676,0,6*j,-.15,-6*j,.023,iron)
    }else{
      box(A,0,h-4,0,8.76,3.55,6.9,rust,5)
      for(const s of signs){
        pane(0,h-3.8,s*3.48,0,s,6.74,2)
        span(A,s*2,h-4,2.48,s*4,0,17,.3,iron,17)
      }
      box(A,0,h-.5,0,9.38,.48,7.53,iron)
      for(let j=0;j<5;j++)box(B,0,h-4-j*(h-6)/5,2.48+j*2.86,4+j*.81,.27,.25,steel)
    }
  }else if(kind==='silo'){
    tube(A,0,-.71,0,h+.3,2.96,2.96,0x99a09b,5,16)
    tube(A,0,h-.41,0,.86,3.09,.3,0x6a6a5d,5)
    for(const a of [.115,.76,.932])tube(B,0,a*h,0,.27,2.998,2.998,a===.76?rust:iron,4,16)
    for(const q of signs)box(B,2.98,0,q*.38,.09,h+.51,.09,iron)
    for(let j=0;j<h*2.1;j++)box(C,3.014,j*.474,0,.08,.048,.827,iron)
  }else if(kind==='crane'){
    const orange=0xd4932e
    box(A,0,-2,0,5.6,4,6.37,iron,5)
    truss(0,1.94,0,13,2.52,orange)
    box(A,0,14.87,0,9.38,1.38,7.8,orange,5)
    tube(A,0,16.14,0,1.12,3.44,3.44,iron)
    box(A,0,17.1,0,24,1.78,4.01,orange,5)
    for(const a of signs){
      span(A,-2,17,a*1.68,1,h,a*1.13,.23,orange)
      span(A,4,17,a*1.68,1,h,a*1.13,.23,orange)
      span(A,1,h,a*1.13,-24,h+2,a*1.04,.067,iron)
      span(A,1,h,a*1.13,9,18,a*1.47,.075,iron)
      for(let k=0;k<6;k++){
        const x=-8-3*k,y=17+k*1.54
        for(const q of [0,2.21])span(A,x,y+q,a*1.28,x-3,y+q+1.54,a*1.28,.138,orange)
        span(A,x,y+(k%2?2.21:0),a*1.28,x-3,y+1.54+(k%2?0:2.21),a*1.28,.097,orange)
        box(B,x-3,y+1.54,0,.254,.208,2.62,orange)
      }
      box(B,-25,8,a*.91,.078,18,.078,iron)
      pane(-4,19,a*2.07,0,a,3.84,2.2)
    }
    box(A,-4,18,0,4.29,3.81,4.08,orange)
    box(A,-25,7.8,0,2.56,.738,3.06,orange)
    box(A,9,18,0,5.97,3.16,4.85,0x5b584c,0)
  }else if(kind==='runway'){
    // Decals lie above the terrain mask; only threshold bars and digits
    // have geometry. A marker's post is shorter than the step height.
    const mark=(x,z,w,d,c=white)=>A.quad(pt(x-w/2,.047,z+d/2),pt(x+w/2,.047,z+d/2),pt(x+w/2,.047,z-d/2),pt(x-w/2,.047,z-d/2),[0,1,0],c,2)
    for(const s of signs){
      mark(0,s*15.86,448,.38)
      mark(207*s,0,.69,31)
      for(let j=0;j<12;j++)mark(s*192,(j-5.5)*2.36,22,1.48)
      for(const q of signs)mark(127*s,q*8,21,2.7)
      for(let j=-10;j<=10;j++)box(B,j*22,0,s*17.94,.23,.179,.32,j%2?white:gold)
      for(const a of [-1,1]){
        const x=s*166,z=s*a*3.57
        for(const i of signs)mark(x+i*5,z,1,4.47)
        mark(x,z+1.74,9,1)
        mark(x+(a<0?0:2.38)*s,z-1.74,a<0?9:5,1)
        if(a>0)mark(x,z,1,4.47)
      }
    }
    for(let i=-9;i<=9;i++)mark(i*16,0,8,.57)
  }else if(kind==='atc'){
    box(A,0,-1,0,6.78,h-6,6.78,0xa4a196,12)
    box(A,0,h-7.27,0,11.8,1.04,11.8,iron)
    box(A,0,h-6.24,0,9.83,5.7,9.83,0x757970,2)
    box(A,0,h-.57,0,10.77,.56,10.77,iron)
    for(const s of signs){
      for(let i=-2;i<=2;i++){
        pane(i*1.935,h-4.6,s*4.93,0,s,1.92,3.5)
        pane(s*4.93,h-4.6,i*1.935,s,0,1.92,3.5)
      }
      for(let j=0;j<6;j++)box(B,(j-2.5)*1.62,h-6.2,s*4.96,1.62,1,.11,j%2?white:rust)
      box(A,2.86*s,h,1,.21,5,.21,white)
    }
    tube(B,0,h,0,1.05,.38,.38,iron)
    box(A,0,h+1,0,5.64,1.03,.47,green,5)
  }else if(kind==='station'||kind==='carriage'){
    if(kind==='station'){
      for(const q of signs)box(A,q*1.1,.044,0,.191,.11,125,iron)
      for(let j=0;j<109;j++)box(B,0,.011,j*1.14-61,3.42,.1,.231,0x62442a,3)
    }else{
      const c=[0x904f39,0x456258,0x6d7271,0x3c5465][s.stripe]
      box(A,0,.53,0,w-.12,.63,d,iron)
      box(A,0,1.14,0,w,2.92,d-.1,c,5)
      for(const q of signs){
        box(B,q*1.62,1.45,0,.12,2.3,3.56,iron)
        box(B,q*1.69,1.49,0,.13,2.22,3.42,c,5)
        box(B,q*1.62,1.17,0,.086,.21,d-.21,white)
        for(let i=0;i<4;i++)box(C,q*1.5,.36,(i-1.5)*3.92,.26,.77,1.22,iron)
      }
    }
  }else if(kind==='bridge'){
    for(const q of signs){
      box(A,q*5.39,-.17,0,.44,1.24,93,0x86816e)
      box(A,q*5.42,9.65,0,.49,.68,91,green)
      box(A,q*5.42,1,0,.52,.31,91,green)
      for(let j=0;j<10;j++){
        const z=-45+j*10
        box(A,q*5.42,1,z,.54,9,.51,green)
        box(B,q*5.42,.41,z,.57,.37,.62,gold)
        if(j===9)continue
        span(A,q*5.42,j%2?1:10,z,q*5.42,j%2?10:1,z+10,.19,green)
        span(B,q*5.42,10,z,-q*5.42,10,z+10,.115,green)
      }
      box(A,q*4.5,-.16,0,1.32,.234,92,0x928d7e)
    }
    for(let i=0;i<10;i++)box(A,0,9.65,-45+i*10,11,.42,.45,green)
    for(const s of signs)for(const z of [-34,0,34])tube(A,5.26*s,-7,z,7.14,1.46,1.39,0x929085,14)
  }else if(kind==='beacon'){
    for(let i=0;i<6;i++){
      const r=3.56-i*.24
      tube(A,0,-.24+i*(h-4)/6,0,(h-4)/6+.02,r,r-.24,i%2?rust:white,2,18)
    }
    tube(A,0,h-4.33,0,.475,3.46,3.46,iron)
    tube(A,0,h-3.87,0,2.7,1.87,1.87,0xffde92,7)
    for(let j=0;j<8;j++)box(B,sin(j*PI*.25)*1.83,h-3.87,cos(j*PI*.25)*1.83,.13,2.7,.13,iron)
    tube(A,0,h-1.2,0,1.33,2.24,.17,0x7a3932,4)
  }else if(kind==='clock'||kind==='belfry'){
    const red=kind==='clock',c=red?0xa9745c:0xdad0b7
    box(A,0,-.6,0,w,h-6,d,c,red?1:2)
    for(const q of signs)for(const z of signs)box(B,q*w*.471,0,z*d*.471,.41,h-6,.42,white,14)
    for(const u of [1,h-7.6,h-11.87])box(A,0,u,0,w+.64,.331,d+.64,white,14)
    for(const s of signs){
      pane(0,h-10.8,s*(d*.5+.05),0,s,2.41,2.4)
      pane(s*(w*.5+.05),h-10.8,0,s,0,2.41,2.4)
      for(let i=0;i<3;i++){
        pane(0,2+i*3.3,s*(d*.5+.08),0,s,1,2)
        pane(s*(w*.5+.08),2+i*3.3,0,s,0,1,2)
      }
      if(red){
        const z=s*(d*.5+.23)
        box(B,0,h-5.86,z-.16*s,3.14,3.14,.162,white)
        box(B,-.7,h-4.42,z,1.31,.183,.155,iron)
        box(B,0,h-4.4,z,.16,1.32,.152,iron)
      }
    }
    box(A,0,h-6.42,0,w+.8,.52,d+.8,green)
    if(red)box(A,0,h-6,0,w,3.6,d,0xb1a996,0)
    tube(A,0,h-(red?2.55:6),0,red?2.7:6,4.15,.16,green,5,8)
    if(!red){
      box(A,0,h-.41,0,.184,2.68,.19,gold)
      box(A,0,h+1.34,0,1.74,.179,.184,gold)
    }
  }else if(kind==='column'){
    tube(A,0,-.47,0,h+.49,w*.52,w*.413,0xc0b6a1,15)
    for(let j=0;j<3;j++)box(B,0,j===2?h-.55:j*.41,0,2.5-.19*j,.42,2.5-.19*j,0x8e8471,2)
  }else if(kind==='ruin'){
    box(A,0,-.82,0,w,h+.72,d,0xa59684,15)
    for(let i=-2;i<=2;i++)box(B,i*w*.193,h-.22,0,w*.194,.24+.41*sin(i*21+X)**2,d*1.04,0xb6ac95,15)
    for(const q of signs)box(A,q*w*.437,-.76,0,.81,h+.69,d*1.36,0x887e6d,15)
  }else if(kind==='tent'){
    box(A,0,-.38,0,w,2.45,d,0x737455,4)
    for(const s of signs){
      const a=pt(s*w*.5,2,s*d*.5),b=pt(s*w*.5,2,-s*d*.5),c=pt(0,3.19,-s*d*.5),e=pt(0,3.19,s*d*.5)
      A.quad(a,b,c,e,[s*.32,.947,0],0x686b4d,4)
      A.quad(pt(-s*w*.5,2,s*d*.5),a,e,e,[0,0,s],0x56553b,4)
      box(B,0,0,s*d*.5,1.64,2.14,.11,0x444936,4)
    }
  }else if(kind==='hay'){
    for(let i=0;i<3;i++)box(A,0,.934*i,0,w,1,d,i%2?0xdca561:0xecbb6c,11)
    for(const q of signs)box(B,q*w*.24,.06,0,.13,2.91,d+.05,0x847953,4)
  }else if(kind==='stall'){
    const c=[0xb44228,0x317472,0xb48f39][s.stripe]
    box(A,0,-.25,0,w,1.22,d,0x76563d,11)
    box(A,0,.92,0,w+.23,.14,d+.16,0xb19065,3)
    for(const q of signs)for(const z of signs)box(B,q*w*.49,0,z*d*.46,.1,2.75,.1,iron)
    for(let j=-5;j<=5;j++){
      const tone=j%2?c:white
      box(B,j*.56,2.67,0,.56,.155,d+.84,tone,4)
      for(const q of signs)box(B,j*.56,2.39,q*(.37+d*.5),.56,.31,.125,tone,4)
    }
    for(let i=0;i<3;i++)box(C,1.55*(i-1),1.02,0,1.36,.42,1.09,0x986e47,3)
  }
}

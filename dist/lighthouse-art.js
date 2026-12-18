import {Layer} from './bastion-view.js'
import {bespoke} from './bastion-art.js'
import {fixtureModel} from './bastion-detail.js'
import {tower,drum} from './lighthouse-coast.js'
import {marinePrints} from './lighthouse-prints.js'
const {cos,sin,PI}=Math,TAU=PI*2,sides=[-1,1]
const navy=0x20343e,steel=0x768388,white=0xe3dece,gold=0xf5ab33,red=0xb43e21,black=0x161b1f,
      teal=0x2d6872,wood=0xb98049,amber=0xffc777,cyan=0xa9edff,grey=0x525d61
const warm=[1.29,.727,.331],cool=[.585,.956,1.29]
const decks=[teal,0x96462d,0x2c485b],names=['#185264','#923d25','#243e56']

// Every piece of trim is attached to a solid surface. The shared panel
// batch owns *all* geometry inside destructible apertures.
function bay(t,glow,x,y,z,nx,nz){
  const at=(u,v,d)=>[x+u*nz+d*nx,y+v,z-u*nx+d*nz]
  const rect=layer=>(u,v,f,w,h,d,c,k=3)=>layer.box(...at(u,v,f),nx?d:w,h,nx?w:d,c,k)
  const pole=(a,b,r,c,n=7)=>t.pole(at(...a),at(...b),r,c,3,n)
  return {at,B:rect(t),G:rect(glow),pole}
}

function hardware(a,b){
  const {t,lit,rand,labels,signs,lights}=a
  const {x,z,w,d,low:y,h,kind}=b,H=h-y,mid=(h+y)/2
  if(kind==='floor')return t.box(x,mid,z,w,H,d,white,2)
  if(kind==='step'){
    t.box(x,mid,z,w,H,d,0x617072,6)
    for(const side of sides)t.box(x,h+.002,z+side*.146,w,.01,.042,gold,3)
    return
  }
  if(kind==='wall'||kind==='pillar')return t.box(x,mid,z,w,H,d,white,1)
  if(kind==='beacon')return tower(t,lit,labels,b)
  if(kind==='panel')return
  if(['bed','sofa','table'].includes(kind))return bespoke(t,lit,b,rand,labels)
  if(kind==='kitchen')return fixtureModel(t,lit,b,labels)
  const lng=d>w,W=Math.max(w,d),D=Math.min(w,d)
  const nx=lng?(-Math.sign(x)||1):0,nz=lng?0:(-Math.sign(z)||1)
  const {at,B,G,pole}=bay(t,lit,x,y,z,nx,nz)
  const serial=Math.round(Math.abs(x*142+z*79+h*114))%89+10
  const tag=(s,u,v,f,size,bg='#153846',fg='#ffffdf')=>labels.label(s,...at(u,v,f),nx,nz,size,bg,fg)
  if(kind==='aerial'){
    B(0,.477,0,W,.954,D,steel)
    const p=(j,i)=>{
      const r=.463-.029*i
      return [cos(j*TAU/3)*r,.921+i*.526,sin(j*TAU/3)*r]
    }
    for(let i=0;i<11;i++)for(let j=0;j<3;j++){
      const colour=i%4<2?red:white
      pole(p(j,i),p(j,i+1),.051,colour)
      pole(p(j,i),p(j+1,i+1),.028,colour,5)
      pole(p(j,i),p(j+1,i),.033,colour,5)
      if(i===4||i===8)B(...p(j,i),.154,1.083,.172,white)
    }
    pole([0,6.661,0],[0,H,0],.052,steel)
    G(0,H,0,.131,.173,.136,0xff4821)
  }else if(kind==='hvac'){
    B(0,H/2,0,W-.043,H-.059,D-.053,steel)
    for(const q of sides){
      B(0,H/2+q*(H/2-.063),0,W,.128,D,navy)
      B(0,H*.501,q*(D/2-.014),W*.903,H*.693,.057,black)
      for(let j=0;j<12;j++)B(0,H*(.193+.055*j),q*(D/2+.033),W*.879,.026,.097,grey)
      for(let i=-1;i<=1;i++)B(i*W*.353,H/2,q*(D/2+.065),.079,H-.098,.068,navy)
      const u=q*W*.233,f=.362*D
      drum(t,...at(u,H-.016,0),f,.061,steel,3)
      drum(t,...at(u,H+.038,0),f*.937,.011,black,3)
      drum(t,...at(u,H+.046,0),f*.234,.056,grey,3)
      for(let i=0;i<12;i++){
        const a=i*TAU/12
        pole([u,H+.079,0],[u+f*cos(a),H+.079,f*sin(a)],.016,steel,5)
      }
    }
    tag('ВЕНТИЛЯЦИЯ   /   '+serial,.193*W,H*.556,D/2+.104,.824,'#c7bf99','#1e282d')
  }else if(kind==='pier'){
    // Rolled I-sections. All support shoes remain inside the collider.
    B(0,H/2,0,W*.151,H,D,grey)
    for(const s of sides){
      B(0,H/2,s*(D/2-.021),W,H,.046,teal)
      B(0,.29,s*(D/2-.009),W,.541,.049,gold)
      for(let j=0;j<2;j++)B(0,.181+j*.232,s*D*.5,W,.102,.049,navy)
      for(const v of [.55,3.8])B(0,v,0,W+.045,.051,D+.072,steel)
    }
  }else if(kind==='awning'){
    B(0,H/2,0,W,H,D,grey,6)
    for(const s of sides){
      B(0,.069,s*(D/2-.021),W+.15,.384,.102,teal)
      B(0,.18,s*D/2,W+.14,.053,.092,gold)
      B(s*W/2,.016,0,.115,.318,D+.061,teal)
      B(0,-.074,s*(D/2-.361),W-.393,.151,.22,navy)
      for(let i=0;i<13;i++){
        const u=(i-6)*.937
        pole([u-.452,-.744,s*(D/2-.366)],[u+.456,-.13,s*(D/2-.366)],.043,steel)
        if(i%3===0)B(u,-.447,s*(D/2-.366),.063,.672,.077,grey)
      }
      B(0,-.762,s*(D/2-.366),W-.55,.09,.11,navy)
      B(0,-.618,s*(D/2-.388),4.371,.568,.072,navy)
      const title=lng?'С   /   СТАПЕЛЬ':z>0?'А   /   ПРИЧАЛ':'В   /   ВОЛНОЛОМ'
      labels.label(title,...at(0,-.612,s*(D/2-.439)),nx*-s,nz*-s,2.184,'#18394c')
      for(let i=-1;i<=1;i++){
        const u=i*4.039
        B(u,-.12,s*1.383,1.899,.23,.293,black)
        G(u,-.25,s*1.383,1.759,.075,.186,amber)
        lights.push([...at(u,-.486,s*1.383),4.019,5.107,warm])
      }
    }
    for(let i=-4;i<=4;i++)B(i*1.453,-.092,0,.081,.167,D-.081,navy)
  }else if(kind==='rail'||kind==='balustrade'){
    const wide=kind==='rail'
    B(0,.098,0,W,.19,D,grey)
    for(const v of [.37,.66,H-.035])B(0,v,0,W,.058,.061,v>.78?gold:steel)
    const n=Math.ceil(W/1.82)
    for(let i=0;i<=n;i++){
      const u=(i/n-.5)*(W-.089)
      B(u,H/2,0,.076,H,.082,navy)
      B(u,H-.135,0,.083,.086,.093,white)
      if(!wide||i%8!==5)continue
      // Painted cork rescue ring with four reflective bands.
      const pt=i=>[u+.369*cos(i*TAU/20),.737+.369*sin(i*TAU/20),.171]
      for(let j=0;j<20;j++)pole(pt(j),pt(j+1),.093,j%5===1?white:red,6)
    }
  }else if(kind==='container'){
    const colour=[0x8c3625,0x15516a,0x9b582d,0x346460,0x2e4e6b][serial%5]
    B(0,H/2,0,W-.043,H-.046,D-.102,colour,6)
    for(const s of sides){
      const f=s*D/2
      for(const q of sides){
        B(0,H/2+q*(H/2-.078),f,W,.156,.121,colour)
        B(q*(W/2-.064),H/2,f,.128,H,.119,navy)
        B(s*(W/2-.027),H/2,q*(D/4),.072,H-.237,D*.469,colour)
        for(const v of [.212,.73,1.907,2.38])B(s*(W/2+.065),v,q*.922,.097,.097,.207,steel)
        for(const u of [.231,.883]){
          B(s*(W/2+.062),H/2,q*u,.053,H-.126,.06,steel)
          B(s*(W/2+.101),1.308,q*u,.051,.098,.187,grey)
        }
        B(q*(W/2-.106),H-.11,f+s*.056,.164,.151,.09,gold)
      }
      for(let i=0;i<17;i++)B((i-8)*.327,H*.5,f,.177,H-.297,.034,colour)
      const u=s*W*.27
      if(serial%3!==1){
        const shipping=['ЛОЦМАН','НОРД','ПОЛЮС','АРКТИКА','ОКЕАН']
        labels.label(shipping[serial%5]+'   '+serial,...at(u,1.616,f+s*.025),s*nx,s*nz,
          serial%2?1.67:1.393,serial%2?'#75603a':'#183745','#f2e7ca')
      }else signs.put(10,...at(u,1.24,f+s*.021),s*nx,s*nz,.578,.578)
      labels.label('МСК  '+(47100+serial),...at(-u,2.065,f+s*.025),s*nx,s*nz,1.018)
      for(let i=0;i<4;i++)B(-u-.309+i*.182,.341,f+s*.016,.102,.049,.022,i%2?white:gold)
    }
  }else if(kind==='barrier'){
    B(0,H*.5,0,W,H,D,0xadb2ae,8)
    B(0,.156,0,W,.292,D+.057,steel,8)
    for(const s of sides){
      B(0,H-.259,s*D*.5,W,.33,.023,navy)
      for(let i=-W*.5+.193;i<W*.5-.031;i+=.491)
        B(i,H-.26,s*(D*.5+.017),.257,.31,.025,gold)
    }
  }else if(kind==='tank'){
    // Pressure jackets, bolted support bed, two relief lines and a hand wheel.
    const r=D*.465,paint=serial%2?teal:0x899799
    t.box(x,y+.126,z,w,.251,d,navy,3)
    drum(t,x,y+.237,z,r,H-.519,paint,3,r,24)
    drum(t,x,h-.282,z,r,.255,steel,3,r*.742,24)
    for(const v of [.333,H*.37,H*.701,H-.319])
      drum(t,x,y+v,z,r+.023,.075,grey,3,r+.023,24)
    for(const s of sides){
      B(s*D*.45,H/2,s*D*.45,.09,H,.091,navy)
      B(0,H-.06,s*D*.45,D-.069,.096,.092,grey)
      B(s*D*.45,H-.06,0,.091,.096,D-.069,grey)
      const R=s*r*.676,U=s*r*.327
      pole([R,.105,r*.728],[R,H-.069,r*.728],.057,s===1?red:gold)
      pole([R,H-.067,r*.728],[U,H-.067,0],.062,steel)
      for(const v of [.38,.5,1.99])pole([R,v,r*.728],[R,v+.053,r*.728],.093,grey)
    }
    const pt=i=>[.164*cos(i*TAU/12),1.129+.164*sin(i*TAU/12),r+.064]
    for(let i=0;i<12;i++){
      pole(pt(i),pt(i+1),.023,red,5)
      if(i%4===0)pole([0,1.129,r+.061],pt(i),.019,red,5)
    }
    B(0,1.129,r,.067,.067,.167,black)
    B(0,1.773,r-.014,.666,.366,.114,navy)
    G(.218,1.683,r+.047,.058,.052,.022,0x59efcb)
    tag('РМ  '+serial,0,1.817,r+.049,.556,'#dcc681','#24251d')
    // Sight glass on the service side. Seal, studs and level gauge fit
    // inside the same clearance as the support frame.
    const port=(i,rad,f)=>[rad*cos(i*TAU/24),H*.53+rad*sin(i*TAU/24),-r-f]
    pole([0,H*.53,-r+.11],[0,H*.53,-r-.022],.371,navy,24)
    pole([0,H*.53,-r-.022],[0,H*.53,-r-.034],.29,0x0b3847,24)
    for(let i=0;i<24;i++){
      pole(port(i,.318,.04),port(i+1,.318,.04),.035,steel,6)
      if(i%2===0)pole(port(i,.318,.052),port(i,.318,.083),.026,gold,6)
      if(i>2&&i<10)pole(port(i,.245,.039),port(i+1,.245,.039),.012,0x94cbca,5)
    }
    for(const s of sides){
      const u=s*.573,f=-Math.sqrt(r*r-u*u)
      pole([u,.41,f-.049],[u,H-.31,f-.049],.049,s<0?gold:teal)
      for(const v of [.43,H*.48,H-.43])pole([u,v,f-.049],[u,v+.061,f-.049],.074,steel)
    }
    B(0,.82,-r+.023,.635,.239,.088,navy)
    labels.label('ГИДРО  /  '+serial,...at(0,.82,-r-.027),-nx,-nz,.597,'#214658','#ffdb95')
    for(let j=0;j<7;j++)G(.19-.063*j,.755,-r-.026,.043,.018,.008,j<5?cyan:amber)
    drum(t,x,y+H-.535,z,r+.016,.092,gold,6,r+.016,24)
  }else if(kind==='desk'){
    const finish=y>1?wood:steel
    B(0,H*.49,0,W-.049,H-.078,D-.08,navy)
    B(0,H-.046,0,W,.094,D,finish,y>1?4:3)
    for(const s of sides){
      B(s*(W/2-.061),H*.46,0,.091,H*.927,D,grey)
      for(let j=0;j<3;j++){
        B(s*W*.31,(j+.62)*H*.284,D/2,W*.31,H*.249,.022,finish,y>1?4:3)
        B(s*W*.31,(j+.72)*H*.284,D/2+.038,W*.091,.033,.052,navy)
      }
    }
    // A low instrument console keeps the sightline over the desktop clear.
    B(-.19,H+.074,-.1,.932,.156,.401,black)
    for(let i=0;i<14;i++){
      const u=i*.061-.587
      B(u,H+.159,-.13,.043,.039,.127,i%4?grey:red)
      G(u,H+.152,.048,.019,.016,.025,i%3?cyan:amber)
    }
    for(let i=0;i<5;i++){
      const u=W*.275+rand()*.133
      t.box(...at(u,H+.008+.004*i,(rand()-.5)*.24),.303,.003,.242,i===3?0xb7d2cb:white,0,rand()*.73)
    }
    B(-.109,H+.018,D*.298,.573,.036,.179,black)
    for(let j=0;j<4;j++)B(-.118,H+.046,D*.298+(j-1.5)*.037,.526,.023,.027,steel)
  }else if(kind==='cabinet'||kind==='server'){
    const equipment=kind==='server',count=Math.max(2,Math.round(W/(equipment?.77:.57))),span=W/count
    B(0,H/2,0,W,H,D-.068,navy)
    for(let i=0;i<count;i++){
      const u=-W/2+span*(i+.5)
      B(u,H/2,0,span-.021,H-.064,D,equipment?black:(i%4?0x68837f:teal))
      if(equipment){
        for(let j=0;j<11;j++){
          const v=.211+j*(H-.372)/11
          B(u,v,D/2+.02,span-.061,.117,.037,j%3?grey:navy)
          B(u,v,D/2+.043,span*.772,.069,.023,black)
          G(u+span*.269,v,D/2+.06,.036,.018,.012,j%3?0x46ffe0:amber)
          if(j%2)G(u+span*.179,v,D/2+.06,.034,.018,.012,0x53c6ff)
        }
        tag('МС 17   /   '+(serial+i),u,H-.123,D/2+.014,span*.721)
      }else{
        for(let j=0;j<5;j++)B(u,H-.18-j*.042,D/2+.011,span*.69,.019,.041,navy)
        B(u+span*.321,H*.45,D/2+.023,.054,.21,.057,black)
        tag('М  '+(serial+i),u,H-.537,D/2+.012,span*.496,'#cdcab0','#243338')
      }
    }
    if(equipment){
      for(const q of sides){
        B(q*(W/2-.138),H/2,-D/2-.03,.048,H-.143,.097,grey)
        B(q*(W/2-.138),H*.719,-D/2-.041,.049,.186,.101,gold)
      }
      for(let i=0;i<6;i++)B(0,H-.461+i*.059,-D/2-.033,W*.651,.033,.071,navy)
      labels.label('КОНТУР  '+serial,...at(0,H*.474,-D/2-.017),-nx,-nz,.692,'#b1aa94','#221f19')
    }
    if(equipment)lights.push([...at(0,1.43,D/2+.33),.65,2.1,[.19,.87,1.42]])
  }else if(kind==='rack'){
    B(0,H/2,0,W,H,D,navy)
    for(const side of sides){
      const n=Math.max(2,Math.floor(W/.489))
      for(let j=0;j<4;j++){
        const v=H*(j+.5)/4
        B(0,v-H/8,side*D/2,W,.048,.105,steel)
        for(let i=0;i<n;i++){
          const u=(i+.5)*W/n-W/2
          B(u,v,side*(D/2+.022),W/n-.025,H/4-.089,.09,[0x948263,0xd4c19c,0x827a69,0xb29571][(i+j)%4],0)
          B(u,v+.071,side*(D/2+.083),.146,.053,.026,black)
          B(u,v-.063,side*(D/2+.072),.196,.074,.013,white)
        }
      }
    }
  }else{
    const timber=kind==='crate'
    B(0,H/2,0,W,H,D,timber?0xc29d69:0x596a59,timber?5:3)
    for(const side of sides){
      B(0,H/2+side*(H/2-.094),0,W+.038,.116,D+.036,timber?wood:navy,timber?4:3)
      B(side*(W/2-.115),H/2,0,.106,H+.004,D+.078,timber?wood:navy,timber?4:3)
      B(side*W*.24,H/2,0,.049,H+.022,D+.087,grey)
      for(const q of sides)B(side*(W/2-.115),H*.713,q*(D/2+.042),.106,.108,.031,grey)
    }
    if(!timber){
      for(const q of sides){
        B(q*(W/2-.127),H/2,0,.122,H+.023,D+.057,steel)
        for(const s of sides)B(q*W*.33,H*.68,s*(D/2+.033),.179,.205,.083,black)
      }
      labels.label('МС    '+serial,...at(0,H*.46,-D/2-.012),-nx,-nz,.722)
    }
    tag(timber?'ПРОБЫ  '+serial:'СНАРЯЖЕНИЕ',0,H*.51,D/2+.011,Math.min(W*.414,.953),'#d0bf94','#342c1f')
  }
}

function frameOpenings(a,m){
  const {t,lit,lights,labels}=a
  for(const d of m.doors){
    const {x,z,y,axis}=d,nx=axis==='x'?1:0,nz=1-nx,W=nx?d.d:d.w,l=Math.round(y/3.6)
    const {B,G,at}=bay(t,lit,x,y,z,nx,nz)
    for(const s of sides){
      B(s*(W/2+.065),1.294,0,.151,2.597,.401,decks[l])
      B(s*(W/2+.071),.228,0,.167,.456,.415,navy)
      for(const h of [.579,.752,2.317])B(s*(W/2+.066),h,0,.157,.052,.418,gold)
      const room=m.rooms.find(r=>Math.abs(r.y-y)<.03&&Math.abs(r.x-x+nx*s*.796)<r.w/2&&Math.abs(r.z-z+nz*s*.796)<r.d/2)
      const name=room?.name||(d.exterior?'Выход':'Переход')
      labels.label('0'+(l+1)+'   /   '+name.toUpperCase(),...at(0,2.928,.175*s),nx*s,nz*s,1.799,names[l])
      B(0,2.928,.146*s,1.856,.489,.048,navy)
      B(0,3.257,.207*s,.959,.109,.213,grey)
      G(0,3.216,.268*s,.815,.073,.12,d.exterior?amber:cyan)
      lights.push([...at(0,2.923,.587*s),d.exterior?2.61:1.381,3.86,d.exterior?warm:cool])
    }
    B(0,2.613,0,W+.291,.096,.411,decks[l])
  }
  for(const p of m.panels){
    if(p.axis==='y'){
      for(const s of sides){
        t.box(p.x+s*(p.w/2+.039),p.h-.124,p.z,.074,.252,p.d,navy,3)
        t.box(p.x,p.h-.124,p.z+s*(p.d/2+.041),p.w+.151,.252,.073,navy,3)
      }
    }else if(p.kind!=='door'){
      const nx=p.axis==='x'?1:0,nz=1-nx,W=nx?p.d:p.w,H=p.h-p.low
      const {B,G,at}=bay(t,lit,p.x,p.low,p.z,nx,nz)
      for(const q of sides){
        B(q*(W/2+.044),H/2,0,.085,H,.331,grey)
        B(q*(W/2+.044),H/2,0,.029,H,.363,gold)
        B(0,H/2+q*(H/2-.021),0,W+.194,.047,.345,navy)
      }
      if(p.kind==='window'){
        const s=Math.sign(nx?p.x:p.z)
        B(0,H+.072,0,W+.524,.156,.654,navy)
        B(0,-.084,0,W+.423,.157,.58,steel)
        for(const q of sides)B(q*W*.434,H+.211,.157*s,.103,.341,.236,grey)
        G(0,H-.019,.29*s,W*.71,.043,.059,amber)
        lights.push([...at(0,H-.207,.43*s),1.944,3.712,warm])
      }
    }
  }
  for(const s of m.stairs){
    for(const q of sides){
      const p=v=>[s.x+q*(s.w/2-.053),s.y+v*3.6+1.018,s.z+s.dir*s.d*(v-.5)]
      t.pole(p(0),p(1),.048,gold,3,8)
      for(let j=0;j<=8;j++){
        const [x,y,z]=p(j/8)
        t.box(x,y-.496,z,.062,1.029,.064,navy,3)
        if(j%2===0)lit.box(x,y-.176,z,.066,.049,.067,amber)
      }
    }
  }
}

function furnishings(a,m){
  const {t,lit,signs,lights,rand,labels}=a
  const billboards=new Set()
  // Wall-backed art avoids floating pictures over a blasted partition.
  for(const b of m.blocks){
    if(b.kind!=='wall'||b.h-b.low<3.19||Math.max(b.w,b.d)<1.76)continue
    const lng=b.d>b.w,W=Math.max(b.w,b.d)
    for(const s of sides){
      const nx=lng?s:0,nz=lng?0:s
      const {B,G,at,pole}=bay(t,lit,b.x+nx*.124,b.low,b.z+nz*.124,nx,nz)
      const inside=m.inside(b.x+nx*.45,b.z+nz*.45)
      const room=m.rooms.find(r=>Math.abs(r.y-b.low)<.03&&Math.abs(r.x-b.x-nx*.49)<r.w/2&&Math.abs(r.z-b.z-nz*.49)<r.d/2)
      if(!inside){
        // External service catwalk supports, drip flashing and rainwater pipes.
        B(0,3.338,.093,W,.172,.34,steel)
        B(0,3.298,.251,W,.043,.039,navy)
        for(const q of sides){
          const u=q*(W*.5-.16)
          B(u,1.683,.061,.231,3.363,.143,grey)
          for(const y of [.191,2.915])B(u,y,.083,.281,.291,.153,navy)
          if(q===1&&W>3){
            pole([u-.237,-.019,.136],[u-.237,3.612,.136],.079,steel,10)
            for(const h of [.21,1.839,2.981])B(u-.237,h,.129,.232,.057,.214,navy)
          }
        }
        if(W>4.162){
          const face=nx>0?'E':nx<0?'W':nz>0?'S':'N'
          const central=face==='S'?b.x>-16&&b.x<0:face==='N'?b.x>-2&&b.x<12:true
          const bayId=Math.abs(Math.round(.27*b.x+.49*b.z))
          if(b.low>7&&central&&!billboards.has(face)){
            billboards.add(face)
            const w=Math.min(W-.963,6.313)
            B(0,1.52,.083,w+.094,w*.25+.093,.151,navy)
            labels.label('МАЯК   /   17',...at(0,1.52,.165),nx,nz,w,'#872f22','#e5e0c8')
          }else if(b.low>7){
            // Weatherproof deadlights with sun shades; they are fitted to
            // concrete spandrels, outside the playable window apertures.
            const n=Math.max(2,Math.floor(W/1.53))
            for(let i=0;i<n;i++){
              const u=(i-(n-1)*.5)*1.341
              B(u,1.539,.091,1.279,1.287,.261,navy)
              B(u,1.523,.232,1.166,1.158,.048,0x325564,11)
              for(let j=0;j<8;j++)B(u,1.022+.144*j,.271,1.167,.037,.039,0x668187)
              B(u,2.209,.181,1.335,.084,.411,steel)
            }
          }else if(b.low<1&&bayId%3!==0){
            B(0,1.664,.059,1.129,1.136,.122,navy)
            signs.put([5,1,9,10,3][bayId%5],...at(0,1.664,.125),nx,nz,1.06,1.06)
            B(0,2.901,.171,.931,.116,.348,navy)
            G(0,2.841,.241,.813,.073,.18,amber)
            lights.push([...at(0,2.617,.731),3.124,4.384,warm])
          }else if(bayId%2===0){
            for(const q of sides){
              B(q*.839,1.583,.263,1.576,1.379,.53,steel)
              B(q*.839,1.583,.536,1.476,1.268,.079,navy)
              for(let j=0;j<12;j++)B(q*.839,1.019+j*.102,.619,1.432,.031,.126,grey)
              for(const k of sides)B(q*.839+k*.664,.862,.287,.086,.102,.661,navy)
            }
            for(const q of sides)pole([q*.082,.717,.119],[q*.082,2.858,.119],.056,gold)
          }else{
            B(0,1.693,.068,1.891,1.381,.138,navy)
            for(let i=0;i<13;i++)B(0,1.08+i*.102,.148,1.813,.049,.121,steel)
          }
        }
        continue
      }
      const occupied=m.blocks.some(q=>!['wall','floor','panel'].includes(q.kind)&&
        q.low<b.low+2.344&&q.h>b.low+1.141&&Math.abs(q.x-b.x-nx*.323)<q.w*.5+(nx?.233:.67)&&
        Math.abs(q.z-b.z-nz*.323)<q.d*.5+(nz?.233:.67))
      if(occupied||rand()<.173)continue
      const type=room?.name==='Лазарет'?7:room?.name==='Радиорубка'?0:
        /Гидро|Метео|Помпов/.test(room?.name||'')?6:Math.floor(rand()*12)
      const size=Math.min(W-.423,.91+rand()*.571)
      if(W>3.417&&rand()<.372){
        // Insulated pipe runs and control boxes in the service rooms.
        const u=.33*W
        for(let i=0;i<3;i++){
          const x=u-i*.205
          pole([x,.061,.116],[x,3.284,.116],.074,[grey,red,gold][i])
          for(const v of [.394,1.123,2.818])pole([x,v,.116],[x,v+.068,.116],.091,steel)
        }
        B(-u,1.486,.07,.644,.793,.172,grey)
        B(-u,1.486,.166,.563,.731,.051,teal)
        for(let i=0;i<4;i++)G(-u-.161+i*.1,1.304,.206,.051,.056,.031,i===1?amber:cyan)
        labels.label('ЩР   /   12',...at(-u,1.596,.211),nx,nz,.431)
      }
      B(0,1.618,.029,size+.076,size+.081,.069,navy)
      signs.put(type,...at(0,1.618,.068),nx,nz,size,size)
      if(rand()<.43){
        B(0,2.638,.157,size*.706,.079,.32,steel)
        G(0,2.592,.264,size*.624,.031,.083,amber)
        lights.push([...at(0,2.477,.426),1.92,3.264,warm])
      }
    }
  }

  // Put fixtures only under permanent slabs. Position offsets avoid the
  // centreline of roof access hatches and keep their undersides free of prop lights.
  const ceiling=m.blocks.filter(b=>b.kind==='floor'&&b.h>0)
  for(const [i,r] of m.rooms.entries()){
    const n=Math.max(1,Math.round(r.w/5.18)),k=Math.max(1,Math.round(r.d/5.18))
    const colour=i%4===0||r.y===3.6?warm:cool
    for(let j=0;j<n;j++)for(let l=0;l<k;l++){
      let x=r.x+r.w*((j+.5)/n-.5),z=r.z+r.d*((l+.5)/k-.5)
      const y=r.y+3.36
      const fixed=(X,Z)=>ceiling.some(b=>Math.abs(b.low-y)<.031&&Math.abs(b.x-X)<b.w/2&&Math.abs(b.z-Z)<b.d/2)
      const u=[0,.741,-.741,1.57,-1.57,2.061,-2.061].find(o=>Math.abs(x+o-r.x)<r.w/2-.701&&
        [-.679,0,.679].every(f=>fixed(x+o+f,z))&&!m.blocks.some(b=>b.kind==='wall'&&b.h>y-.21&&b.low<y&&
          Math.abs(b.x-x-o)<b.w*.5+.8&&Math.abs(b.z-z)<b.d*.5+.271))
      if(u===undefined)continue
      x+=u
      t.box(x,y-.041,z,1.689,.096,.409,navy,3)
      for(const s of sides){
        lit.box(x,y-.098,z+s*.082,1.531,.067,.098,colour===warm?amber:cyan)
        t.box(x+s*.796,y-.109,z,.082,.104,.364,steel,3)
      }
      lights.push([x,y-.342,z,5.928,6.011,colour])
    }
  }
  // Sagging rubber power leads between the winch equipment and the
  // cable trays. Their clips follow the outside of the permanent lintels.
  for(const [x,z,nx,nz,W] of [[-9.78,16.142,0,1,11.02],[4.41,-16.143,0,-1,8.314],
      [23.143,.031,1,0,9.847],[13.967,11.142,0,1,13.71],[-23.146,5.7,-1,0,13.29]]){
    const {B,pole}=bay(t,lit,x,0,z,nx,nz)
    for(const h of [3.39,7.011]){
      for(let j=0;j<3;j++){
        const p=f=>[(f-.5)*W,h-.32*Math.sin(f*PI*2)**2-.039*j,.293+j*.054]
        for(let i=0;i<20;i++)pole(p(i/20),p((i+1)/20),.018,j===2?grey:black,4)
      }
      for(const q of [-1,0,1])B(q*W/2,h-.056,.156,.118,.181,.492,navy)
    }
  }
  // Shipboard cable trays above the dock, medical and communications galleries.
  for(const [x,z,len,Y] of [[-16.5,8,11,0],[-16.5,13.89,11,0],[-15,7.63,9.78,3.6],[8.839,-13.93,6.97,7.2],[1,14.22,4.17,0],[16,-3.3,4.68,0]]){
    const y=Y+3.032
    for(const f of [-.21,0,.21])t.pole([x-len/2,y,z+f],[x+len/2,y,z+f],.074,f<0?red:f?steel:gold,3,8)
    for(let u=-len/2+.38;u<len/2;u+=1.881){
      t.box(x+u,y-.091,z,.087,.067,.693,navy,3)
      for(const s of sides)t.box(x+u,y+.103,z+s*.306,.053,.423,.064,steel,3)
    }
  }
}

export function marineArt(m,rand,labels,lights){
  const a={t:new Layer(),lit:new Layer(),rand,labels,lights,signs:marinePrints(rand)}
  for(const b of m.blocks)hardware(a,b)
  frameOpenings(a,m)
  furnishings(a,m)
  return a
}

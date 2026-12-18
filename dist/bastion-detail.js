import {orrery} from './bastion-gallery.js'
import {wingEquipment} from './bastion-equipment.js'
// Local objects for Белый перевал. Furniture uses the same footprint,
// height and placement as the collision mesh supplied by the level.
const iron=0x40474a,black=0x191f21,red=0x87321c,copper=0xb36636,walnut=0x62351f,
      brass=0xcd9650,cedar=0x98572e,paper=0xe5d3b3,slate=0x384f51,
      olive=0x394e32,wine=0x562b29,steel=0x858680,silver=0xb9c1c5,porcelain=0xeae4cf
const TAU=Math.PI*2,sides=[-1,1]
const {sin,cos}=Math

export function fixtureModel(t,lit,b,labels){
  if(wingEquipment(t,b,labels))return true
  const {kind,x,z,low:y,w,d,h}=b,H=h-y
  if(!['balustrade','barrel','boiler','wineRack','bench','island','kitchen','hearth'].includes(kind)&&
      !(b.sector==='cellar'&&(kind==='rack'||kind==='pillar')))return false
  const along=w<d,W=Math.max(w,d),D=Math.min(w,d)
  // Device front faces the middle of the building.
  const nx=along?(-Math.sign(x)||1):0,nz=along?0:(-Math.sign(z)||1)
  const at=(u,v,f=0)=>[x+nz*u+nx*f,y+v,z-nx*u+nz*f]
  const B=(u,v,f,w,h,d,c,k=3)=>t.box(...at(u,v,f),along?d:w,h,along?w:d,c,k)
  const G=(u,v,f,w,h,d,c)=>lit.box(...at(u,v,f),along?d:w,h,along?w:d,c)
  const pole=(a,b,r,c,k=3,N=7,s=1)=>(kind==='wineRack'?t.near(x,y+1,z):t).pole(at(...a),at(...b),r,c,k,N,s)
  const top=(p,r,c,k=3,n=12)=>{
    const P=at(...p),point=i=>[P[0]+cos(i*TAU/n)*r,P[1],P[2]+sin(i*TAU/n)*r]
    for(let i=0;i<n;i++)t.quad(P,point(i+1),point(i),point(i),c,k)
  }
  const label=(s,v,f,w,bg='#49352a',fg='#efe4c9')=>labels.label(s,...at(0,v,f),nx,nz,w,bg,fg)
  if(kind==='balustrade'){
    B(0,.12,0,W,.24,D,walnut,4)
    B(0,H-.051,0,W+.022,.103,D+.018,cedar,4)
    B(0,H-.132,0,W,.026,D*.616,brass)
    const n=Math.ceil(W/.921)
    for(let i=0;i<=n;i++){
      const x=(i/n-.5)*(W-.101)
      B(x,H*.507,0,.083,H*.976,D*.64,iron)
      for(const h of [.261,H-.176])B(x,h,0,.1,.074,D*.739,brass)
      if(i<n){
        const seg=(W-.101)/n
        for(const q of sides)pole([x,.25,.017*q],[x+seg,H-.158,.017*q],.023,iron,3,4)
        pole([x,H-.158,.025],[x+seg,.25,.025],.025,iron,3,4)
      }
    }
  }else if(kind==='hearth'){
    B(0,H*.5,-D*.179,W,H,D*.641,0xc9beb1,10)
    for(const q of sides){
      B(q*W*.417,H*.5,D*.16,W*.165,H,D*.65,0xbfae97,10)
      for(let i=0;i<11;i++)B(q*W*.416,(i+.5)*H/11,D*.486,W*(i%2?.151:.162),H/11-.014,.066,0x998e83,10)
      B(q*W*.413,1.661,D*.529,.08,3.15,.134,walnut,4)
    }
    B(0,.135,0,W,.259,D,0x7c7368,10)
    B(0,1.653,D*.211,W,.19,D*.74,walnut,4)
    B(0,1.593,D*.58,W,.046,.066,brass)
    B(0,.838,D*.172,W*.661,1.259,.11,black)
    B(0,.885,D*.255,W*.557,1.053,.066,black,13)
    B(0,1.442,D*.313,W*.638,.108,.174,iron)
    for(let i=-8;i<=8;i++){
      const u=i*W*.031
      pole([u,.459,D*.281],[u-.037,.382+.036*sin(i*.56),D*.469],.084,i%2?0x4f2816:0x2e1a0e,4)
      G(u,.417,D*.362,.103,.041,.116,0xf2530a)
      B(u,.477,D*.504,.026,.468,.028,black)
    }
    for(const h of [.32,.667])B(0,h,D*.504,W*.608,.042,.063,iron)
    B(0,2.391,D*.201,W*.613,1.201,.142,walnut,4)
  }else if(kind==='pillar'){
    B(0,H*.5,0,W,H,D,0xbba598,10)
    for(const q of sides){
      B(0,H*.5+q*(H*.5-.121),0,W+.041,.231,D+.042,iron)
      B(0,H*.5+q*(H*.5-.254),0,W+.031,.067,D+.032,brass)
    }
  }else if(kind==='barrel'){
    const r=D*.492
    pole([0,.026],[0,H*.452],r*.888,cedar,4,14,1.117)
    pole([0,H*.452],[0,H-.02],r*.992,cedar,4,14,.889)
    for(const a of [.06,.233,.487,.753,.937]){
      const R=r*(1.027-.225*Math.abs(a-.49))
      pole([0,H*a-.029],[0,H*a+.029],R,iron,3,14)
    }
    for(let i=0;i<14;i++){
      const u=i*TAU/14,pt=(v,s)=>[r*cos(u)*s,H*v,r*sin(u)*s]
      pole(pt(.051,.891),pt(.452,.997),.006,walnut)
      pole(pt(.452,.997),pt(.941,.897),.006,walnut)
    }
    top([0,H-.024,0],r*.895,0x936039,4,14)
    for(let i=-2;i<=2;i++)B(i*r*.271,H-.022,.012,.008,.003,r*Math.sqrt(.79-i*i*.073)*1.956,walnut,4)
    top([r*.41,H-.018,0],.046,walnut,4,7)
  }else if(kind==='boiler'){
    const R=D*.467
    pole([0,.164],[0,H*.893],R,slate,3,16)
    pole([0,H*.887],[0,H*.962],R,iron,3,16,.738)
    top([0,H*.961,0],R*.74,steel,3,16)
    for(const v of [.144,.303,H*.57,H*.861])pole([0,v-.039],[0,v+.039],R+.029,steel,3,16)
    for(const q of sides){
      B(q*R*.559,.113,0,.112,.222,D*.629,iron)
      pole([q*R*.327,H*.96],[q*R*.327,H+.046],.078,copper)
      pole([q*R*.327,H+.045],[q*R*.815,H+.045],.078,copper)
      pole([q*R*.812,H+.045],[q*R*.812,.518],.056,copper)
      pole([q*R*.639,.447,R*.794],[q*R*.639,H*.818,R*.794],.041,copper)
      B(q*R*.639,.931,R*.794,.113,.129,.141,red)
    }
    B(0,H*.631,R*.992,D*.581,.413,.152,iron)
    for(let j=-1;j<=1;j++)G(j*.098,H*.579,R+.085,.05,.034,.031,j?0xf3ae47:0x9cd471)
    label('К-14',H*.376,R+.023,D*.36,'#821e0b')
  }else if(kind==='wineRack'||kind==='rack'){
    const wineCase=kind==='wineRack',wood=wineCase?walnut:iron,k=wineCase?4:3
    const n=Math.min(6,Math.max(2,Math.round(H/(wineCase?.427:.512))))
    B(0,H/2,-D*.369,W,H,D*.263,wineCase?0x412318:iron,k)
    for(const q of sides)B(q*(W*.5-.041),H*.5,0,.082,H,D,wood,k)
    for(let j=0;j<=n;j++){
      const V=j*(H-.052)/n+.028
      B(0,V,0,W,.051,D,wood,k)
      if(j===n)break
      const m=Math.max(1,Math.floor((W-.168)/(wineCase?.182:.472)))
      for(let i=0;i<m;i++){
        const width=(W-.166)/m,u=(i+.5-m*.5)*width
        if((j*41+i*37)%73<7)continue
        if(wineCase){
          const c=[olive,wine,0x1b3023,0x372a26][(j+i)%4]
          pole([u,V+.129,-D*.154],[u,V+.129,D*.298],.077,c,3,7)
          pole([u,V+.129,D*.295],[u,V+.129,D*.359],.077,c,3,7,.49)
          pole([u,V+.129,D*.356],[u,V+.129,D*.458],.038,c,3,7)
          B(u,V+.129,D*.462,.067,.068,.042,i%3?red:brass)
          if(i%5===4)B(u+width*.5,V+(H-.052)/n*.5,0,.019,(H-.052)/n,D,cedar,4)
        }else{
          B(u,V+.17,D*.117,width*.943,.286,D*.618,i%3?0xb28452:olive,4)
          B(u+.03,V+.17,D*.431,width*.146,.287,.029,walnut,4)
          B(u-width*.199,V+.202,D*.434,width*.19,.068,.011,paper)
        }
      }
    }
  }else if(kind==='bench'){
    B(0,H-.056,0,W,.116,D,cedar,4)
    for(const q of sides)for(const s of sides)B((W*.5-.098)*q,H*.448,s*(D*.5-.093),.119,H*.88,.117,walnut,4)
    B(0,.137,0,W-.126,.061,D-.098,walnut,4)
    for(let i=-2;i<=2;i++)B(i*W*.178,.277,0,W*.147,.219,D*.732,i%2?olive:iron)
    B(W*.25,H+.105,0,.418,.187,D*.507,red)
    B(W*.25,H+.238,0,.265,.077,.039,black)
  }else if(kind==='island'){
    B(0,H*.43,0,W-.106,H*.851,D-.178,walnut,4)
    B(0,H-.072,0,W,.143,D,0xe9e2d7,8)
    for(const q of sides){
      B(0,H-.17,q*(D/2-.071),W-.13,.039,.072,brass)
      for(let j=-2;j<=2;j++){
        const u=j*(W-.182)/5
        B(u,H*.467,q*(D/2-.063),(W-.219)/5,H-.308,.062,0x995431,4)
        B(u,H*.464,q*(D/2-.031),(W-.618)/5,H-.442,.021,0x763d1e,4)
        B(u,H-.284,q*(D/2-.013),.22,.033,.059,brass)
      }
    }
    // Four cast iron burners, an enamel kettle and a walnut chopping board.
    B(-W*.222,H+.015,.053,W*.361,.035,D*.604,black)
    for(const q of sides)for(const s of sides){
      const u=-W*.222+q*.226,v=.053+s*.19
      top([u,H+.037,v],.171,iron,3,14)
      top([u,H+.041,v],.145,black,3,14)
      top([u,H+.045,v],.098,steel)
      top([u,H+.049,v],.083,black)
    }
    const u=-W*.222-.227
    pole([u,H+.057,.25],[u,H+.258,.25],.14,red,3,12)
    top([u,H+.259,.25],.141,black)
    B(u,H+.282,.247,.079,.059,.073,walnut,4)
    B(u+.213,H+.191,.248,.184,.043,.052,black)
    B(W*.172,H+.029,-.047,.712,.052,.526,cedar,4)
    B(W*.21,H+.071,-.059,.282,.017,.066,silver)
    B(W*.282,H+.075,-.053,.177,.03,.053,black)
    for(let j=0;j<3;j++){
      const a=W*.374-.109*j
      pole([a,H+.01,.47],[a,H+.236,.47],.046,j===2?olive:red)
      pole([a,H+.222,.47],[a,H+.317,.47],.022,black)
    }
  }else if(kind==='kitchen'){
    // Recessed tiled splashback, copper rails, double oven and brushed doors.
    const n=Math.max(3,Math.round(W/.71)),step=W/n
    B(0,H*.5,-D*.328,W,H,D*.331,0xc3ad94,8)
    B(0,.434,0,W,.865,D,walnut,4)
    B(0,.892,0,W,.084,D+.059,porcelain,8)
    B(0,H-.38,-D*.119,W,.76,D*.752,walnut,4)
    G(0,H-.773,D*.148,W-.093,.036,.078,0xffbf68)
    for(let j=0;j<n;j++){
      const u=(j+.5-n*.5)*step
      B(u,H-.38,D*.267,step-.023,.712,.057,0x8a4527,4)
      B(u,H-.38,D*.297,step-.117,.598,.011,0x673324,4)
      B(u-step*.364,H-.595,D*.318,.036,.154,.044,brass)
      if(j===1||j===2){
        B(u,.451,D*.487,step-.024,.759,.083,iron)
        B(u,.376,D*.547,step-.119,.459,.047,black)
        B(u,.623,D*.584,step-.132,.036,.067,silver)
        for(let i=-1;i<=1;i++)B(u+i*.182,.738,D*.58,.069,.07,.047,black)
        G(u,.175,D*.578,step-.228,.013,.027,0xee742b)
      }else{
        B(u,.475,D*.468,step-.036,.711,.098,0x995431,4)
        B(u,.473,D*.516,step-.118,.583,.023,walnut,4)
        B(u,.732,D*.535,.23,.034,.048,brass)
      }
      if(j===n-1)continue
      B(u+step*.5,1.263,-D*.159,.014,.673,.031,iron)
    }
    for(let j=0;j<3;j++)B(0,1.044+.214*j,-D*.152,W,.008,.026,steel)
    B(0,1.472,.063,W,.034,.033,brass)
    for(let i=0;i<6;i++){
      const u=(i-2.5)*.277
      B(u,1.312,.081,.031,.331,.029,black)
      pole([u,1.14,.068],[u,1.149,.138],.108,copper,3,12)
      B(u,1.14,.097,.162,.162,.041,iron)
    }
    for(let j=0;j<6;j++){
      const u=W*.343-j*.169
      B(u,1.084,.184,.125,.299,.16,j%3?olive:brass)
      B(u,1.242,.184,.139,.034,.161,walnut)
      B(u,1.063,.267,.103,.089,.014,paper)
    }
  }
  return true
}

// Decorative components share a culled interior tile with the props.
export function fitFixtures(map,bay,lights){
  for(const b of map.blocks){
    const {x,z,low:y,h,w,d}=b,H=h-y
    if(b.kind==='hearth'){
      const o=bay(x,y,z,0,-1)
      o.plate(10,0,2.416,d*.342,w*.515,1.037)
      for(const s of sides){
        o.B(w*.367*s,2.124,d*.617,.176,.641,.171,black)
        o.G(w*.367*s,2.128,d*.741,.109,.512,.063,0xffaf37)
        o.G(w*.367*s,2.343,d*.741,.146,.025,.119,0xffd484)
        lights.push([...o.at(w*.368*s,2.141,.792),.761,2.726,[1.271,.598,.217]])
        for(let j=0;j<3;j++){
          const u=(.213-.041*j)*w*s,L=.34-.074*j
          o.B(u,1.731+L*.5,.308,.081,L,.081,paper)
          o.G(u,1.77+L,.31,.04,.069,.04,0xffb948)
        }
      }
      lights.push([...o.at(0,.826,.971),5.07,5.53,[1.76,.46,.06]])
    }else if(b.kind==='island'){
      // Pulley lamps over the island are suspended only from solid decking.
      const f=bay(x,y,z)
      if(map.panels.some(p=>p.axis==='y'&&Math.abs(p.h-y-3.6)<.04&&Math.abs(p.x-x)<p.w/2+1.33&&Math.abs(p.z-z)<p.d/2+.351))continue
      f.B(0,3.271,0,2.39,.166,.24,walnut,4)
      for(let j=-1;j<=1;j++){
        const u=j*.889
        f.line([u,3.253,0],[u,2.665,0],.013,black)
        f.B(u,2.691,0,.136,.187,.136,brass)
        for(let i=0;i<4;i++)f.B(u,2.596-.043*i,0,.207+i*.043,.053,.207+i*.043,j?slate:red)
        f.G(u,2.427,0,.245,.031,.245,0xffdc9a)
        lights.push([x-u,y+2.332,z,.805,3.13,[1.236,.801,.41]])
      }
    }else if(b.kind==='kitchen'){
      lights.push([x,y+1.783,z-.761,1.243,3.351,[1.215,.713,.316]])
    }else if(b.kind==='boiler'){
      const nx=w<d?-Math.sign(x):0,nz=nx?0:-Math.sign(z)
      const o=bay(x,y,z,nx,nz),R=Math.min(w,d)*.467
      o.plate(12,0,H*.642,R+.096,.239)
      for(const s of sides){
        o.circle(s*R*.627,1.1,R*.853,.146,red,.099)
        o.line([s*R*.627-.139,1.1,R*.843],[s*R*.627+.139,1.1,R*.843],.017,red)
        o.line([s*R*.627,.964,R*.843],[s*R*.627,1.231,R*.843],.017,red)
      }
      lights.push([...o.at(0,H*.618,R+.374),.52,2.14,[1.48,.536,.103]])
    }
  }

  for(const a of map.openings||[]){
    if(Math.abs(a.y-7.2)>.01||a.w<4)continue
    const {x,z,w,d,y}=a
    const f=bay(x,y,z)
    // The heavy edge, iron fastenings and underside braces trace the exact
    // outline of the opening. No crossbeams span the shooting lane.
    for(const q of sides){
      f.B(q*(w/2+.049),-.177,0,.147,.347,d+.313,walnut,4)
      f.B(0,-.177,q*(d/2+.049),w+.41,.347,.146,walnut,4)
      f.B(q*w*.5,-.227,0,.081,.052,d+.127,brass)
      f.B(0,-.227,q*d*.5,w+.066,.052,.081,brass)
    }
    // Two-tier cast-brass chandelier over the common room. Chains meet
    // the roof directly over the central open space.
    if(map.variant===1){orrery(bay(x,y,z),lights);continue}
    const fixture=bay(x,y,z+.42)
    fixture.B(0,3.244,0,.361,.19,.361,walnut,4)
    fixture.line([0,3.251,0],[0,-.38,0],.022,black)
    for(const [radius,height,count] of [[1.124,.366,16],[.582,-.22,8]]){
      const ringPoint=(j,h)=>[cos(j*TAU/count)*radius,h,sin(j*TAU/count)*radius]
      for(let j=0;j<count;j++){
        const p=ringPoint(j,height),q=ringPoint(j+1,height)
        fixture.line(p,q,.058,walnut,4)
        fixture.line(ringPoint(j,height+.063),ringPoint(j+1,height+.063),.016,brass)
        if(j%(count/4)===0)fixture.line(p,[0,2.329,0],.014,iron)
        fixture.B(p[0],height+.113,p[2],.113,.11,.113,brass)
        fixture.G(p[0],height+.247,p[2],.094,.194,.094,0xffbe55)
        fixture.G(p[0],height+.381,p[2],.046,.067,.046,0xffecb7)
      }
    }
    fixture.G(0,-.379,0,.174,.186,.174,0xffd67e)
    for(const s of sides)lights.push([x,y+s*.241,z+.467,4.35,6.8,[1.607,.838,.321]])
  }
}

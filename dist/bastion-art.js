import {curated} from './bastion-gallery.js'
import {dressedWall,addRug,pendant,deskSet,baggageRacks,setTable} from './bastion-rooms.js'
import {fitFixtures} from './bastion-detail.js'
// Decorative fittings stay inside the footprint of the matching physical body.
// The larger, shared shapes cast shadows. Small room dressing is culled in tiles.
const brass=0xc89552,merlot=0x7c3031,teal=0x186076,ink=0x23303b,
      black=0x161c24,wood=0x783c23,ivory=0xf2dfbb,rust=0xb2361d,
      bronze=0x80412a,sky=0x3e89a1,ice=0x76ecfc,paper=0xecdbb8,
      mint=0x397069,red=0xd9412d,cream=0xe4d9b8,iron=0x55616a
const sides=[-1,1],TAU=Math.PI*2
const cloth=[0x914b38,0x647871,0x66425a,0x39636f,0xc28549]
const ball=[0xf5b719,0x195a93,0xb62f2a,0x684377,0x167b5f,0xd85815,0xf0d9a1,0x121315]
export function bespoke(t,lit,b,rand,labels){
  const {kind,x,z,low:y,w,d,h}=b,H=h-y
  if(roofFurniture(t,lit,b))return true
  if(!['piano','sofa','bed','table','pool','rack'].includes(kind))return false
  const lng=(d>w&&kind!=='bed')||(d<w&&kind==='bed'),W=lng?d:w,D=lng?w:d
  const s=lng?Math.sign(x):Math.sign(z)||1
  const B=(u,v,f,w,h,d,c,k=4)=>t.box(x+(lng?f*s:u),y+v,z+(lng?u:f*s),lng?d:w,h,lng?w:d,c,k)
  const paint=cloth[Math.floor(rand()*cloth.length)]
  if(kind==='piano'){
    B(0,H*.5,.143,W,H,D-.289,0x442721)
    B(0,H-.029,0,W,.058,D,0x402623)
    B(0,H-.105,-.089,W-.087,.025,.086,brass,3)
    B(0,.756,-.237,W,.092,.218,black)
    B(0,.105,.03,W-.06,.203,.362,wood)
    for(const u of sides){
      B(.471*u*W,.42,-.257,.081,.838,.122,black)
      B(.471*u*W,.797,-.229,.101,.13,.212,wood)
      B(.471*u*W,.082,-.268,.087,.127,.121,brass,3)
    }
    for(let j=-23;j<=23;j++){
      const m=W/54
      B(j*m,.812,-.25,m-.002,.029,.187,ivory,0)
      if(![2,6].includes((j+24)%7))B((j+.5)*m,.842,-.211,m*.612,.032,.106,black,0)
    }
    for(let j=-1;j<=1;j++)B(j*.071,.083,-.208,.04,.023,.156,brass,3)
    labels.label('СТЕЛЛА',x-(lng?s*.107:0),h-.209,z-(lng?0:s*.107),lng?-s:0,lng?0:-s,.321,'#392321','#eddc90')
    for(const q of sides){
      B(q*.091,.943,-.129,.169,.219,.012,ivory,0)
      for(let i=0;i<9;i++)B(q*.091,.872+i*.018,-.138,i%3?.134:.082,.003,.005,ink,0)
    }
    B(0,.843,-.158,.409,.017,.031,brass,3)
  }else if(kind==='sofa'){
    const seat=H*.529
    B(0,.096,0,W-.09,.17,D-.063,wood)
    B(0,.211,0,W,.194,D,paint,0)
    B(0,H*.579,D*.392,W,H*.825,D*.213,paint,0)
    B(0,.179,0,W+.008,.019,D+.008,brass,3)
    for(const u of sides){
      B(.5*u*(W-.164),.403*H,0,.164,.764*H,D,paint,0)
      B(.5*u*(W-.164),.778*H,-.066,.176,.05,D-.122,wood)
    }
    // Inset two fabric cushions close to the physical arm rests.
    for(const q of sides){
      const u=q*(W*.5-.387),v=seat+.182
      B(u,v,-.038,.387,.328,.177,q>0?ivory:mint,0)
      B(u,v,-.062,.327,.274,.166,q>0?cream:teal,0)
      B(u,v,-.151,.042,.04,.024,bronze,0)
      for(const r of sides)B(u+.141*r,v,-.149,.019,.252,.012,brass,0)
    }
    const n=W>2.1?3:2,l=(W-.336)/n
    for(let j=0;j<n;j++){
      const u=(j+.5-n*.5)*l
      B(u,seat-.104,-D*.108,l-.014,.191,D*.763,paint,0)
      B(u,seat-.091,-D*.491,l-.02,.013,.014,0xca9961,0)
      B(u,seat+(H-seat)*.458,D*.251,l-.016,H-seat,.161,paint,0)
      for(const q of sides)B(u+q*l*.239,seat+.25*H,D*.167,.031,.031,.019,brass,3)
    }
  }else if(kind==='bed'){
    B(0,.17,0,W,.309,D,wood)
    B(0,.33,0,W+.004,.019,D+.003,brass,3)
    B(0,H*.5,D*.476,W,H,D*.047,wood)
    B(0,H*.748,D*.449,W-.094,H*.41,.043,paint,0)
    B(0,H-.022,D*.471,W+.019,.043,.132,brass,3)
    B(0,.411,-.06,W-.036,.165,D-.132,ivory,0)
    B(0,.526,-D*.134,W+.02,.133,D*.732,paint,0)
    B(0,.586,D*.145,W+.036,.071,.232,ivory,0)
    const runner=W*.223
    B(runner,.603,-D*.228,.418,.027,D*.506,0x443833,0)
    B(runner,.446,-D*.479,.421,.336,.035,0x443833,0)
    for(let i=-4;i<=4;i++){
      B(runner+i*.041,.618,-D*.224,.014,.008,D*.498,0x90806a,0)
      B(runner+i*.041,.432,-D*.499,.014,.327,.012,0x90806a,0)
    }
    for(const u of sides){
      B(u*W*.244,.547,D*.337,W*.448,.124,.337,0xf6f1de,0)
      B(u*W*.244,.624,D*.337,W*.412,.046,.301,0xe4dcca,0)
      B(u*W*.496,.406,-D*.192,.038,.313,D*.601,paint,0)
      B(0,.598,-D*.333+.052*u,W+.021,.018,.029,cream,0)
    }
  }else if(kind==='table'||kind==='pool'){
    const p=kind==='pool'
    for(const u of sides)for(const v of sides){
      const x=u*(W*.5-.122),z=v*(D*.5-.122)
      B(x,H*.402,z,.141,.783*H,.141,wood)
      B(x,.067,z,.165,.119,.165,brass,3)
    }
    B(0,H-.171,0,W-.127,.231,D-.125,wood)
    B(0,H-.151,0,W-.116,.026,D-.113,brass,3)
    B(0,H-.043,0,W,.085,D,0x854528)
    if(p){
      B(0,H+.005,0,W-.173,.031,D-.166,0x136950,0)
      for(const u of sides){
        B(0,H+.032,u*(D/2-.052),W,.071,.119,wood)
        B(u*(W/2-.053),H+.032,0,.119,.071,D,wood)
        for(const x of [0,W/2-.079,-W/2+.079])B(x,H+.072,u*(D/2-.074),.117,.016,.122,black,0)
        for(let i=-4;i<=4;i++)B(.289*i,H+.069,u*(D/2-.045),.017,.01,.028,brass,3)
      }
      for(let i=0;i<10;i++){
        const u=(rand()-.5)*1.97,v=(rand()-.5)*.89
        B(u,H+.044,v,.052,.049,.049,ball[i%8],0)
        B(u,H+.076,v,.032,.018,.031,ball[i%8],0)
      }
      t.pole([x-W*.431,h+.101,z+D*.391],[x+.386,h+.093,z+D*.318],.021,brass,4,8,.496)
    }
  }else{
    B(0,H/2,0,W,H,D-.043,0x43271d)
    for(const r of sides)B(r*(W*.5-.04),H/2,0,.085,H,D+.04,wood)
    for(const r of sides)for(let i=0;i<=5;i++){
      B(0,H*(i/5),r*D*.472,W,.046,.108,wood)
      B(0,H*(i/5),r*D*.505,W,.017,.023,brass,3)
    }
  }
  return true
}

const snow=0xf2f7ff,cedar=0x66351d,walnut=0x49271a,stone=0xc4bfba
function roofFurniture(t,lit,b){
  const {kind,x,z,w,d,low:y,h}=b,H=h-y
  const B=(u,v,q,W,l,D,c,k=4)=>t.box(x+u,y+v,z+q,W,l,D,c,k)
  if(kind==='chimney'){
    B(0,H*.459,0,w,H*.918,d,stone,10)
    B(0,H*.78,0,w+.063,.114,d+.063,iron,3)
    B(0,H*.9,0,w+.154,.13,d+.154,walnut)
    B(0,H*.983,0,w+.149,.083,d+.149,ink,3)
    B(0,H,0,w+.184,.105,d+.184,snow,11)
    for(const q of sides)for(const n of sides)B((w/2-.095)*q,H*.946,(d/2-.095)*n,.086,.282,.086,iron,3)
    return true
  }
  return false
}

// A real beam is trimmed to the first relic opening at either end. Avoid
// blocking vertical fire when the floor above is breached.
function rafters(r,bay,map,id){
  const {x,y,z,w,d}=r
  const open=map.panels.filter(p=>p.axis==='y'&&Math.abs(p.h-y-3.6)<.02)
  for(const a of map.stairs)if(a.y===y)open.push(a)
  for(const a of map.openings||[])if(Math.abs(a.y-y-3.6)<.012)open.push(a)
  const along=d>w,span=(along?w:d)-.219,len=(along?d:w)-.289
  const count=Math.max(1,Math.floor(len/(id%3?2.443:1.822)))
  const o=bay(x,y,z,along?0:1,along?1:0)
  const height=id%5===0?.289:y>7?.214:.144
  for(let j=0;j<=count;j++){
    const depth=(j/count-.5)*len
    const axis=along?x:-z
    let segments=[[-span*.5,span*.5]]
    for(const p of open){
      const a=(along?p.x:-p.z)-axis,h=(along?p.w:p.d)*.5+.116
      if(Math.abs((along?p.z-z:p.x-x)-depth)>(along?p.d:p.w)/2+.112)continue
      segments=segments.flatMap(([lo,hi])=>[[lo,Math.min(hi,a-h)],[Math.max(lo,a+h),hi]].filter(([l,r])=>r-l>.17))
    }
    for(const [lo,hi] of segments){
      if(hi-lo<.17)continue
      const a=(lo+hi)*.5,b=hi-lo
      if(y<0){
        o.B(a,3.221,depth,b,.264,.236,iron)
        o.line([lo,3.047,depth-.026],[hi,3.047,depth-.026],.053,j%2?0xb36636:ink)
        if(j%2===1)o.line([lo,2.961,depth+.038],[hi,2.961,depth+.038],.033,0x8a3121)
      }else{
        o.B(a,3.36-height/2,depth,b,height,.18,j%2?walnut:cedar,4)
        if(y>7&&b>2.684&&(j===0||j===count)){
          for(const q of sides)o.line([a+q*(b*.5-.041),2.748,depth],[a+q*(b*.5-.879),3.244,depth],.061,cedar,4)
        }
      }
      if(id%3===0||j===0||j===count){
        for(const s of sides){
          const u=(lo+hi)*.5+s*((hi-lo)*.5-.18)
          if(hi-lo>.72)o.B(u,3.366-height/2,depth,.097,height+.013,.198,ink)
        }
      }
    }
  }
}

// A stone surround, cast-iron firebox and a timber mantel. Each flame is
// evaluated in the surface shader under the same exposure as the room.
function hearth(o,cap,lights){
  const w=Math.min(cap,3.004),{B,G,at,line}=o,W=Math.min(w*.84,1.868)
  B(0,1.58,.078,w,3.16,.168,stone,10)
  B(0,.877,.154,W,1.382,.099,walnut)
  B(0,.847,.202,W-.104,1.225,.042,ink,3)
  B(0,.851,.226,W-.183,.951,.022,black,13)
  for(let j=-4;j<=4;j++){
    const x=j*(W-.23)*.108
    B(x,.489+.023*Math.sin(j*3.62),.251,.129,.116,.06,0x422211,4)
    G(x,.56+.029*Math.sin(j*3.62),.283,.086,.023,.039,0xfc4a0a)
    B(x,.439,.314,.014,.331,.016,black,3)
  }
  B(0,.52,.299,W-.061,.031,.053,black,3)
  B(0,.159,.185,W+.123,.151,.317,ink,10)
  B(0,1.616,.167,w+.037,.135,.307,walnut)
  B(0,1.572,.301,w+.056,.065,.061,brass)
  B(0,2.399,.15,1.049,1.118,.127,cedar)
  o.framed(11,0,2.408,.225,.861,.879,brass)
  for(const s of sides){
    B(s*W*.361,1.801,.216,.093,.243,.087,ivory,0)
    G(s*W*.361,1.956,.216,.03,.08,.038,0xffb839)
  }
  lights.push([...at(0,.854,.617),4.03,4.43,[1.73,.557,.061]])
  lights.push([...at(0,1.706,.449),.914,2.153,[1.553,.703,.178]])
}
function antlers(o,w){
  const {B,line}=o
  B(0,1.736,.049,w,1.788,.125,0x4c3020,4)
  B(0,1.652,.119,.392,.692,.138,0x705238,4)
  for(const q of sides){
    B(.126*q,1.69,.191,.085,.07,.057,black)
    line([.12*q,1.844,.201],[.37*q,2.01,.243],.053,ivory)
    for(let i=0;i<4;i++){
      const u=q*w*(.118+.083*i),v=1.96+.136*i
      line([i?u-q*w*.083:.37*q,i?v-.136:2.01,.24],[u,v,.241],.035,ivory)
      line([u,v,.241],[u-.031*q,v+.12+.091*(i%2),.191],.02,ivory)
    }
  }
  B(0,1.376,.179,.191,.209,.167,bronze)
  B(0,1.341,.267,.148,.064,.041,black)
}
function skiStand(o,w){
  const {B,line}=o
  B(0,1.375,.08,w,2.518,.154,cedar,4)
  const n=Math.floor(w/.53)
  for(let i=0;i<n;i++){
    const col=[red,teal,brass,ivory][i%4]
    for(const s of sides){
      const u=(i+.5-n*.5)*w/n+s*.084
      B(u,1.33,.186,.128,2.083,.069,col)
      B(u,2.14,.221,.124,.11,.023,cream)
      B(u,1.967,.221,.124,.061,.023,black)
      B(u,1.304,.218,.062,.407,.064,black)
      line([u,2.329,.178],[u,2.472,.271],.069,col)
    }
  }
  for(const y of [.232,.891,1.693])B(0,y,.268,w,.099,.077,walnut)
}

// Discover the actual solid wall runs of each room. In particular, none of
// the ornaments here are attached to a panel that the player can cut out.
function wallRuns(r,blocks){
  const runs=[]
  for(const b of blocks){
    if(b.kind!=='wall'||Math.abs(b.low-r.y)>.02||b.h-b.low<3.184)continue
    const X=b.w<b.d
    if(Math.abs(Math.abs(X?b.x-r.x:b.z-r.z)-(X?r.w:r.d)*.5)>.141)continue
    const dim=X?'z':'x',len=X?'d':'w'
    const l=Math.max(b[dim]-b[len]*.5,r[dim]-r[len]*.5)+.164
    const h=Math.min(b[dim]+b[len]*.5,r[dim]+r[len]*.5)-.164
    if(h-l<.867)continue
    const nx=X?Math.sign(r.x-b.x):0,nz=X?0:Math.sign(r.z-b.z)
    runs.push({w:h-l,nx,nz,x:X?b.x+nx*(b.w/2+.009):(h+l)/2,z:X?(h+l)/2:b.z+nz*(b.d/2+.009)})
  }
  return runs.sort((a,b)=>b.w-a.w)
}

function lightRoom(r,bay,map,lights){
  const {x,y,z,w,d,name}=r
  const cold=/Лазарет|Гараж|Метеопост|Лаборатория|Прачечная|Досмотр|Портовый|Медпункт|Цех|Эллинг|Зимний|Кухня|Северная/.test(name)
  const warm=/Кинозал|Банкетный|Гостиная|Картинная|Музыкальная|Библиотека|Бильярдная|Зал приёмов|Курительная|Зал часов/.test(name)
  const hue=y===0&&!warm?[.763,.924,1.179]:cold?[.513,.87,1.29]:warm?[1.337,.69,.298]:[1.,.81,.593]
  const long=Math.max(w,d)>11,side=w>d
  const array=long?Math.ceil(Math.max(w,d)/5.82):Math.max(w,d)>6.41?2:1
  for(let i=0;i<array;i++){
    const step=(i-(array-1)*.5)*Math.max(w,d)/array
    let X=x+(side?step:0),Z=z+(side?0:step)
    const upper=map.panels.filter(b=>b.axis==='y'&&Math.abs(b.h-y-3.6)<.01)
    for(const a of map.openings||[])if(Math.abs(a.y-y-3.6)<.012)upper.push(a)
    function free(X,Z){
      return !upper.some(b=>Math.abs(b.x-X)<b.w*.5+.827&&Math.abs(b.z-Z)<b.d*.5+.429)
        &&!map.stairs.some(b=>b.y===y&&Math.abs(b.x-X)<b.w/2+.42&&Math.abs(b.z-Z)<b.d/2+.28)
    }
    if(!free(X,Z)){
      const valid=[[0,-.69],[0,.69],[-1.61,0],[1.61,0],[0,-1.17],[0,1.17]].find(([u,v])=>
        Math.abs(X+u-x)<w/2-1&&Math.abs(Z+v-z)<d/2-.46&&free(X+u,Z+v))
      if(!valid)continue
      X+=valid[0];Z+=valid[1]
    }
    const f=bay(X,y,Z)
    if(pendant(f,r,X,Z,i,lights))continue
    if(y<0){
      f.B(0,3.203,0,1.286,.148,.32,iron)
      f.G(0,3.109,0,1.186,.096,.201,0xffbe7b)
      for(let j=-4;j<=4;j++)f.B(j*.129,3.076,0,.014,.027,.251,black)
      lights.push([X,y+2.926,Z,3.421,5.81,/Холод|Ремзона|Западн|Резерв|Насос/.test(name)?[.491,1.099,1.41]:[1.31,.743,.361]])
    }else if(y>7&&i%2===0){
      f.B(0,3.285,0,1.563,.141,.841,walnut,4)
      f.G(0,3.169,0,1.469,.077,.783,0xc3e1ff)
      for(let j=-1;j<=1;j++)f.B(.369*j,3.127,0,.032,.047,.812,iron)
      f.B(0,3.117,0,1.437,.059,.039,iron)
      lights.push([X,y+2.94,Z,2.97,5.964,[.684,.921,1.247]])
    }else if((y>2||warm)&&!long){
      // A tiered opaline lantern with fluted metal cage.
      f.B(0,3.234,0,.078,.229,.078,brass)
      f.B(0,3.31,0,.314,.074,.314,wood)
      f.B(0,3.147,0,.568,.061,.568,brass)
      f.G(0,3.013,0,.53,.217,.53,cold?0xfffef0:0xffc969)
      f.B(0,2.917,0,.571,.051,.571,brass)
      f.G(0,2.862,0,.383,.088,.383,cream)
      for(const u of sides)for(const v of sides)f.B(.26*u,3.037,.26*v,.028,.229,.028,bronze)
      lights.push([X,y+2.69,Z,2.37,5.07,hue])
    }else{
      f.B(0,3.319,0,1.528,.111,.523,ink)
      for(const j of sides)f.G(0,3.236,.129*j,1.411,.063,.188,cold?0x9befff:0xffdbac)
      lights.push([X,y+3.003,Z,2.53,5.218,hue])
    }
  }
  if(y>=0&&long&&Math.abs(z)>10&&d<3.86){
    const f=bay(x,y,z)
    for(const s of sides){
      f.B(0,3.276,1.442*s,w-.23,.164,.189,y>7?wood:ink,3)
      f.G(0,3.207,1.446*s,w-.272,.031,.121,cold?0x96c5ff:0xffbd67)
      f.B(0,.009,1.279*s,w-.32,.014,.072,y?brass:rust)
    }
  }
}

function ornaments(f,r,w,id,index,lights){
  const n=r.name
  const warm=r.y>7
  const c=warm?brass:r.y?bronze:ink,cap=Math.min(3.97,w-.071)
  const front=Math.min(cap,1.557)
  const {B,G,at}=f
  if(r.y<0&&index===0){
    for(let j=0;j<3;j++)f.line([-cap*.47,2.791-j*.13,.088],[cap*.47,2.791-j*.13,.088],.056,j?0x6a4734:iron)
    for(const q of sides)B(cap*.432*q,2.694,.106,.071,.56,.126,iron)
    f.label(n.toUpperCase(),0,2.124,.079,Math.min(2.03,cap),'#662d13')
    if(cap>1.3){
      f.wallKit(-cap*.263,1.319,.077,0x7c4228)
      f.framed(12,cap*.217,1.332,.092,.489,.492)
    }
    f.G(0,2.956,.156,cap*.493,.057,.093,0xff602e)
    lights.push([...at(0,2.61,.492),.953,3.12,[1.39,.38,.101]])
    return
  }
  if(index===0&&/Камин|Гостиная|Гостевая|Лобби|Салон|Холл|Зимний зал|Вестибюль|Парадная/.test(n)&&cap>1.221){
    hearth(f,cap,lights)
    return
  }else if(index===0&&/Лыж|лыж|Прокат|Спортзал|Инвентарь|Гардероб/.test(n)){
    skiStand(f,cap)
  }else if(index===0&&/Трофеи|Трофей|Охот|охот|Курительная|Спальня|Зал приёмов/.test(n)&&cap>1.64){
    antlers(f,cap)
  }else if(index===0&&/Лазарет|Медпункт/.test(n)){
    B(0,1.799,.056,cap,1.839,.119,0xf9ecd3)
    B(0,1.843,.134,.298,1.353,.043,red)
    B(0,1.843,.14,Math.min(1.351,cap),.31,.043,red)
    f.label('МЕДСЛУЖБА',0,2.939,.126,Math.min(1.403,cap),'#bb2519','#fffbe9')
    if(cap>2.9)for(const s of sides)f.wallKit(s*1.158,1.75,.147,0xd3d4c7)
  }else if(index===0&&/Кинозал|Конференц/.test(n)){
    B(0,1.836,.051,cap,2.684,.124,black)
    for(const k of sides)for(let j=0;j<4;j++)B((cap*.5-.07-j*.105)*k,1.662,.115,.131,3.069,.139,j%2?merlot:0x5e2429,0)
    f.screen(n==='Кинозал'?14:1,0,1.867,.15,cap-.879,1.707)
    lights.push([...at(0,1.622,.513),1.023,3.498,[.367,.721,1.659]])
  }else if(index===0&&/Кухня|Буфет|Столовая|столовая|Банкетный|Бар|Винн|Погреб|Ресторан/.test(n)){
    const m=Math.min(6,Math.floor(cap/.55))
    B(0,1.537,.052,cap,2.77,.127,wood,4)
    for(let j=0;j<3;j++){
      const y=.38+j*.84
      B(0,y,.119,cap,.06,.219,brass)
      for(let i=0;i<m;i++){
        const u=(i+(1-m)*.5)*cap/m
        if(j===2||i%3===0){
          f.circle(u,y+.403,.127,.257,cream)
          f.circle(u,y+.403,.134,.187,mint,.17)
          f.circle(u,y+.403,.136,.105,brass,.092)
        }else{
          B(u,y+.262,.166,.152,.462,.129,i%2?mint:merlot)
          B(u,y+.556,.166,.068,.147,.082,0x284438)
          B(u,y+.284,.223,.157,.171,.034,ivory,0)
        }
      }
    }
  }else if(index===0&&/Мотор|Гараж|Мастер|Цех|Погрузочная|Эллинг|Котельная|Портовый|Лодочная/.test(n)){
    f.toolRack(0,1.752,.069,cap,1.424)
    f.label('ТЕХ.  СЛУЖБА',0,2.752,.113,Math.min(1.644,cap),'#974027','#ffe1a8')
    for(const q of sides)f.line([q*cap*.465,.123,.067],[q*cap*.465,3.314,.067],.044,brass)
  }else if(index===0&&/Гардероб|Прачечная|Гримёрная|Спортзал/.test(n)){
    B(0,1.803,.067,cap,2.05,.135,0x799592)
    const m=Math.ceil(cap/.548)
    for(let i=0;i<m;i++){
      const u=(i+.5-m/2)*cap/m
      B(u,1.825,.136,cap/m-.033,1.94,.042,0x364456)
      B(u,1.825,.167,cap/m-.065,1.908,.047,0x76a3a5)
      f.label('0'+(i+4),u,2.525,.197,.249,'#22374a')
      for(let j=0;j<4;j++)B(u,2.211+.039*j,.197,cap/m*.604,.021,.017,ink)
      B(u+.117,1.689,.211,.054,.184,.044,iron)
    }
  }else if(index===0&&/Метеопост|Аппаратная|Студия|Охрана|Досмотр|Пропускная|Таможня|Лаборатория|Бюро|Диспетч|Сервер|Релейн/.test(n)){
    B(0,1.689,.043,cap,2.582,.101,ink)
    for(const j of sides){
      f.screen(j<0?4:13,j*cap*.24,1.946,.103,cap*.437,1.15)
      f.instrument(j*cap*.24,.941,.11,cap*.416,iron)
    }
    f.G(0,2.779,.134,cap*.822,.039,.076,ice)
    lights.push([...at(0,1.632,.433),1.454,3.55,[.139,1.184,1.731]])
  }else if(index===0&&/Зал часов/.test(n)){
    B(0,1.757,.054,cap,2.44,.12,wood,4)
    const m=Math.floor(cap/.699),W=cap/m
    for(let j=-1;j<2;j++)for(let i=0;i<m;i++)f.plate(6,(i+.5-m*.5)*W,1.751+j*.752,.12,.684)
  }else if(index===0&&/Фонотека|Музыкальная/.test(n)){
    B(0,1.668,.05,cap,2.897,.1,ink)
    for(const side of sides)for(let j=0;j<2;j++)f.plate(7,side*cap*.24,1.14+j*1.18,.108,Math.min(1.137,cap*.46))
  }else if(index===0&&/Бильярдная/.test(n)){
    B(0,1.612,.048,cap,2.653,.104,wood,4)
    B(0,1.614,.102,cap-.093,2.504,.046,mint)
    for(const j of sides)B(0,1.431+j*.847,.169,cap-.097,.12,.124,brass)
    for(let j=-6;j<=6;j++)f.line([j*.188,.494,.155],[j*.188,2.721,.155],.03,j%2?brass:wood)
    f.label('КЛУБ   •   08',0,2.673,.189,1.75,'#063e3d','#ebd690')
  }else if(index===0&&/Библиотека|Кабинет|Курительная|Будуар|Архив|Читальня/.test(n)){
    f.bookshelf(0,1.526,.084,Math.min(2.58,cap),2.734,6)
    for(const s of sides)G((Math.min(2.58,cap)*.5-.078)*s,1.522,.246,.03,2.694,.045,0xffb44c)
  }else if(index===0&&/Зимний|Детская|Оранжерея/.test(n)){
    for(const v of [.847,1.891]){
      B(0,v,.097,cap,.078,.226,wood,4)
      const m=Math.ceil(cap/.72)
      for(let j=0;j<m;j++)f.pot((j+.5-m*.5)*cap/m,v+.04,.107,.848)
    }
  }else if(index===0&&/Банкетный зал|Гостиная|Картинная|Салон|спальня|Спальня|приёмов|Холл|Гостевая|Фойе|Парадная|Магазин/.test(n)){
    const m=cap>3.3?3:1
    B(0,1.594,.041,cap,2.97,.09,merlot,0)
    for(let j=0;j<m;j++){
      const q=cap/m*(j+.5-m/2)
      f.framed([3,10,11,2][(id+j)%4],q,1.794,.127,cap/m-.266,1.574,brass)
      G(q,2.754,.135,cap/m*.562,.042,.123,0xffb46b)
    }
  }else{
    if(w<1.14)f.wallKit(0,1.641,.056,0x745531)
    else f.framed([2,10,11,0,3,1,8,6][(id+index*3)%8],0,1.792,.055,front-.103,1.437,c)
  }
  B(0,3.009,.138,cap,.108,.263,c)
  G(0,2.932,.181,cap*.783,.035,.127,warm?0xffc05a:0xffddae)
  lights.push([...at(0,2.552,.479),warm?.891:.623,3.47,warm?[1.356,.74,.308]:[1.036,.813,.62]])
  if(w>2.98){
    for(const q of sides){
      const u=q*(w*.5-.079)
      B(u,1.58,.062,.076,3.16,.116,c)
      B(u,1.319,.101,.121,.132,.078,brass)
    }
  }
}

function furniture(f,b,r,lights){
  const H=b.h-b.low,W=Math.max(b.w,b.d)
  if(b.kind==='desk')return deskSet(b,r,f)
  if(b.kind==='rack'){
    // Rows of books and ledgers, with gaps, inconsistent sizes and
    // gilded spine bands. Racks have a smaller collision-matched base.
    const xAxis=b.w<b.d,nx=xAxis?Math.sign(r.x-b.x)||1:0,nz=xAxis?0:Math.sign(r.z-b.z)||1
    for(const q of sides){
      const d=Math.min(b.w,b.d)*.5+.009
      const front=f(b.x+nx*q*d,b.low,b.z+nz*q*d,nx*q,nz*q)
      if(r.name==='Багажная'||r.name==='Салон проката'){
        baggageRacks(front,W,H)
        continue
      }
      for(let j=0;j<5;j++){
        const y=H*j/5+.023
        const count=Math.floor((W-.167)/.116)
        for(let i=0;i<count;i++){
          if((j*11+i*71)%59<4)continue
          const u=(i-.5*(count-1))*(W-.164)/count,h=(H/5-.064)*(.73+.269*((j*7+i*3)%13)/12)
          front.B(u,y+h*.5,.002,.111,h,.061,[merlot,bronze,brass,teal,wood,mint][(j*73+i*11)%6],4)
          if(i%3===1)front.B(u,y+h*.792,.037,.097,.031,.008,paper)
        }
      }
    }
  }else if(b.kind==='table'){
    const n=r.name
    const t=f(b.x,b.h,b.z)
    if(/Столовая|столовая|Банкетный|Кухня/.test(n)){
      setTable(t,b,r)
    }else{
      t.sheets(-b.w*.116,.013,.063,.72)
      t.mug(b.w*.204,.012,.172,paper)
      for(let j=0;j<3;j++)t.B(-b.w*.324,.046+j*.065,-.132,.367,.062,.286,j%2?teal:merlot,4)
      const X=b.w*.286
      t.B(X,.031,-.207,.206,.062,.187,brass)
      t.line([X,.061,-.207],[X,.499,-.207],.017,brass)
      t.B(X,.537,-.207,.404,.131,.232,mint)
      t.G(X,.467,-.207,.372,.036,.227,0xffdf99)
      lights.push([...t.at(X,.326,-.207),.781,2.721,[1.21,.813,.429]])
    }
  }
}

export function dressRooms(map,bay,lights){
  fitFixtures(map,bay,lights)
  const props=map.blocks.filter(b=>b.kind==='rack'&&b.sector!=='cellar'||b.kind==='table'||b.kind==='desk')
  map.rooms.forEach((r,id)=>{
    if(r.openAir&&r.name!=='Крыльцо')return
    if(map.variant!==1||r.y<0)rafters(r,bay,map,id)
    lightRoom(r,bay,map,lights)
    addRug(r,map,bay)
    const runs=wallRuns(r,map.blocks)
    const narrow=Math.min(r.w,r.d)<4.6
    for(const b of props){
      if(Math.abs(r.x-b.x)<r.w/2&&Math.abs(r.z-b.z)<r.d/2&&Math.abs(b.low-r.y)<.01)furniture(bay,b,r,lights)
    }
    for(const [index,{w,nx,nz,x,z}] of runs.slice(0,narrow?1:3).entries()){
      if(map.stairs.some(a=>Math.abs(a.y-r.y)<=3.65&&Math.abs(x-a.x)<a.w/2+.979&&Math.abs(z-a.z)<a.d/2+.382))continue
      if(map.blocks.some(o=>['hearth','kitchen','wineRack','boiler'].includes(o.kind)&&Math.abs(o.low-r.y)<.023&&Math.abs(o.x-x)<(o.w+Math.abs(nz)*w)*.5+.278&&Math.abs(o.z-z)<(o.d+Math.abs(nx)*w)*.5+.278))continue
      const f=bay(x,r.y,z,nx,nz)
      if(map.variant===1&&r.y>=0&&w>1.78&&index===(narrow?0:1))curated(f,w,id,lights)
      else if(!dressedWall(f,r,w,index,lights))ornaments(f,r,w,id,index,lights)
    }
  })
}

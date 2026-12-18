// White Pass interiors. All fixtures are attached to permanent wall spans,
// existing furniture or intact parts of the slab outside the cuttable set.
const bronze=0xb6813f, brass=0xe0ae5f, cherry=0x77311e, ebony=0x1a1a1d, ivory=0xefdfbf,
      iron=0x374046, slate=0x26303b, red=0x8b2327, silver=0xb2bec2, walnut=0x503020, pine=0x245148
const sides=[-1,1]

function showLights(f,u,v,d,warm){
  f.B(u,v,d,.23,.105,.17,ebony)
  f.B(u,v-.071,d,.171,.097,.136,bronze)
  f.G(u,v-.12,d,.144,.029,.112,warm?0xffb03a:0x93ccff)
}
function sconce(f,u,v,brushed=false){
  f.B(u,v,.037,.197,.721,.089,brushed?slate:walnut)
  f.B(u,v-.19,.106,.111,.046,.227,bronze)
  f.B(u,v-.073,.196,.059,.213,.066,bronze)
  f.shade(u,v+.009,.196,.296,.126,.091,brushed?slate:0xe4b673)
  f.G(u,v+.014,.196,.158,.039,.172,brushed?0x8fe1fe:0xffb561)
  f.G(u,v+.296,.196,.118,.025,.118,0xffddab)
  f.L(u,v+.117,.389,.42,2.69)
}
function concertWall(f,w,lights){
  const n=Math.min(7.61,w-.063)
  f.B(0,1.568,.056,n,3.097,.118,0x311926,0)
  const inner=Math.min(n*.671,3.65)
  f.B(0,1.554,.118,inner,3.031,.063,ebony,4)
  f.framed(20,0,1.851,.159,Math.min(inner-.12,2.442),1.948,bronze)
  const count=Math.max(2,Math.round((n-inner)/.26))
  for(const s of sides){
    for(let j=0;j<count;j++){
      const u=s*(inner*.5+(n-inner)*.5*(j+.5)/count)
      f.B(u,1.573,.124+(j%2)*.053,(n-inner)*.5/count+.006,2.943,.107,j%2?red:0x451720,0)
      f.B(u,.263,.183+(j%2)*.053,(n-inner)*.5/count+.011,.047,.04,brass)
    }
    if(n>3.4){
      const u=s*(inner*.5-.213)
      f.B(u,.893,.232,.332,1.322,.144,iron)
      for(const h of [.516,.971,1.315]){
        f.circle(u,h,.309,.139,ebony)
        f.circle(u,h,.311,.083,slate)
        f.circle(u,h,.313,.043,ebony)
      }
    }
  }
  f.B(0,3.069,.186,n,.134,.213,bronze)
  for(let j=-2;j<=2;j++){
    const u=j*n*.199
    showLights(f,u,2.984,.255,!!(j%2))
    lights.push([...f.at(u,2.47,.488),1.023,2.721,j%2?[1.69,.365,.057]:[.345,.564,1.37]])
  }
}
function skyChart(f,w,lights){
  const n=Math.min(w-.081,7.65)
  f.B(0,1.62,.037,n,3.203,.081,0x10192a)
  const diameter=Math.min(n-.221,2.472)
  f.framed(19,0,1.645,.093,diameter,diameter,bronze)
  for(const s of sides){
    f.B(s*(n*.5-.069),1.62,.089,.047,3.211,.06,brass)
    f.B(0,1.62+s*1.515,.097,n,.049,.057,bronze)
    if(n>4.7){
      const u=s*.25*(diameter+n)
      f.screen(s>0?9:5,u,1.842,.097,Math.min(1.717,(n-diameter)*.426),.922)
      f.instrument(u,.978,.09,Math.min(1.62,(n-diameter)*.426),iron)
      f.G(u,2.788,.138,(n-diameter)*.381,.049,.041,0x4dcace)
    }
  }
  lights.push([...f.at(0,2.06,.421),2.182,4.826,[.114,.819,1.328]])
}
function mountainCrew(f,w,garage,lights){
  const n=Math.min(w-.06,7.924)
  const board=Math.min(n*.597,2.668)
  f.B(0,1.644,.029,n,3.242,.074,garage?0x2b3a42:0x793d24,4)
  f.B(0,.459,.083,n,.799,.038,garage?0x95541f:0x4f2617)
  for(let j=0;j<4;j++)f.B(0,.493+j*.142,.111,n,.035,.044,j%2?iron:ebony)
  f.framed(garage?23:24,0,1.858,.096,board,1.724,bronze)
  if(n>3.7){
    for(const s of sides){
      const u=s*(n+board)*.244
      if(garage){
        f.toolRack(u,1.668,.127,(n-board)*.378,1.519)
        showLights(f,u,2.742,.156,true)
      }else{
        const count=Math.floor((n-board)/.52)
        for(let j=0;j<count;j++){
          const a=(j+.5-count*.5)*.224+u
          const c=[ivory,red,pine,brass,ivory][j%5]
          f.B(a,1.663,.136,.143,1.981,.069,c)
          f.B(a,1.492,.202,.124,.393,.081,slate)
          f.B(a,1.752,.196,.121,.081,.077,ebony)
          f.B(a,2.238,.188,.141,.154,.029,ebony)
          f.B(a,2.398,.188,.141,.051,.029,cherry)
          f.line([a,2.623,.132],[a,2.774,.246],.069,c)
        }
        f.B(u,1.202,.234,(n-board)*.441,.077,.097,iron)
      }
    }
  }
  for(const x of sides){
    f.B(x*(n*.5-.043),1.618,.091,.092,3.226,.116,ebony)
    f.B(x*(n*.5-.043),1.618,.152,.031,3.226,.026,bronze)
  }
  f.B(0,2.987,.197,n,.126,.241,ebony)
  f.G(0,2.907,.247,n-.299,.04,.094,garage?0xa0d4ff:0xffbc61)
  lights.push([...f.at(0,2.477,.431),1.32,4.118,garage?[.448,.687,1.41]:[1.26,.776,.316]])
}
function express(f,w){
  const n=Math.min(5.91,w-.072)
  f.B(0,1.62,.03,n,3.21,.082,pine,4)
  f.framed(21,0,1.739,.098,Math.min(n-.356,1.836),1.885,bronze)
  for(const s of sides){
    if(n>3.928){
      const u=s*(n+1.864)*.25
      f.plate(6,u,1.822,.077,Math.min(1.361,(n-1.91)*.416))
      f.label(s>0?'ПЕРЕВАЛ':'ДОЛИНА',u,.928,.079,Math.min(1.32,(n-1.91)*.42),'#111f29')
    }
    f.B(s*(n/2-.073),1.671,.087,.126,3.168,.073,bronze,4)
  }
  f.G(0,2.921,.157,n*.841,.034,.109,0xffbd68)
  f.L(0,2.623,.364,.933,4.129)
}
function roomPanelling(f,w,n){
  const size=Math.min(5.64,w-.104)
  const cold=/Аппарат|Досмотр|Бар|Электро|Аппарат|Метео|Зимний/.test(n)
  const pad=Math.min(size*.309,.689)
  const main=size-2*pad
  const colour=cold?pine:/Камин|Спальн|игро|Кинозал/.test(n)?0x542325:0x714733
  f.B(0,1.62,.018,size,3.159,.054,colour,cold?0:4)
  for(const side of sides){
    f.B(0,1.619+1.436*side,.062,size,.081,.071,bronze)
    f.B(side*(size*.5-.049),1.62,.063,.097,3.127,.061,walnut,4)
    f.B(side*(main*.5+.068),1.62,.061,.053,3.122,.045,bronze)
    if(size>2.731)sconce(f,side*(size*.5-pad*.53),1.691,cold)
  }
  if(/Лыж|Приём|Парад|Гостев/.test(n))f.framed(24,0,1.854,.067,main-.161,1.724,brass)
  else if(/Буфет|Кухня|Банкетный|Бар|Раздача/.test(n))f.framed(22,0,1.81,.072,Math.min(main-.157,1.576),1.864,walnut)
  else if(/Гостиная|Спальня|Камин|Галерея|Картинная|Лазарет|Зимний|Конференц|Музык|Салон|Фойе|Будуар|Зал|Библиотека/.test(n)){
    const image=/Библиотек|Муз|Спальня|Зимн|Будуар/.test(n)?11:10
    f.framed(image,0,1.81,.069,Math.min(main-.131,2.961),1.742,brass)
  }else{
    f.framed(23,0,1.799,.068,Math.min(main-.151,1.831),1.691,walnut)
  }
}
export function dressedWall(f,r,w,i,lights){
  if(w<1.47)return false
  const n=r.name
  if(n==='Сцена'&&(i===1||i===0&&w>3.12)){
    if(i===1)concertWall(f,w,lights)
    else roomPanelling(f,w,'Музыкальная')
  }else if(n==='Обсерватория'&&i===0)skyChart(f,w,lights)
  else if(n==='Обсерватория'&&i===1)f.framed(19,0,1.914,.051,Math.min(w-.161,1.752))
  else if(n==='Багажная'&&i===1)express(f,w)
  else if(n==='Багажная'&&i===0&&w>4.2){
    f.label('ПРИЁМ БАГАЖА',0,2.816,.052,2.922,'#122d33')
    for(const s of sides)sconce(f,s*1.96,2.654)
  }else if(/Снегоходы|Ангар|Салон проката/.test(n)&&i===0)mountainCrew(f,w,n!=='Салон проката',lights)
  else if(/Снегоходы|Ангар|Салон проката/.test(n)&&i===1)f.framed(24,0,1.724,.059,Math.min(w-.114,1.581),1.873)
  else if(i===1&&w>2.49&&r.y>0)roomPanelling(f,w,n)
  else if(i===1&&w>2.6&&/Парадная|Пропускная|Вестибюль|Горнолыжная|Крыльцо|Лыжная/.test(n))express(f,w)
  else if(i===2&&w>1.338&&r.y>7){
    const h=Math.min(1.701,w-.319)
    f.B(0,1.227,.11,h,.081,.218,walnut,4)
    f.pot(0,1.291,.089,.738)
    for(const q of sides)f.B(q*h*.372,1.088,.083,.109,.247,.126,bronze)
  }else return false
  return true
}

// Select a clear rectangle. Over the lounge this also rejects the large
// opening and both landings, including the mouth of the cellar stairs.
export function addRug(r,map,bay){
  if(r.y<3||Math.min(r.w,r.d)<3.621||!/Зал|Спальн|Гост|Салон|Спальня|Библиотека|Зелёная|Банкет|Сцена|Фойе|Конференц|Кинозал|Каминный|Кабинет|Будуар|Бильярд|Атриум/.test(r.name))return
  const obstacles=[...map.panels.filter(p=>p.axis==='y'&&Math.abs(p.h-r.y)<.02),...map.stairs.filter(a=>Math.abs(a.y-r.y)<3.62),...(map.openings||[]).filter(a=>Math.abs(a.y-r.y)<.02)]
  const clear=(x,z,w,d)=>!obstacles.some(b=>Math.abs(x-b.x)<(w+b.w)*.5+.144&&Math.abs(z-b.z)<(d+b.d)*.5+.144)
  for(const size of [1,.75,.54,.423]){
    const w=Math.min(r.w-.612,5.62)*size,d=Math.min(r.d-.612,4.46)*size
    for(const [u,v] of [[0,0],[0,1],[0,-1],[-1,0],[1,0],[1,1],[-1,1],[1,-1],[-1,-1]]){
      const x=r.x+u*(r.w-w-.427)*.5,z=r.z+v*(r.d-d-.427)*.5
      if(clear(x,z,w,d)){
        const print=/Библиотека|Атриум|Сцена|Зал часов/.test(r.name)?16:/Спальня|Кинозал|Будуар/.test(r.name)?18:17
        bay(x,r.y,z).rug(print,w,d)
        return
      }
    }
  }
}

// Pendant fittings are called only for positions that passed the original
// ceiling test for hatches, stairs, panels and the atrium void.
export function pendant(f,r,x,z,i,lights){
  const themed=/Кинозал|Зал часов|Зал приёмов|Салон|Гост|Спальн|Банкет|Камин|Буфет|Фойе|Бар|Сцена|Обсерватория|Картинная|Музык|Библиотека|Кабинет|Будуар|Гримёрная|Галерея|Бильярдная/.test(r.name)
  if(!themed||r.y<=0||/Северная галерея|Южная галерея|Атриум/.test(r.name))return false
  const cold=/Обсерватория|Зал часов|Библиотека|Гримёрная/.test(r.name)
  const rising=i%2?.171:.11
  const ac=2.565+rising
  f.B(0,3.282,0,.311,.142,.223,walnut,4)
  f.line([0,3.231,0],[0,ac+.239,0],.017,ebony)
  f.B(0,ac+.221,0,.089,.15,.091,bronze)
  const width=cold?.217:.266
  f.shade(0,ac,0,.225,width,width*.743,cold?slate:ebony)
  f.shade(0,ac-.028,0,.035,width,width,brass)
  f.G(0,ac-.042,0,width*1.37,.041,width*1.349,cold?0xbbecff:0xffca77)
  lights.push([x,r.y+ac-.229,z,2.886,5.557,cold?[.551,.931,1.429]:[1.35,.764,.366]])
  return true
}

// Workstations face into each room. Keep the low screens to the sides,
// leaving the shot over the centre of each desk unobstructed.
export function deskSet(b,r,bay){
  const direction=Math.sign(r.z-b.z)||-Math.sign(r.z)||1
  const f=bay(b.x,b.h,b.z,0,direction),W=b.w,D=b.d,n=r.name
  if(/Сервер|Диспетчер|Метео|Студия|Редакция|Аппарат|Обсерватория|Пропускная|Досмотр/.test(n)){
    const id=/Метео/.test(n)?13:/Студия/.test(n)?5:/Диспетчер|Сервер/.test(n)?4:/Обсерватория/.test(n)?19:9
    const U=Math.min(.993,W*.278)
    f.screen(id,U,.212,-D*.189,.469,.274)
    f.B(U,.039,D*.169,.387,.029,.149,ebony)
    for(let i=-4;i<=4;i++)f.B(U+.04*i,.056,D*.169,.031,.015,.128,i===4?walnut:iron)
    if(n==='Обсерватория'){
      f.instrument(-.78,.183,-.123,.838,iron)
      f.screen(13,-1.668,.232,-.079,.672,.319)
      f.L(-1.262,.479,.054,.373,1.717)
    }else if(/Диспетчер|Студия/.test(n))f.instrument(-U,.181,-.033,.58,slate)
    else f.mug(-U,.033,.082,ivory)
  }else if(/Мастерская|Цех|Котельная|Лыжная|Гараж|Пост спасателей/.test(n)){
    const u=W*.247
    f.B(u,.127,0,.491,.187,.253,red)
    f.B(u,.247,0,.509,.057,.287,cherry)
    for(const q of sides){
      f.B(u+.181*q,.186,.129,.048,.083,.031,silver)
      f.B(u+.083*q,.317,0,.027,.083,.036,ebony)
    }
    f.B(u,.354,0,.187,.029,.038,iron)
    f.B(-u,.102,-.107,.266,.167,.199,pine)
    f.B(-u,.203,-.107,.267,.034,.196,walnut)
    for(let j=0;j<3;j++)f.B(-u+.146*j,.035,.153,.063,.021,.223,iron)
  }else if(/Буфет|Салон проката|Приёмная|Багажная/.test(n)){
    const bar=n==='Буфет'
    f.pot(W*.343,.023,-.096,.532)
    f.shade(-W*.263,.016,.107,.044,.114,.129,walnut)
    f.shade(-W*.263,.063,.107,.084,.109,.051,brass)
    f.B(-W*.263,.163,.107,.04,.037,.04,ebony)
    f.label(bar?'КАФЕ':n==='Салон проката'?'ПРОКАТ':'ПРИЁМ',0,-.501,D*.5+.041,Math.min(1.423,W*.583),'#1c3335','#f3cd93')
    if(bar){
      for(let i=0;i<4;i++)f.mug(.467+.166*i,.01,.176,i%2?silver:pine)
    }else if(W>2.8){
      f.screen(21,-.761,.241,-.157,.403,.321)
      for(let i=-2;i<=2;i++)f.B(.65+i*.105,.076,-.106,.088,.126,.164,i%2?pine:cherry,4)
    }
  }else{
    f.pot(-W*.316,.02,-.05,.45)
    for(let j=0;j<3;j++)f.B(W*.281,.053+.056*j,-.136,.263,.052,.283,j%2?walnut:pine,4)
  }
}

export function baggageRacks(f,W,H){
  const limit=Math.max(1,Math.floor((W-.231)/.535)),pitch=(W-.189)/limit
  const colors=[cherry,0x16495f,bronze,pine,iron]
  for(let row=0;row<5;row++){
    const y=H*row*.2+.038
    for(let i=0;i<limit;i++){
      if((i+row*3)%7===1)continue
      const q=(i+(1-limit)/2)*pitch
      const height=(H*.2-.091)*(.813+.183*((9*i+7*row)%5)/4)
      const cover=colors[(i*3+row*7)%colors.length]
      f.B(q,y+height/2,.001,pitch-.026,height,.06,cover,0)
      f.B(q,y+height*.74,.032,pitch-.033,.022,.019,ebony)
      f.B(q,y+height*.407,.041,.114,.031,.053,silver)
      for(const u of sides)f.B(q+u*pitch*.3,y+height*.5,.036,.038,height,.026,walnut,4)
    }
  }
}

export function setTable(t,b,r){
  const N=Math.max(1,Math.round(b.w/1.317))
  for(let j=0;j<N;j++)for(const v of sides){
    const x=(j+(1-N)/2)*(b.w-.124)/N,z=v*b.d*.263
    t.B(x,.009,z,.612,.011,.499,/Банкет/.test(r.name)?0x872b1d:pine,0)
    t.lid(x,.019,z,.182,ivory)
    t.lid(x,.023,z,.161,bronze)
    t.lid(x,.028,z,.154,ivory)
    t.lid(x,.031,z,.119,0xccbda4)
    for(const q of sides){
      t.B(x+q*.213,.025,z,.013,.016,.231,silver)
      t.B(x+q*.213,.03,z+.068*v,.028,.019,.128,walnut,4)
    }
    t.mug(x+.274,.01,z-v*.172,v>0?ivory:pine)
  }
  if(b.w>2.89){
    for(const s of sides){
      t.shade(s*.314,.019,.014,.276,.057,.048,ivory)
      t.lid(s*.314,.298,.014,.053,ivory)
      t.G(s*.314,.34,.014,.031,.071,.029,0xffbb47)
    }
    t.pot(0,.012,.009,.563)
    t.L(0,.303,0,.441,1.935)
  }
}

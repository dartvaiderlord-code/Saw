// Exhibits in the service wings. The dimensions and orientation are taken
// from the physical props. Keep the large profiles in the shadow pass and
// put the filigree in an existing room tile.
const graphite=0x24292d, rubber=0x10151c, steel=0x777f81, chrome=0xbfc8c9,
      brass=0xc89048, ivory=0xebe8d4, navy=0x193544, fire=0xb53718
const TAU=Math.PI*2,{cos,sin}=Math,sides=[-1,1]

export function wingEquipment(t,b,labels){
  if(b.kind!=='cart'&&b.kind!=='snowmobile'&&b.kind!=='telescope')return false
  const {x,z,low:y,w,d,h}=b,along=w<d,H=h-y
  const W=Math.max(w,d),D=Math.min(w,d)
  const nx=along?(-Math.sign(x)||1):0,nz=along?0:(-Math.sign(z)||1)
  const at=(u,v,f=0)=>[x+nz*u+nx*f,y+v,z-nx*u+nz*f]
  const detail=t.near(x,y+.64,z)
  const B=(u,v,f,w,h,d,c,k=3)=>t.box(...at(u,v,f),along?d:w,h,along?w:d,c,k)
  const pipe=(a,b,r,c,n=7,s=1,body=false)=>(body?t:detail).pole(at(...a),at(...b),r,c,3,n,s)
  // Smoothly taper or flare between cross sections (along the long axis).
  function form(section,c,k=3){
    const ring=([u,b,h,r,f=r])=>[
      [u,b,-f*.78],[u,b+.044,-f],[u,h-.046,-r],[u,h,-r*.77],
      [u,h,r*.77],[u,h-.046,r],[u,b+.044,f],[u,b,f*.78]]
    const slices=section.map(ring)
    for(let i=0;i<8;i++){
      const j=(i+1)%8
      for(let a=1;a<slices.length;a++){
        const L=slices[a-1],R=slices[a]
        t.quad(at(...L[i]),at(...L[j]),at(...R[j]),at(...R[i]),c,k)
      }
      for(const q of [0,slices.length-1]){
        const end=slices[q],p=at(section[q][0],(section[q][1]+section[q][2])*.5,0)
        t.quad(p,at(...end[q?i:j]),at(...end[q?j:i]),at(...end[q?j:i]),c,k)
      }
    }
  }
  const disc=(point,dx,dy,r,c,n=12,layer=detail)=>{
    const p=at(...point)
    const rim=i=>{
      const a=i*TAU/n
      return at(...point.map((x,j)=>x+r*(cos(a)*dx[j]+sin(a)*dy[j])))
    }
    for(let i=0;i<n;i++)layer.quad(p,rim(i),rim(i+1),rim(i+1),c,3)
  }
  const wheel=(u,v,f,r,q)=>{
    const a=[u,v,f+.048*q],j=[1,0,0],k=[0,q,0]
    pipe([u,v,f-.051*q],a,r,rubber,10)
    disc(a,j,k,r,rubber,10)
    disc([u,v,f+.05*q],j,k,r*.687,steel,10)
    disc([u,v,f+.053*q],j,k,r*.39,graphite,8)
    disc([u,v,f+.055*q],j,k,r*.183,brass,7)
  }
  if(b.kind==='snowmobile'){
    const paint=x+z<-33?0xf49c21:0xb62819
    // The two short cantilevers above the belt are the running boards.
    B(-.517,.129,0,1.438,.186,.453,rubber)
    B(-.184,.273,0,1.766,.247,.461,graphite)
    form([[-1.349,.346,.46,.327],[-.25,.271,.433,.401],[.555,.267,.48,.337]],paint)
    form([[-1.034,.437,.539,.262],[-.845,.398,.675,.342],[-.414,.41,.631,.318],
      [-.16,.413,.618,.257],[.186,.407,.756,.232]],graphite)
    form([[-.277,.366,.532,.247],[.124,.227,.841,.354],[.576,.274,.825,.398],
      [.807,.369,.662,.314],[1.102,.481,.61,.177]],rubber)
    form([[-.107,.631,.734,.31],[.158,.667,.887,.359],[.578,.645,.945,.396],
      [.847,.604,.827,.308],[1.146,.513,.657,.169]],paint)
    form([[.177,.842,1.132,.167],[.481,.847,1.013,.231],[.61,.816,.932,.167]],navy)
    for(let i=0;i<19;i++)B(-1.277+i*.083,.029,0,.043,.047,.504,rubber)
    for(const s of sides){
      for(let i=0;i<6;i++)wheel(-1.162+i*.256,.149,.178*s,i===0?.129:.102,s)
      pipe([-1.206,.177,.282*s],[.185,.211,.282*s],.027,chrome)
      pipe([-1.23,.463,.289*s],[-1.361,.56,.29*s],.022,steel)
      pipe([-1.235,.42,.263*s],[-.916,.227,.264*s],.037,fire)
      B(-.566,.433,.37*s,1.186,.037,.083,graphite)
      for(let i=0;i<8;i++)B(-1.144+i*.121,.458,.367*s,.058,.02,.052,steel)
      B(.867,.051,.449*s,.796,.069,.156,graphite)
      const tip=[1.361,.217,.451*s]
      pipe([1.212,.04,.451*s],tip,.065,graphite,7,.41)
      pipe([1.061,.067,.451*s],[1.22,.258,.451*s],.019,paint)
      pipe([1.22,.258,.451*s],tip,.019,paint)
      pipe([.586,.166,.448*s],[1.109,.112,.448*s],.046,steel)
      pipe([.751,.11,.451*s],[.643,.52,.409*s],.036,steel)
      pipe([.727,.169,.452*s],[.681,.403,.424*s],.067,paint)
      for(let j=0;j<4;j++)pipe([.724-.01*j,.184+.047*j,.451*s],[.716-.01*j,.209+.047*j,.451*s],.071,rubber)
      pipe([.474,.349,.241*s],[.753,.117,.438*s],.036,rubber)
      pipe([.901,.431,.202*s],[.724,.214,.446*s],.021,rubber)
      for(let j=0;j<4;j++)pipe([.24+.063*j,.767,.394*s],[.346+.063*j,.693,.397*s],.02,rubber,4)
      pipe([.566,.709,.382*s],[.784,.683,.344*s],.026,ivory,5)
      pipe([.068,.802,.044*s],[-.081,1.075,.224*s],.022,steel)
      pipe([-.084,1.076,.221*s],[-.104,1.078,.381*s],.035,rubber)
      B(-.113,1.081,.399*s,.067,.063,.02,paint)
      pipe([.104,.666,.358*s],[.431,.446,.397*s],.029,paint)
      pipe([.918,.785,.245*s],[1.054,.69,.198*s],.045,ivory,5)
    }
    pipe([-1.355,.553,.295],[-1.355,.553,-.295],.026,steel)
    B(-1.344,.422,0,.048,.055,.275,fire)
    B(1.142,.585,0,.044,.061,.225,steel)
    B(1.17,.587,0,.015,.028,.15,graphite)
  }else if(b.kind==='telescope'){
    // A broad instrument plinth is solid cover. The support arms rotate
    // about an equatorial yoke and the tube points up at the star chart.
    const R=D*.492
    B(0,.125,0,W,.248,D,graphite)
    B(0,.267,0,W+.012,.037,D+.012,brass)
    B(0,.313,0,W-.052,.064,D-.058,navy)
    pipe([0,.338,0],[0,.863,0],R*.933,navy,16,.869,true)
    for(const v of [.38,.771,.861])pipe([0,v-.024,0],[0,v+.024,0],R*(1.055-.216*v),brass,16)
    disc([0,.871,0],[1,0,0],[0,0,-1],R*.83,graphite,16,t)
    for(const s of sides){
      B(0,.968,.341*s,.331,.492,.103,graphite)
      pipe([0,1.235,.138*s],[0,1.235,.451*s],.176,steel,14,1,true)
      disc([0,1.235,.45*s],[1,0,0],[0,s,0],.172,brass)
      disc([0,1.235,.452*s],[1,0,0],[0,s,0],.131,navy)
      pipe([-.186,.906,.386*s],[.124,1.248,.403*s],.037,brass)
    }
    const angle=.379,c=cos(angle),s=sin(angle)
    const p=(u,v=0,f=0)=>[u*c-v*s,1.241+u*s+v*c,f]
    pipe(p(-.765),p(.844),.256,ivory,18,1,true)
    for(const [q,r,paint] of [[-.741,.274,graphite],[-.441,.267,steel],[.421,.267,steel],[.828,.269,graphite]]){
      pipe(p(q-.069),p(q+.069),r,paint,18)
      pipe(p(q+.025),p(q+.041),r+.007,brass,18)
    }
    pipe(p(-.949),p(-.777),.058,navy,10,2.8)
    disc(p(-.796),[0,0,1],[-s,c,0],.267,graphite,18,t)
    disc(p(.896),[-s,c,0],[0,0,1],.269,graphite,18,t)
    disc(p(.898),[-s,c,0],[0,0,1],.212,0x1a4453,18)
    disc(p(.901,.082,.078),[-s,c,0],[0,0,1],.061,0x679ba2)
    pipe(p(-.619,.31),p(.031,.31),.047,graphite)
    for(const u of [-.488,-.061])pipe(p(u,.19),p(u,.34),.027,brass)
    labels.label('ОБСЕРВАТОРИЯ',...at(0,.146,D/2+.009),nx,nz,.753,'#142937','#ffdaa0')
  }else{
    // Two stacks of differently sized hard cases and leather luggage.
    B(0,.243,0,W,.093,D,graphite)
    B(0,.317,0,W-.041,.052,D-.028,0x864624,4)
    for(const s of sides){
      const U=s*(W*.5-.064)
      for(const q of sides){
        wheel(U*.819,.126,q*(D*.5-.093),.12,q)
        pipe([U,.267,q*.531],[U,H-.063,q*.531],.031,brass)
        B(U,.313,q*.531,.088,.173,.088,steel)
      }
      pipe([U,H-.075,-.551],[U,H-.075,.551],.041,brass)
      pipe([U,H-.076,-.331],[U,H-.076,.329],.051,graphite)
    }
    const colors=[0x8a4b2f,navy,0x5f321c,0x973224,0x3c5652,0xa88352]
    for(let j=0;j<2;j++)for(let i=0;i<2;i++){
      const X=(i-.5)*.951+.036*j,V=.351+j*.439,W=.904-j*.115
      B(X,V+.198,0,W,.388,1.056,colors[(i+2*j+(x>0?1:0))%colors.length],0)
      B(X,V+.289,0,W+.014,.024,1.066,rubber)
      for(const q of sides){
        B(X+q*.267,V+.204,0,.064,.417,1.084,0x40261e,4)
        for(const r of sides){
          B(X+r*.267,V+.244,q*.546,.072,.073,.029,brass)
          B(X+r*.089,V+.176,q*.569,.029,.078,.066,brass)
        }
        B(X,V+.168,q*.59,.195,.046,.051,graphite)
        B(X+.176,V+.178,q*.537,.086,.127,.021,ivory)
      }
    }
  }
  return true
}

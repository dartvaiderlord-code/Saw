// Касба. Метры, север в сторону -Z. Карта, радар, выстрелы и навигация используют общие размеры.
const lime=0xe6cfac, adobe=0xd19872, ivory=0xf1dfbc, ochre=0xdab17e, rose=0xd99476
const oak=0x9c5e33, blue=0x397784, rust=0xba5031

function district(width,depth) {
  const blocks=[], archways=[]
  function add(x,z,w,d,h,kind,color,mat='concrete') {
    blocks.push({x,z,w,d,h,kind,color,mat})
  }
  // Building footprints use west/east and north/south edges.
  const house=(w,e,n,s,h=6,c=lime)=>add((w+e)/2,(s+n)/2,e-w,s-n,h,'building',c)
  const wall=(x,z,w,d,h=3.2)=>add(x,z,w,d,h,'wall',ochre)
  const gate=(x,z,w,d)=>add(x,z,w,d,3.8,'door',oak,'wood')
  const crate=(x,z,h=1.24,metal=false)=>add(x,z,1.4,1.4,h,'crate',metal?blue:oak,metal?'metal':'wood')
  const rail=(x,z,w,d,h=.95)=>add(x,z,w,d,h,'barrier',lime)
  const stall=(x,z,w,d,c)=>add(x,z,w,d,1.08,'stall',c,'wood')
  const pillar=(x,z,h)=>add(x,z,.9,.9,h,'pillar',ivory)
  const arch=(x,z,w,d,h,covered=false)=>archways.push({x,z,w,d,h,covered})
  return {map:{width,depth,blocks,archways},house,wall,gate,crate,rail,stall,pillar,arch}
}

const kasbah=district(44,48)
export const arena=Object.assign(kasbah.map,{
  spawn:[[0,21.8],[-3.4,20.1],[3.4,20.1]],
  defend:[[2,-20],[5.4,-18.3],[-1.4,-18.3]],
  site:{x:4,z:-5,r:3.3}
})
{
  const {house,wall,gate,crate,rail,stall,pillar,arch}=kasbah

  // The old fort runs along the west edge. Low parapets open onto the sea in the east.
  wall(-22.5,0,1,50,5.4)
  rail(22.5,0,1,50,1.1)
  wall(-12.5,24.5,19,1,4.4); gate(0,24.5,6,1); wall(12.5,24.5,19,1,4.4)
  wall(-10,-24.5,24,1,4.2); gate(5,-24.5,6,1); wall(15,-24.5,14,1,4.2)

  // South square. A colonnaded court separates the market from the coastal road.
  house(-22,-14,13,24,6,ochre)
  house(-14,-9,21,24,3.2,rose)
  house(10,17,20,24,6,ivory)
  house(17,22,18,24,3.2,adobe)
  house(-8.5,-2.5,8,15,6,ivory)
  house(2.5,9,6,15,8.8,adobe)
  house(9,13,9,15,3.2,lime)
  arch(0,11.5,5,7,5.5,true)
  arch(0,5.55,5,1,5.5)
  pillar(-2.95,5.55,5.5); pillar(2.95,5.55,5.5)
  crate(-7.65,15.77); crate(11.9,15.78,2.4)
  house(-2.5,4,.2,3.1,3.2,ochre)
  crate(-3.3,1,2.3); crate(4.8,2.3)

  // Marché aux épices. Close corners, cloth awnings and a back lane to the north.
  house(-22,-17,3.5,13,3.2,adobe)
  house(-22,-19,-7,3.5,6,lime)
  house(-16,-11,2.6,6,6,rose)
  stall(-15.9,10.2,1.8,4.6,rust)
  stall(-12.8,6.95,3.7,1.65,blue)
  stall(-8.42,3.48,1.7,3.55,ochre)
  crate(-18.2,1.6,2.35,true)
  house(-22,-11.5,-16,-7,8.8,ivory)
  house(-19,-11.5,-7,-3.3,3.2,ochre)
  house(-7.2,-3.3,-10.7,-3.3,6,adobe)
  crate(-10.8,-8,2.4)
  rail(-13,-2.55,3.9,.6)
  arch(-9.35,-8.8,4.3,1,5.6)
  // The west flank connects back through the fort's elevated skyline.
  house(-22,-16,-24,-16,3.2,adobe)
  house(-16,-9,-24,-20.3,6,lime)
  house(-13.6,-10,-16,-13,3.2,rose)

  // The corniche bends around the customs house and then opens west onto A.
  house(9,13,1.5,9,6,ivory)
  house(9,10,-3.2,1.5,3.2,rose)
  crate(14,7.8,2.35); crate(15.47,7.8,1.24,true)
  rail(20.3,4.6,3.4,.8)
  house(15.8,22,-9.6,-1.7,6,ochre)
  crate(16.6,-.93,2.35)
  house(10.3,13,-13.5,-8.2,8.8,lime)
  house(15.8,22,-16,-9.6,3.2,ivory)
  rail(11.65,-7.75,2.7,.7)
  crate(9.43,-4,2.4)

  // Plaza A and north barracks. Staggered passages protect the two spawn yards.
  house(8,15,-24,-18.6,6,adobe)
  house(15,22,-24,-20.4,3.2,ivory)
  house(-5,.6,-16,-11,6,ivory)
  house(6.6,10.3,-15,-11.5,6,rose)
  arch(3.6,-13,6,1.1,5.8)
  rail(1.7,-9.9,4.9,.7)
  crate(5.96,-10.7,2.35); crate(7.43,-10.7)
  crate(-2.48,-6.8,2.35); crate(-2.48,-5.3)
  crate(8,-7.4)
}

const training=district(24,24)
export const range=Object.assign(training.map,{
  spawn:[[0,7],[-2,7],[2,7]],defend:[[0,-.5],[-4,-3],[4,-6]],site:null
})
{
  const {house,wall,gate,crate,rail}=training
  for(const s of [-1,1]) {
    wall(s*12.5,0,1,26)
    wall(-7.5,s*12.5,9,1); wall(7.5,s*12.5,9,1)
    gate(0,s*12.5,6,1)
  }
  house(-11.525,-8.875,-8,2,6,adobe); house(8.875,11.525,-8,2,3.2,ivory)
  rail(-6,4,4,.65);rail(6,4,4,.65)
  crate(-10,6,2.4);crate(10,6,1.24,true)
  // Screen on a side lane leaves all three default training shots unobstructed.
  range.blocks.push({x:4.85,z:.84,w:1.95,d:.11,h:1.47,kind:'screen',color:oak,mat:'wood'})
}

// Порт-Азур. Глухую западную стену форта и открытое восточное побережье
// соединяют рынок, площадь астрономов и две крытые галереи.
const azure=district(76,80)
export const downtown=Object.assign(azure.map,{
  dm:true,site:null,defend:[],title:'Порт-Азур',
  portals:[{x:-36.45,z:8.82,yaw:-Math.PI/2},{x:36.45,z:-10.72,yaw:Math.PI/2}],
  pickups:[
    {x:-22.22,z:22.16,type:'health'},{x:-9.03,z:-4.6,type:'health'},
    {x:23.46,z:10.12,type:'health'},{x:7.32,z:-20.24,type:'health'},
    {x:-30.32,z:-26.25,type:'health'},{x:32.83,z:22.27,type:'health'},
    {x:-29.27,z:3.88,type:'ammo'},{x:-11.1,z:28.03,type:'ammo'},
    {x:9.55,z:16.68,type:'ammo'},{x:1.55,z:-6.24,type:'ammo'},
    {x:20.13,z:-19.62,type:'ammo'},{x:-19.12,z:-24.18,type:'ammo'}
  ],
  spawn:[
    [2.62,8.01,.71],[0,36.8],[-14,36.5],[-25.8,37],[-35,30],[15,36.7],[26.8,36.4],[35,32],
    [-32.2,22.4],[-21.5,26.8],[-13.3,25.2],[15.1,26],[28.2,24.3],[35.8,19.5],
    [-36.31,12.4],[-24.8,16.9],[-14.3,13.4],[5.3,20.7],[19.1,16.3],[26,9.3],
    [-34.6,-4.5],[-24.4,-5.7],[-18.4,1.8],[14.5,4.4],[25,-3.3],[34.6,2.1],
    [-35.3,-11.8],[-30.8,-19.8],[-20.2,-12.1],[-7.6,-18.5],[8.6,-15.1],[20.7,-10.7],[35.6,-20.3],
    [-35.1,-28.3],[-25.3,-26.4],[-13,-24.4],[-.7,-30.4],[13.2,-26.3],[25.7,-25.5],
    [-20,-37.4],[-6.3,-37.8],[7.1,-37],[25.3,-37],[35.4,-32.8]
  ]
})
{
  const {house,wall,gate,rail,crate,arch,pillar,stall}=azure
  const shale=0x9ca6a2,celadon=0x8eaaa0,sienna=0xc17e5d
  const feature=(kind,x,z,w,d,h,color,mat='concrete')=>
    downtown.blocks.push({kind,x,z,w,d,h,color,mat})
  const cargo=(x,z,a=0)=>{crate(x,z,2.43,true);crate(x+1.48*Math.cos(a),z+1.48*Math.sin(a))}
  const cistern=(x,z,w,d)=>feature('pool',x,z,w,d,1.02,celadon)
  wall(-38.5,0,1,82,5.4)
  rail(38.5,0,1,82,1.05)
  for(const s of [-1,1]){
    wall(-21,s*40.5,34,1,4.2);gate(0,s*40.5,8,1);wall(21,s*40.5,34,1,4.2)
  }

  // South. The pair of bathhouses opens onto the garden and the fish market.
  house(-38,-30,33,40,6,adobe)
  house(-22,-17,30,40,6,ivory)
  house(-29,-25,22,29,3.2,ochre)
  house(-38,-34,18,26,6,rose)
  house(-19,-16,22,27,6,sienna)
  house(-10,-3,23,31,8.8,ivory)
  house(3,12,23,31,6,celadon)
  arch(0,27,6,8,6,true)
  house(9,12,31,35,3.2,ivory)
  house(18,24,31,40,6,sienna)
  house(29,34,34,40,3.2,ochre)
  house(20,25,20,27,6,ivory)
  house(31,38,25,29,6,shale)
  rail(-8.1,35.9,5.2,.78,1.14);crate(-10.4,35,2.15)
  crate(4.01,31.8,1.27);rail(4.41,37.5,.76,5.0,1.27)
  cargo(-33.7,27.8);crate(-17.7,29.24,2.21)
  cistern(15.8,31,2,4.77)
  cargo(25.95,30.11);crate(31.3,30.1)

  // The ochre lanes of the spice market.
  house(-31,-27,8,16,6,sienna)
  house(-24,-18,6,14,8.8,ochre)
  house(-38,-33,-1,6,3.2,adobe)
  stall(-34.2,15.2,2,5.3,rust)
  stall(-28.2,19,4.7,1.82,blue)
  stall(-20.2,18.1,5.2,1.8,rust)
  stall(-21.7,2.6,4.2,1.82,blue)
  crate(-31.9,6.6,2.29);crate(-17.22,7.44)
  house(-13,-6,9,16,6,ivory);house(1,8,9,15,6,sienna)
  arch(-2.5,10.05,7,1.4,5.86)
  cistern(-7.8,19.72,6.21,2.16)
  feature('planter',1.64,18.7,3.13,3.13,1.19,ochre)
  crate(7.31,15.71,2.43)

  // The customs road is broken up by a bonded warehouse and the dry dock.
  house(13,17,11,20,6,rose)
  house(22,28,12,16,3.2,celadon)
  house(32,38,7,13,6,shale)
  house(19,23,1,8,8.8,ivory)
  cargo(31.1,8.38,Math.PI*.5);cargo(23.1,16.81)
  rail(33.8,17.33,8.4,.74,1.12)
  crate(30.47,20.11,2.32,true);crate(29.72,4.6)
  cistern(28.7,.12,4.8,2.42)
  house(9,15,-3,1,3.2,celadon)
  rail(10,6.16,4.72,.88);crate(11.13,7.33,2.34)

  // Place des Astronomes. The old observatory overlooks an armillary sphere.
  feature('monument',-.76,-.94,4.6,4.6,2.48,ivory)
  feature('observatory',-13.84,.17,7.32,7.46,10.45,sienna)
  cistern(-5.1,5.32,5.37,1.94);cistern(5.5,-5.44,2.14,5.45)
  rail(-7,-6.51,.94,5.23,1.06);crate(-5.83,-7.3,2.4)
  crate(3.21,4.39,2.24);crate(4.71,4.39)
  house(-5,4,-16,-12,6,ivory)
  house(-17,-10,-20,-9,6,adobe)
  arch(-7.5,-13.35,5,1.09,5.53)
  house(11,18,-17,-8,8.8,ochre)
  rail(9.68,-12.65,2.64,.72);crate(3.28,-11.21)

  // West. The fort, a sheltered passage through the dyers' district and a well.
  house(-32,-27,-9,-1,6,rose)
  house(-22,-17.5,-9,-3,6,ivory)
  arch(-24.5,-6,5,6,5.86,true)
  house(-38,-33,-24,-15,6,shale)
  house(-28,-22,-23,-15,8.8,sienna)
  crate(-27.77,-9.77,2.17);rail(-35.6,-8.56,4.8,.78,1.33)
  feature('planter',-31.4,-15.7,2.35,2.35,1.23,ochre)
  crate(-21.2,-20.01,2.41);crate(-21.2,-18.52)

  // North. The station arcade opens into an offset alley and a shaded courtyard.
  house(-38,-30,-40,-32,6,sienna)
  house(-29,-23,-35,-30,3.2,adobe)
  house(-17,-10,-40,-31,6,rose)
  house(-10,-4,-34,-25,6,celadon)
  house(2,10,-33,-25,8.8,ivory)
  arch(-1,-29,6,8,5.75,true)
  house(14,22,-40,-35,6,shale)
  house(16,23,-30,-22,6,sienna)
  house(28,33,-36,-27,6,ivory)
  rail(-34,-24.11,8,.78,1.26);crate(-27.13,-23.8,2.27)
  rail(-23.81,-37.5,.98,5.0,1.41);crate(-18.81,-27.1,2.32)
  cistern(-15.27,-27.16,4.67,1.97)
  cargo(-6.45,-24.22);crate(5,-24.2)
  feature('planter',.27,-20.83,3.38,2.8,1.24,ivory)
  rail(10.73,-37.5,1.03,5,1.1);cargo(13.71,-31.79)
  cargo(30.16,-36.88);crate(36.8,-24.14,2.24,true)

  // The lighthouse and marine workshops mark the north-east headland.
  feature('beacon',34.7,-15.78,4.32,4.32,10.61,ivory)
  house(24,29,-21,-13,6,shale)
  house(28,34,-8,-4,3.2,ochre)
  house(19.92,23.38,-7,-3.48,6,ivory)
  arch(25.69,-5.91,4.62,1.1,5.57)
  cargo(29.91,-14.12);cargo(24.8,-21.83)
  rail(35,-2.16,5.99,.86,1.21);crate(32.59,-1.05,2.22,true)
}

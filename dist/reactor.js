// Блок 07. X east, -Z north, dimensions in metres. The bridge tops and
// undersides feed the same spatial index as gun traces, vaults and landings.
const blocks=[],archways=[],crossings=[]
const steel=0x516f80,red=0xb65334,blue=0x167ba0,ivory=0xc4c5b5,amber=0xf5ab33
function add(kind,x,z,w,d,h,color=steel,mat='metal',label=''){
  blocks.push({kind,x,z,w,d,h,color,mat,label})
}
function plant(x,z,w,d,h,color,label){
  add('plant',x,z,w,d,h,color,'concrete',label)
}
function pallet(x,z,w=2,d=2,h=1.26,color=steel){
  add('pallet',x,z,w,d,h,color)
}
function rail(x,z,w,d,h=1.14){add('sill',x,z,w,d,h,ivory,'concrete')}
function cab(x,z,w,d,h=2.41){add('cabinet',x,z,w,d,h,0x829591)}
for(const side of [-1,1]){
  add('shell',side*30.5,0,1,58,16.3,steel,'concrete')
  add('shell',0,side*28.5,60,1,16.3,steel,'concrete')
}
// Both catwalks are deliberately open. Either landing takes two vaults.
// The exposed crossing is a fast rotation with no replenishment on top.
function gantry(x,z,span,alongZ,color){
  const put=(u,f,len,wide,...args)=>alongZ?f(x,z+u,wide,len,...args):f(x+u,z,len,wide,...args)
  for(const s of [-1,1]){
    put(s*(span/2+1.6),pallet,3.2,3.4,3.2,color)
    put(s*(span/2+4.4),pallet,2.4,2.7,1.6,amber)
    // The path starts 90 cm before the step, then approaches the second
    // mantle, follows the deck and walks down the far stack.
    const dx=alongZ?0:-s,dz=alongZ?-s:0
    const at=u=>({x:x+dx*u,z:z+dz*u})
    crossings.push({bridge:archways.length,dx,dz,entry:at(-span/2-6.5),
      step:at(-span/2-3.95),exit:at(span/2+6.5)})
  }
  archways.push({x,z,w:alongZ?2.36:span,d:alongZ?span:2.36,low:2.94,h:3.2,mat:'metal'})
}
// Containment ring: an eight-way fight broken up by the thick vessel,
// alternating knee walls, fuse cabinets and tunnel exits under the bridges.
add('vessel',0,0,5.6,5.6,9,blue)
gantry(-1,-10,8,false,red)
gantry(10,9,8,true,blue)
rail(-5.95,-3,.74,3.98)
cab(-6.56,-5.75,1.94,1.44)
rail(2.35,-5.9,4.36,.74)
cab(5.32,-5.88,1.5,1.94)
rail(5.95,2.12,.74,4.74)
pallet(4.96,5.68,2.76,1.97,1.37,red)
rail(-2,6.12,4,.78)
cab(-4.82,6.31,1.53,2.1)
pallet(-8,1.97,2.34,2.21,1.29,amber)

// West: cooling loop with offset modules and a maintenance trench.
plant(-13,-1,5,9,6.8,blue,'ХОЛОД')
plant(-23.3,-4.85,5.7,6.8,4.9,ivory,'А 01')
cab(-20.62,1.6,5.62,1.71)
pallet(-24.68,2.28,1.55,3.08,1.36,blue)
plant(-17.7,8.74,5.56,6.16,4.8,blue,'А 02')
rail(-13,10,3.62,.75)
pallet(-11.21,8.53)
cab(-28.19,7.44,3.62,2.92)
rail(-23.55,10,.77,4.12)
plant(-25.5,17.74,9,4.32,6.3,steel,'ОЧИСТКА')
cab(-24.85,23.46,2.12,3.05)
pallet(-19.98,21.7,2.2,2.42,1.26,blue)

// South: an S-bend with paired loading bays, a long transfer lane and
// shallow cover. Side exits offer flanks without exposing the entire lane.
plant(-13,20.18,6.04,7.7,5.6,ivory,'В 04')
cab(-5.75,23.77,3.74,2.6)
plant(-3.59,14.29,6.8,5.2,5.4,red,'ПОГРУЗКА')
pallet(-7.93,15.77,1.78,1.82,1.22,red)
rail(2.71,19.41,.84,6.01)
cab(5.32,26.2,4.42,3.6)
plant(13.45,23.08,6.42,3.84,5.05,steel,'В 05')
pallet(15.65,19.8,2,2.54,1.3,amber)
plant(22.9,20.42,4.42,8.04,6.32,red,'В 06')
rail(27.59,17.29,4.82,.79)
cab(19.22,14.06,3.98,1.44)

// East: switchgear aisles split the freight court and the return gate.
plant(18.9,6.34,7.21,6.21,5.6,red,'СЕТЬ')
cab(25.02,6.42,1.98,5.9)
rail(26.76,12.31,5.44,.72)
pallet(16.33,1.99,2.14,2.23,1.4,ivory)
plant(25,-3.56,10,5.62,5.45,ivory,'Б 01')
plant(13.55,-4.8,5.95,5.75,6.4,red,'Б 02')
rail(8.76,-6.84,.82,2.72)
pallet(12.32,-10,2.54,1.57,1.24,red)
cab(20.3,-10,2.72,4.17)
cab(27.44,-17.9,5.12,2.6)
rail(22.53,-15.86,.8,4.86)
plant(16.65,-19.05,5.95,7.29,6.92,ivory,'Б 03')
pallet(15.08,-23.78,2.21,2.1,1.33,red)
cab(24.68,-25.1,3.94,2.14)

// North: transformer clusters. Offsetting each one clips long cross-map
// lines without cutting the circulation loop along the shell.
plant(6.7,-23,5.55,10,5.8,blue,'ЦЕХ 7')
cab(3,-16.3,3.62,2.52)
pallet(-1.3,-21.45,2.32,3.3,1.19,blue)
plant(-8.14,-19.5,6.05,6.04,5.91,steel,'ЦЕХ 8')
rail(-11.05,-24.76,5.7,.76)
cab(-16.62,-14.53,3.59,5.46)
plant(-22.03,-22.34,6.24,5.85,5.41,blue,'НАСОСЫ')
pallet(-26.22,-19,1.94,2.06,1.12,blue)
plant(-25.62,-13.21,8.76,4.35,4.8,steel,'А 03')
rail(-16.31,-8.1,3.6,.81)
pallet(-19.55,-8.66,1.51,2.51,1.39,red)

const supply=(type,points)=>points.map(([x,z])=>({x,z,type}))
export const reactor={
  title:'Реактор',reactor:true,crossings,dm:true,width:60,depth:56,site:null,defend:[],blocks,archways,
  portals:[{x:-28.65,z:2.75,yaw:-Math.PI/2},{x:28.65,z:-11.42,yaw:Math.PI/2}],
  pickups:[
    ...supply('health',[[-17.9,-2.74],[-1,-12.68],[12.68,9],[22.5,-21.98],[-18.6,14.78],[.03,20.15]]),
    ...supply('ammo',[[4.31,-1.7],[-2.8,4.26],[19.25,.78],[16.02,12],[-14.99,-21.67],[-23.89,6.58]])
  ],
  spawn:[
    [-2.46,9.43,-.14],[-28,-26],[-16.2,-26.2],[-3.3,-25.1],[11.3,-26.1],[21.69,-25.9],[28.17,-22],
    [-27.64,-16.64],[-20,-16.6],[-13.08,-19],[-2.43,-14.65],[10.49,-15.9],[19.14,-13.15],[25.13,-14.54],
    [-28.43,-7.95],[-18.16,-5.63],[-12.68,-10.48],[-2.96,-6.8],[7.56,-3.43],[18.15,-7.17],[24.6,-8.61],
    [-27.16,.06],[-18.43,4.01],[-9.24,-3.47],[12.52,.62],[22.41,1.34],[28.65,4.56],
    [-27.19,12.94],[-22.1,7.35],[-13.52,13.55],[2.43,8.09],[13.69,11.38],[23.25,10.8],[28.56,14.26],
    [-28.47,24.45],[-19.64,25.9],[-8.37,19.43],[-1.95,25.89],[6.62,20.98],[13.31,17.27],[19.01,22.19],[27.49,26.35]
  ]
}

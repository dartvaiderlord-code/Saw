// Northern Gallery, a second configuration of the alpine station.
// Coordinates are metres along a wall, not unordered panel IDs. The ground
// floor is a pair of broad exhibition halls; behind the balcony a long salon
// looks down into the open atrium. Structural piers and short partitions
// guard the stairs. Exterior, roof and stair openings are shared with the pass.
const span=(a,b)=>[(a+b)/2,b-a,'span']
const timber=(a,b)=>[(a+b)/2,b-a,'wall']
export function gallerySlots(axis,a,b,q,y,sector,slots){
  const along=axis==='x',abs=Math.abs(q),side=q>0?1:-1
  const all=()=>[span(a,b)]
  const bay=(start,end)=>[span(a+start,b-end)]
  const level=Math.round(y/3.6)
  if(level<0){
    // The vintage vault and cold room share a single column-free barrel
    // hall. Two staggered steel screens in the south flank the pump pit.
    if(along){
      if(q===-4.1||q===10.88)return all()
      if(q===2.63)return [timber(-10.43,-7.85),span(-7.54,-2.59)]
      if(q===-.64&&a>4)return bay(.48,1.12)
      if(q===-16)return [span(-10,-6.86),timber(-6.37,-2.59),...slots.slice(2,3),span(3.13,9.18)]
      if(q===16)return [span(-9.57,-3.82),...slots.slice(1)]
    }else{
      if(q===2.12||q===-2.81)return bay(.87,.63)
      if(q===-2.47)return [slots[0],timber(-10,-6.26),span(-4.72,1.45),timber(2.67,7.28),span(8.05,14.77)]
      if(q===2.15)return [span(-15.39,-11.54),slots[1],span(-5.87,-1.52)]
      if(q===4.06)return [slots[0],timber(4.91,8.06),span(8.62,15.35)]
    }
  }else if(sector==='main'){
    if(along&&abs===13){
      // Retain one lockable door at each end of the stair gallery.
      if(side<0&&level!==1||side>0&&level===1)return [span(-9.22,-4.46),...slots.slice(2)]
      return [...slots.slice(0,2),span(4.46,9.22)]
    }
    if(along&&abs===9.5){
      if(level===2)return bay(.38,.47)
      return [span(-9.58,-4.53),span(4.57,9.58)]
    }
    if(!along&&abs===10){
      if(level===0&&side<0)return [slots[0],span(-3.48,2.33),slots.at(-1)]
      if(level===0&&side>0)return [span(-9.12,-3.76),...slots.slice(1)]
      if(level===1&&side<0)return [span(-9.07,-4.26),...slots.slice(1)]
      if(level===1&&side>0)return [slots[0],span(4.41,9.13)]
      if(level===2&&side<0)return [slots[0],slots[1],span(2.91,8.84)]
      if(level===2&&side>0)return [span(-8.87,-2.91),...slots.slice(1)]
    }
    if(level===0){
      // The northern lab opens over the whole width of the station core.
      // A split return at the dispatch desk shields the central landing.
      if(along&&abs<3.5){
        if(q===3.2)return [span(a,7.17),timber(7.55,9.68)]
        return all()
      }
      if(!along&&q===-2.06)return [span(-8.94,-4.23),timber(-3.73,-1.76),slots[2],span(2.1,8.82)]
      if(!along&&q===2.24)return [slots[0],timber(-6.17,-3.31),span(-2.31,4.37),slots.at(-1)]
      if(!along&&[1.64,-4.22,-.56,.38].includes(q))return all()
    }else if(level===1){
      // Open archives, main balcony and press studio into one deep hall.
      if(along&&[-1.98,-3.32,3.07,-5.62].includes(q))return all()
      if(!along&&[-3.34,.12,2.87].includes(q))return all()
      if(along&&q===3.54)return [span(a,-6.15),timber(-5.87,-3.27)]
    }else{
      if(along&&abs<4)return all()
      if(!along&&(abs===1.86||abs===2.38))return all()
    }
  }else if(sector==='east'||sector==='west'){
    if(along&&abs===17.5){
      if(level===0||level===2&&side<0)return [span(-9.2,-3.47),...slots.slice(2)]
      return [...slots.slice(0,2),span(3.56,9.36)]
    }
    if(!along){
      if(abs<2||q===-3.5||q===2.83)return all()
      if(abs===10&&((q<0)===(sector==='west')||level===1))
        return slots[0][0]<0?[span(-24.36,-17.97),slots[2]]:[slots[0],span(17.96,24.1)]
    }
  }else if(sector==='annex'){
    // Retain the visual baffle at both outside entrances.
    if(!along&&a===25.12&&q>0&&q<20)
      return level===2?all():q<10?bay(.61,1.23):bay(2.12,.67)
    if(along&&a>14&&level===1)return all()
  }else if(sector==='north'||sector==='south'){
    if(level===0){
      if(along&&abs===12&&slots.length)return bay(.26,.26)
      if(along&&abs<5)return q===4.36||q===-4.07?all():bay(.27,.93)
      if(!along&&q===16.72)return all()
      if(!along&&q===-13.5)return [span(-11.25,-5.35),...slots.slice(1,3),span(13.63,23.26)]
      if(!along&&q===13.5)return [span(-23.94,-13.85),slots[2],span(-3.22,3.65),slots[4],...slots.slice(5)]
    }else if(level===1){
      if(along&&[13.53,-5.39,-3.47].includes(q))return all()
      if(!along&&[-14.9,12.91].includes(q))return bay(.71,.65)
      if(!along&&q===14.58)return [slots[0],span(-4.68,1.01),slots[2],span(6.28,10.17)]
      if(along&&q===10.85)return [span(a,14.87),timber(15.18,16.96),slots[2]]
    }else{
      if(along&&[-3.26,20.89,5.68].includes(q))return all()
      if(!along&&[-15.02,-13.45,13.65].includes(q))return all()
      if(along&&q===13.06)return bay(.58,.64)
      if(along&&q===-7.56)return [span(a,15.2),timber(15.65,17.54),slots[2]]
    }
  }
  return slots
}

// New sight breaks are freestanding exhibits and furniture rather than
// barricadable dividers. Preserve clear landing space and vertical fire.
export const galleryCover=[
  [0,'sculpture',-9.98,-16.4,1.2,1.2,1.67,'concrete'],
  [0,'sculpture',9.48,12.56,1.2,1.2,1.47,'concrete'],
  [0,'sculpture',-14.42,0.63,1.2,1.2,1.57,'concrete'],
  [1,'sculpture',-0.82,12.86,2.4,1.4,1.67,'concrete'],
  [1,'sculpture',26.61,8.47,1.2,1.2,1.47,'concrete'],
  [2,'sculpture',3.67,-13.92,2.4,1.4,1.63,'concrete'],
  [2,'sculpture',-3.99,11.76,1.2,1.2,1.7,'concrete'],
  [2,'sculpture',10.34,-0.72,1.2,1.2,1.5,'concrete'],
  [-1,'barrel',-4.22,-3.54,0.85,0.85,1.16],
  [-1,'barrel',-3.92,-5.36,0.85,0.85,1.16],
  [-1,'wineRack',-3.53,-7.77,0.91,3.15,2.36],
  [-1,'boiler',16.78,-7.33,1.73,1.73,2.35,'metal'],
  [-1,'bench',12.35,-0.38,2.47,1.14,1.06,'metal'],
  [-1,'supply',-14.41,2.26,1.58,1.14,1.32,'metal'],
  [-1,'barrel',-20.41,2.08,0.85,0.85,1.16],
  [-1,'rack',-0.67,7.86,0.81,2.92,2.16,'metal'],
  [-1,'server',10.38,5.29,1.82,0.82,2.04,'metal'],
  [0,'snowmobile',1.33,17.15,3.17,1.23,1.24,'metal'],
  [0,'cart',-10.12,17.05,2.2,1.08,1.23,'metal'],
  [0,'cart',15.58,23.73,2.13,1.09,1.22,'metal'],
  [0,'supply',-15.67,12.26,1.68,1.49,1.11,'metal'],
  [0,'planter',12.11,17,1.55,2.87,0.83,'concrete'],
  [0,'cabinet',-4.17,-16.13,0.98,2.78,1.74,'metal'],
  [0,'crate',12.61,-14.89,1.67,1.2,1.36],
  [0,'crate',14.73,-14.43,1.67,1.24,0.86],
  [0,'snowmobile',15.4,-1.88,2.78,1.18,1.29,'metal'],
  [0,'server',3.24,-5,1.12,0.8,2.14,'metal'],
  [0,'supply',-5.15,-2.42,1.39,0.91,1.12,'metal'],
  [0,'supply',-3.42,6.21,1.25,1.82,1.22,'metal'],
  [0,'bench',6.27,-1.02,2.22,0.82,1.01,'metal'],
  [0,'cabinet',-13.88,-6.38,0.99,2.83,2.06,'metal'],
  [0,'snowmobile',28.69,8.42,2.73,1.14,1.23,'metal'],
  [1,'piano',-3.17,4.64,1.86,0.87,1.14],
  [1,'planter',7.2,2.07,2.41,0.96,0.77,'concrete'],
  [1,'sofa',-6.8,-1.85,2.61,0.79,1.02],
  [1,'rack',3.22,6.88,0.77,2.77,2.3],
  [1,'sofa',8.61,14.97,2.66,0.99,1.04],
  [1,'island',19.11,13.3,3.23,1.38,1.07],
  [1,'rack',14.82,-15.31,0.94,3.24,2.41],
  [1,'rack',21.83,-15.33,0.94,3.21,2.41],
  [1,'sofa',-5.11,-17.05,3.11,0.94,1.06],
  [1,'planter',-4.18,-15.27,1.61,1.22,1.08,'concrete'],
  [1,'table',-8.5,12.46,1.39,2.42,0.93],
  [1,'desk',21.37,-0.16,2,0.78,1.05],
  [1,'planter',29.76,10.44,1.86,2.04,0.97,'concrete'],
  [2,'rack',-3.48,-6.85,0.79,2.73,2.36],
  [2,'sofa',1.91,-9.13,2.52,0.97,1.01],
  [2,'rack',3.1,7.43,0.86,2.36,2.41],
  [2,'pool',-1.57,14.06,3.57,1.81,0.94],
  [2,'sofa',6.03,17.73,1.21,2.77,1.03],
  [2,'table',-13.73,17.4,4.12,1.69,1.01],
  [2,'planter',-6.53,11.25,1.78,1.08,0.86,'concrete'],
  [2,'rack',-3.19,-14.77,0.95,3.74,2.3],
  [2,'table',-10.08,-19.02,2.84,1.12,1.12],
  [2,'telescope',12.74,-15.82,2.17,2.1,1.63,'metal'],
  [2,'sofa',17.84,-14.66,2.35,0.96,1.04],
  [2,'planter',21.43,0.73,1.55,1.2,1.09,'concrete'],
  [2,'pool',27.68,9.42,3.41,1.84,0.98],
  [2,'telescope',-21.22,0.56,2.14,2.1,1.65,'metal'],
]

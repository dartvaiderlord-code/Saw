// Each location draws its own stock at match start. The extra 28% is the
// increase reported in the April 2019 Erangel loot pass, adapted to our
// smaller island. The category weights below belong to Breakwater.
import {weapons} from './balance.js'
export const stock={
  // Base rolls, chance of a gun, levels II and III, and weights in slot order.
  military:   {base:2.42,gun:.79,second:.55,third:.31,w:[0,18,8,17,2,25,2,7,15,6,0]},
  city:       {base:1.93,gun:.56,second:.44,third:.09,w:[2,21,3,3,9,18,7,28,5,0,4]},
  industrial: {base:1.74,gun:.53,second:.32,third:.11,w:[1,19,4,8,12,20,6,17,5,2,6]},
  village:    {base:1.39,gun:.44,second:.24,third:.03,w:[3,6,1,0,20,6,10,34,3,0,17]},
  farm:       {base:1.02,gun:.37,second:.13,third:.01,w:[6,4,2,0,19,4,12,17,8,0,28]}
}
export const gear={helmet:'Шлем',vest:'Бронежилет',pack:'Рюкзак',med:'Аптечка'}
export const calibers={'9mm':'9 мм','556':'5,56 мм','762':'7,62 мм','12g':'12 калибр','357':'.357','57':'5,7 мм','792':'7,92 мм',rocket:'Граната РПГ'}
const quantities={'9mm':24,'556':30,'762':30,'12g':10,'357':12,'57':50,'792':10,rocket:1}
export const mass={'9mm':.22,'556':.32,'762':.43,'12g':.72,'357':.51,'57':.21,'792':.73,rocket:21}
export const armorHP=[0,76,117,155],resistance=[0,.26,.39,.54]
const capability=[0,6,7,7,5,7,3,6,6,5,4]
const dist=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2
const key=(x,z)=>Math.floor(x/32)*4096+Math.floor(z/32)
function roll(w,rnd){
  let n=rnd()*w.reduce((a,b)=>a+b,0)
  for(let j=0;j<w.length;j++)if((n-=w[j])<0)return j
  return 0
}
function ammo(id){const cal=weapons[id].caliber;return {kind:'ammo',cal,qty:quantities[cal]}}
export function contents(biome,rnd=Math.random){
  const p=stock[biome]||stock.village
  const count=Math.max(1,Math.floor(p.base*1.28+rnd()))
  const items=[]
  if(rnd()<p.gun){
    const gun=roll(p.w,rnd)
    items.push({kind:'weapon',gun,loaded:weapons[gun].mag},ammo(gun))
  }
  while(items.length<count){
    const k=rnd(),level=rnd(),tier=level<p.third?3:level<p.third+p.second?2:1
    if(k<.27)items.push(ammo(roll(p.w,rnd)))
    else if(k<.47)items.push({kind:'med',qty:1})
    else items.push({kind:k<.64?'pack':k<.81?'vest':'helmet',tier,hp:armorHP[tier]})
  }
  return items
}
export function label(i){
  if(i.kind==='weapon')return weapons[i.gun].name
  if(i.kind==='ammo')return calibers[i.cal]+' × '+i.qty
  if(i.kind==='med')return gear.med+(i.qty>1?' × '+i.qty:'')
  return gear[i.kind]+' · ур. '+i.tier
}
export function load(bag){
  let used=bag.med*8
  for(const cal in bag.ammo)used+=bag.ammo[cal]*mass[cal]
  return used
}
export const capacity=bag=>[45,90,143,196][bag.pack]
const space=bag=>capacity(bag)-load(bag)
export const canUse=(a,i)=>i.kind==='weapon'?!a.bag.slots.includes(i.gun)&&(!i.gun||!(a.lost.ra||a.lost.la)):
  i.kind==='med'?space(a.bag)+1e-6>=8:i.kind==='ammo'?space(a.bag)+1e-6>=mass[i.cal]:
  a.bag[i.kind]<i.tier||(i.kind!=='pack'&&a.bag[i.kind]===i.tier&&a.bag[i.kind+'HP']<i.hp)
function priority(a,item){
  if(!canUse(a,item))return 0
  const b=a.bag
  switch(item.kind){
    case 'weapon':{
      const bonus=b.slots.length<3?6:0
      const best=b.slots.length<3?0:Math.min(capability[b.slots[1]],capability[b.slots[2]])
      return Math.max(0,capability[item.gun]-best+bonus)
    }
    case 'ammo':return b.slots.some(i=>weapons[i].caliber===item.cal)&&(b.ammo[item.cal]||0)<quantities[item.cal]*3?2:0
    case 'med':return b.med<3?3:0
    default:return 4+item.tier
  }
}
export class Loot{
  constructor(g){
    this.g=g;this.items=[];this.cells=new Map()
    for(const a of g.actors){
      a.bag={slots:[0],med:0,pack:0,vest:0,helmet:0,vestHP:0,helmetHP:0,ammo:{}}
      a.reserve=0;a.healing=null;a.lootAt=0
      for(let j=0;j<a.mags.length;j++)Object.assign(a.mags[j],{ammo:j===0?weapons[0].mag:0,reserve:0})
      a.ammo=weapons[0].mag
    }
    for(const p of g.map.lootSpots)this.spawn(p,contents(p.biome),p.biome)
  }
  spawn(p,items,biome='drop'){
    if(!items.length)return
    const pile={id:this.items.length,x:p.x,z:p.z,y:p.y??this.g.map.ground(p.x,p.z),items,biome}
    this.items.push(pile)
    const id=key(p.x,p.z)
    if(!this.cells.has(id))this.cells.set(id,[])
    this.cells.get(id).push(pile)
    return pile
  }
  around(a,r){
    const result=[]
    const left=Math.floor((a.x-r)/32),right=Math.floor((a.x+r)/32)
    const lo=Math.floor((a.z-r)/32),hi=Math.floor((a.z+r)/32)
    for(let x=left;x<=right;x++)for(let z=lo;z<=hi;z++){
      const cell=this.cells.get(x*4096+z)
      if(cell)for(const pile of cell)if(pile.items.length&&dist(a,pile)<=r*r)result.push(pile)
    }
    return result
  }
  near(a=this.g.player){
    if(!a.alive||a.vehicle||a.flight||a.vault)return []
    return this.around(a,3.05).filter(p=>Math.abs(p.y-a.y)<1.8&&!this.g.wall({x:a.x,y:a.y+1.1,z:a.z},{x:p.x,y:p.y+.36,z:p.z},1))
      .sort((p,q)=>dist(p,a)-dist(q,a))
  }
  target(a,r=65){
    let best=null,score=-1
    for(const p of this.around(a,r)){
      let value=0
      for(const i of p.items)value=Math.max(value,priority(a,i))
      if(!value)continue
      const s=value/(13+Math.sqrt(dist(a,p)))
      if(s>score){score=s;best=p}
    }
    return best
  }
  sync(a){
    const cal=weapons[a.weapon].caliber
    a.bag.ammo[cal]=a.reserve
    a.mags[a.weapon].ammo=a.ammo
  }
  refresh(a){a.reserve=a.bag.ammo[weapons[a.weapon].caliber]||0}
  reduce(a,zone,damage){
    const k=zone==='head'?'helmet':zone==='body'?'vest':null,b=a.bag
    if(!k||!b?.[k])return damage
    const block=Math.min(b[k+'HP'],Math.round(resistance[b[k]]*damage))
    b[k+'HP']=Math.max(0,b[k+'HP']-Math.ceil(damage*.76))
    if(!b[k+'HP'])b[k]=0
    return Math.max(1,damage-block)
  }
  heal(a=this.g.player){
    if(!a.alive||a.vehicle||a.flight||a.vault||a.healing||a.hp>=100||!a.bag.med||a.reload)return false
    a.healing=3
    return true
  }
  tick(a,dt){
    if(a.healing){
      a.healing-=dt
      if(a.healing<=0){
        a.healing=null
        if(a.bag.med){
          const amount=Math.min(60,100-a.hp)
          a.bag.med--;a.hp+=amount
          this.g.emit('pickup',a,undefined,{item:'health',amount})
        }
      }
    }
    if(a.id===0||a.vehicle||a.flight||a.lootAt>this.g.elapsed)return
    a.lootAt=this.g.elapsed+.25+Math.random()*.11
    if(a.hp<61&&!a.target&&a.bag.med)this.heal(a)
    for(const p of this.near(a)){
      for(const i of [...p.items])if(priority(a,i)>0)this.take(a,p,i)
    }
    if(!a.ammo&&!a.reserve){
      const slot=a.bag.slots.find(i=>a.mags[i].ammo>0&&i!==a.weapon)
      if(slot!==undefined)this.g.select(slot,a)
    }
  }
  take(a,p,i,limit=Infinity){
    if(limit!==Infinity&&(!Number.isSafeInteger(limit)||limit<1))return false
    if(!i||!p.items.includes(i)||!canUse(a,i)||!a.alive||a.vehicle||a.flight||a.vault)return false
    const bag=a.bag,key=i.kind,bot=a.id!==0
    this.sync(a)
    let amount=1,replace=null
    if(key==='weapon'){
      if(bag.slots.length===3){
        const slot=bot?(capability[bag.slots[1]]<=capability[bag.slots[2]]?1:2):Math.max(1,bag.slots.indexOf(a.weapon))
        const gun=bag.slots[slot]
        replace={kind:'weapon',gun,loaded:a.mags[gun].ammo}
        bag.slots[slot]=i.gun
      }else bag.slots.push(i.gun)
      a.mags[i.gun].ammo=i.loaded
      if(!bot||!bag.slots.includes(a.weapon)||capability[i.gun]>capability[a.weapon])this.g.select(i.gun,a)
    }else if(key==='ammo'||key==='med'){
      const cost=key==='med'?8:mass[i.cal]
      amount=Math.min(i.qty,limit,Math.floor((space(bag)+.0001)/cost))
      if(!amount)return false
      if(key==='med')bag.med+=amount
      else bag.ammo[i.cal]=(bag.ammo[i.cal]||0)+amount
      i.qty-=amount
    }else{
      if(bag[key])replace={kind:key,tier:bag[key],hp:bag[key+'HP']}
      bag[key]=i.tier
      if(key!=='pack')bag[key+'HP']=i.hp
    }
    this.refresh(a)
    if(!i.qty)p.items.splice(p.items.indexOf(i),1)
    if(replace)p.items.push(replace)
    this.g.emit('pickup',a,undefined,{item:key,amount,label:label({...i,qty:amount})})
    return true
  }
  pickup(a=this.g.player){
    let n=0
    for(const p of this.near(a)){
      const items=[...p.items]
      items.sort((i,j)=>(i.kind==='pack'?-1:j.kind==='pack'?1:0))
      for(const i of items){
        if(i.kind==='weapon'&&n&&a.bag.slots.length===3)continue
        if(i.kind==='ammo'&&!a.bag.slots.some(id=>weapons[id].caliber===i.cal))continue
        if(this.take(a,p,i))n++
      }
      if(n)return n
    }
    return n
  }
  // Manual transfer in the backpack. Unlike quick pickup it never displaces a gun.
  collect(a=this.g.player){
    if(!a.alive||a.flight||a.vehicle||a.vault)return 0
    const entries=this.near(a).flatMap(p=>p.items.map(i=>({p,i})))
    const order={pack:0,vest:1,helmet:2,weapon:3,med:4,ammo:5}
    entries.sort((s,t)=>order[s.i.kind]-order[t.i.kind]||
      (t.i.tier||0)-(s.i.tier||0)||(t.i.hp||0)-(s.i.hp||0))
    let n=0
    for(const {p,i} of entries){
      if(i.kind==='weapon'&&a.bag.slots.length>=3)continue
      if(i.kind==='ammo'&&!a.bag.slots.some(g=>weapons[g].caliber===i.cal))continue
      if(this.take(a,p,i))n++
    }
    return n
  }
  // Leave the gun where it was. Only transfer rounds that fit.
  strip(a,p,i){
    if(!i||i.kind!=='weapon'||!i.loaded||!p.items.includes(i)||!this.near(a).includes(p))return 0
    this.sync(a)
    const cal=weapons[i.gun].caliber,qty=Math.min(i.loaded,Math.floor((space(a.bag)+1e-6)/mass[cal]))
    if(qty<1)return 0
    i.loaded-=qty
    a.bag.ammo[cal]=(a.bag.ammo[cal]||0)+qty
    this.refresh(a)
    this.g.emit('pickup',a,undefined,{item:'ammo',amount:qty,label:label({kind:'ammo',cal,qty})})
    return qty
  }
  swap(a=this.g.player){
    if(!a.alive||a.flight||a.vehicle||a.vault||a.bag.slots.length!==3)return false
    const slots=a.bag.slots,previous=slots[1]
    slots[1]=slots[2];slots[2]=previous
    return true
  }
  discard(a,what,count){
    if(count!==undefined&&(!Number.isSafeInteger(count)||count<1))return false
    const b=a.bag
    if(!a.alive||a.flight||a.vehicle||a.vault||a.healing)return false
    this.sync(a)
    let item
    if(what==='med'&&b.med){
      const qty=Math.min(b.med,count??1)
      item={kind:'med',qty};b.med-=qty
    }else if(['pack','vest','helmet'].includes(what)&&b[what]){
      if(what==='pack'&&load(b)>capacity({pack:0})+1e-6)return false
      item={kind:what,tier:b[what],hp:b[what+'HP']}
      b[what]=0
      if(what!=='pack')b[what+'HP']=0
    }else if(what.startsWith('gun')){
      const gun=+what.slice(3)
      if(!gun||!b.slots.includes(gun))return false
      item={kind:'weapon',gun,loaded:a.mags[gun].ammo}
      if(a.weapon===gun)this.g.select(0,a)
      b.slots.splice(b.slots.indexOf(gun),1)
      a.mags[gun].ammo=0
    }else if(b.ammo[what]){
      const qty=Math.min(b.ammo[what],count??quantities[what])
      b.ammo[what]-=qty;item={kind:'ammo',cal:what,qty}
      this.refresh(a)
    }
    if(!item)return false
    this.spawn(a,[item])
    return true
  }
  drop(a){
    if(!a.bag||a.bag.dropped)return
    a.bag.dropped=true;this.sync(a)
    const b=a.bag,items=[]
    for(const gun of b.slots)items.push({kind:'weapon',gun,loaded:a.mags[gun].ammo})
    for(const [cal,qty] of Object.entries(b.ammo))if(qty)items.push({kind:'ammo',cal,qty})
    for(const kind of ['pack','vest','helmet'])if(b[kind])items.push({kind,tier:b[kind],hp:b[kind+'HP']})
    if(b.med)items.push({kind:'med',qty:b.med})
    this.spawn({...a,y:this.g.ground(a.x,a.z,a.y+.2)},items,'cache')
  }
}

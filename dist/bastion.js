// Белый перевал, an independent alpine radio station. Metres, +Z faces the gondola.
// Destruction uses a 2D lattice in the plane of each destructible surface.
// Intact rectangles are coalesced into ordinary AABBs, so visual openings,
// ballistics, vertical support, AI and player collision all use the same cuts.
import {lighthouseSites,buildLighthouse} from './lighthouse.js'
import {weapons} from './balance.js'
import {gallerySlots,galleryCover} from './gallery.js'
import {Spatial} from './spatial.js'
import {addCellar} from './cellar.js'
import {terraces,footprints,wings,inWing,ridge} from './terraces.js'
const H=3.6, roof=3*H, gap=.14, slab=.24, clear=H-slab, wall=.24
const box=(kind,x,z,w,d,low,h,mat='concrete')=>({kind,x,z,w,d,low,h,mat})
const limits=(a,n)=>Math.max(0,Math.min(n-1,a|0))
const coords=(p,pt)=>[
  ((p.axis==='x'?(pt.z-p.z)/p.d:(pt.x-p.x)/p.w)+.5)*p.cols,
  (p.axis==='y'?((pt.z-p.z)/p.d+.5):(pt.y-p.low)/(p.h-p.low))*p.rows
]
function faces(p){
  const {axis,x,z,w,d,low,h,cols,rows,cells}=p
  const covered=cells.slice(),boxes=[]
  const left=x-w/2,back=z-d/2
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    if(!covered[j*cols+i])continue
    let u=i+1,v=j+1
    while(u<cols&&covered[j*cols+u])u++
    down:while(v<rows){
      for(let k=i;k<u;k++)if(!covered[v*cols+k])break down
      v++
    }
    for(let r=j;r<v;r++)covered.fill(0,r*cols+i,r*cols+u)
    const X=axis==='x'?x:left+w*(i+u)*.5/cols
    const Z=axis==='z'?z:axis==='x'?back+d*(i+u)*.5/cols:back+d*(j+v)*.5/rows
    const W=axis==='x'?w:w*(u-i)/cols
    const D=axis==='z'?d:axis==='x'?d*(u-i)/cols:d*(v-j)/rows
    const bottom=axis==='y'||!j?low:low+(h-low)*j/rows
    const top=axis==='y'||v===rows?h:low+(h-low)*v/rows
    boxes.push({...box('panel',X,Z,W,D,bottom,top,p.reinforced?'metal':'wood'),panel:p,sector:p.sector})
  }
  return boxes
}

export function reindex(g){
  const m=g.map
  g.rects=m.blocks.map(b=>({
    x0:b.x-b.w/2,x1:b.x+b.w/2,z0:b.z-b.d/2,z1:b.z+b.d/2,low:b.low,h:b.h,kind:b.kind,mat:b.mat,panel:b.panel
  }))
  g.ceilings=[]
  g.surfaces=g.rects
  g.spatial=new Spatial(m,g.rects)
}
function commit(g,p){
  const m=g.map
  p.changed++
  p.lastRevision=m.lastPanelChange=++m.revision
  const kept=m.blocks.filter(b=>b.panel!==p)
  m.blocks.splice(0,m.blocks.length,...kept,...faces(p))
  reindex(g)
  return true
}
// The host sends a compact cell mask and armour flag for each changed
// panel. Rebuild the collision mesh in one pass after receiving a snapshot.
// Panel IDs are array positions, including the initially empty doors.
export function syncPanels(g,dirtySet=null){
  if(dirtySet?.size===0)return
  const m=g.map
  const blocks=m.blocks.filter(b=>!b.panel||dirtySet&&!dirtySet.has(b.panel.id))
  for(const p of m.panels){
    if(dirtySet&&!dirtySet.has(p.id))continue
    p.changed++
    p.lastRevision=m.revision+1
    p.removed=0
    for(const cell of p.cells)if(!cell)p.removed++
    blocks.push(...faces(p))
  }
  m.blocks.splice(0,m.blocks.length,...blocks)
  m.lastPanelChange=++m.revision
  reindex(g)
}
const slatted=p=>p.kind==='window'||p.kind==='door'
function canBarricade(g,door){
  const p=door?.panel||door
  if(!p||g.map.panels[p.id]!==p||!slatted(p)||!p.removed)return false
  if(g.devices?.some(d=>d.panel===p))return false
  return !g.actors?.some(a=>a.alive&&a.y<p.h&&a.y+1.79>p.low&&
    Math.abs(a.x-p.x)<p.w/2+.32&&Math.abs(a.z-p.z)<p.d/2+.32)
}
function barricade(g,door){
  const p=door?.panel||door
  if(!canBarricade(g,p))return false
  p.cells.fill(1);p.removed=0
  return commit(g,p)
}
function nearBarricade(g,a){
  const o={x:a.x,y:a.y+(a.eyeHeight||1.6),z:a.z}
  const ux=-Math.sin(a.yaw),uz=-Math.cos(a.yaw)
  let best=null,priority=Infinity
  for(const p of g.map.panels){
    if(!slatted(p)||!p.removed||Math.abs(p.low-gap-a.y)>.33)continue
    const dx=p.x-a.x,dz=p.z-a.z,range=Math.hypot(dx,dz)
    const dot=(dx*ux+dz*uz)/(range||1)
    if(range>2.4||dot<.21||!canBarricade(g,p))continue
    const hit=g.spatial.cast(o,dx,p.y-o.y,dz,.99)
    if(hit&&hit.box?.panel!==p)continue
    const score=range+1.6*(1-dot)
    if(score<priority){best=p;priority=score}
  }
  return best
}
// Keep only lattice components connected to a load-bearing outer edge.
// Without this step an isolated patch would float in a doorway after a
// ring of shots and would still stop bullets and support players.
function detach(p){
  const {cells,cols:w,rows:h}=p
  if(slatted(p)||p.removed<4||p.removed===cells.length)return
  const queue=new Uint16Array(cells.length),seen=new Uint8Array(cells.length)
  let end=0
  function touch(i){
    if(cells[i]&&!seen[i]){seen[i]=1;queue[end++]=i}
  }
  for(let i=0;i<w;i++){touch(i);touch(cells.length-w+i)}
  for(let j=1;j<h-1;j++){touch(j*w);touch(j*w+w-1)}
  for(let n=0;n<end;n++){
    const i=queue[n]
    if(i%w!==0)touch(i-1)
    if(i%w!==w-1)touch(i+1)
    touch(i-w);touch(i+w)
  }
  for(let k=0;k<cells.length;k++)if(cells[k]&&!seen[k]){cells[k]=0;p.removed++}
}
function canReinforce(p){
  return !!p&&!p.reinforced&&(p.kind==='wall'&&2*p.removed<=p.cells.length||p.kind==='hatch'&&!p.removed)
}
function reinforce(g,p){
  if(!canReinforce(p))return false
  p.reinforced=true
  p.cells.fill(1);p.removed=0
  return commit(g,p)
}
function cut(g,p,shape){
  const count=p.removed
  for(let j=0;j<p.rows;j++)for(let i=0;i<p.cols;i++){
    const k=j*p.cols+i
    if(p.cells[k]&&shape(i,j,k)){p.cells[k]=0;p.removed++}
  }
  if(count===p.removed)return false
  detach(p)
  return commit(g,p)
}
function breach(g,p,point,hard=false){
  if(!p||p.reinforced&&!hard)return false
  const [u,v]=coords(p,point||p)
  const width=p.axis==='x'?p.d:p.w
  const center=Math.max(1.1,Math.min(width-1.1,u*width/p.cols))
  return cut(g,p,(i,j,k)=>{
    if(p.kind==='hatch'||slatted(p))return true
    const ragged=((k*391+p.id*73)%17)*.014
    if(p.axis==='y')return Math.hypot((i+.5-u)*width/p.cols,(j+.5-v)*p.d/p.rows)<=1.38+ragged
    // Start at ground level even if the charge was placed at eye height.
    const dx=Math.abs((i+.5)*width/p.cols-center),y=(j+.5)*(p.h-p.low)/p.rows
    return Math.hypot(dx,Math.max(0,y-1.56))<1.09+ragged
  })
}
function damage(g,b,point,weapon){
  const p=b?.panel
  if(!p||p.reinforced)return false
  // When a ray grazes an old cut, resolve the impact on the remaining
  // piece. Otherwise repeated hits can keep removing the same empty cell.
  const inset=(n,min,max)=>Math.min(max-1e-6,Math.max(min+1e-6,n))
  const spot=p.removed&&b.x0!=null?{
    x:inset(point.x,b.x0,b.x1),y:inset(point.y,b.low,b.h),z:inset(point.z,b.z0,b.z1)
  }:point
  const [u,v]=coords(p,spot),x=limits(u,p.cols),y=limits(v,p.rows)
  // Ordinary bullets make sight lines. Each shotgun pellet pulls out a
  // neighbouring splinter, so a group of shots can cut an entry hole.
  const r=weapons[weapon]?.pellets?1.85:weapon===2||weapon===8?1.1:0
  // Window planks have short spans. Cutting three distinct rows splits
  // their braces. Framed hatches need a denser grouping, while structural
  // floors stay intact everywhere outside the holes themselves.
  if(slatted(p)){
    const collapse=p.removed>=2*p.cols&&p.cells[y*p.cols+x]
    return cut(g,p,(i,j)=>collapse||y===j)
  }
  const fail=p.kind==='hatch'&&p.removed>=20
  // Give clustered impacts a chipped edge. A first handgun impact still
  // penetrates precisely one selected cell; a gouged border flakes away.
  return cut(g,p,(i,j,k)=>{
    const d2=(i-x)**2+(j-y)**2
    if(fail||d2<=r*r)return true
    if(!r||d2>(r+.85)**2)return false
    return ((k*103+x*29+y*11+p.id*37)%19)<4
  })
}

// The glazed east wing projects into the yard. The old northwest corner is set back.
function inside(x,z,margin=0,y=0){
  if(inWing(x,z,margin,y))return true
  return Math.abs(z)<=20-margin&&x>=-25+margin&&x<=34-margin&&!(x<-12+margin&&z<-13.5+margin)&&!(x>25-margin&&z<-4+margin)
}
export const siteNames=['Серверная','Рубка','Библиотека','Мастерская','Экспедиция','Диспетчерская','Склад','Архив','Аппаратная','Релейная','Редакция','Гостиная','Кабинет','Зимний сад','Спальня',
  'Вестибюль','Приёмная','Студия','Галерея','Балкон · запад','Балкон · восток',
  'Винотека','Холодильная','Котельный зал','Насосная','Ремзона','Резерв','Электрощитовая']
export function sitesFor(variant){return variant===2?lighthouseSites:siteNames}
export function createBastion(variant=0){
  variant=variant===1||variant===2?variant:0
  const sites=[
    {x:6.3,z:-6,y:0,r:2.1,name:'Серверная',defend:[[6.3,-6,0],[4.2,-7.8,0],[8.5,-4.3,0],[0,-5.5,0],[6.3,-6,H]]},
    {x:-6.3,z:6,y:H,r:2.1,name:'Рубка',defend:[[-6.3,6,H],[-4.2,7.8,H],[-8.5,4.3,H],[1.47,5.5,H],[-6.3,6,0]]},
    {x:6.3,z:6,y:2*H,r:2.1,name:'Библиотека',defend:[[6.3,6,2*H],[4.5,6.8,2*H],[7.9,4.3,2*H],[.2,7.88,2*H],[6.3,6,H]]}
  ]
  const spawnZones=[
    {name:'Канатка',yaw:0,spawn:[[0,38,0],[-2.4,39,0],[2.4,39,0],[-5,38,0],[5,38,0]]},
    {name:'Северный склон',yaw:-3.09,spawn:[[-19,-38,0],[-22,-40,0],[-16,-40,0],[-24,-38,0],[-14,-38,0]]},
    {name:'Серпантин',yaw:1.77,spawn:[[42,-12,0],[43,-14,0],[43,-10,0],[42,-16,0],[42,-8,0]]}
  ]
  const m={variant,spans:[],title:variant?'Северная галерея':'Белый перевал',width:96,depth:86,gap,roof,levels:3,blocks:[],doors:[],archways:[],panels:[],ropes:[],rooms:[],stairs:[],
    openings:[{x:0,z:.93,y:2*H,w:7.8,d:8.4}],
    footprint:footprints[0],footprints,wings,
    spawnZones,spawn:spawnZones[0].spawn,defend:sites[0].defend,
    site:sites[0],sites,revision:0,breach,reinforce,canReinforce,damage,inside,canBarricade,barricade,nearBarricade}
  let sector='main'
  function solid(...args){m.blocks.push({...box(...args),sector})}
  function panel(kind,axis,x,z,w,d,low,h){
    const slats=kind==='window'||kind==='door'
    // 13 cm gypsum / wooden deck cells, while thicker doorway battens
    // separate as complete horizontal boards under weapon fire.
    const pitch=slats?.19:.13
    // Keep the middle of a deck inside a cell rather than on a grid seam.
    const count=size=>Math.max(2,Math.round(size/pitch))|(axis==='y'?1:0)
    const cols=count(axis==='x'?d:w),rows=count(axis==='y'?d:h-low)
    const p={kind,axis,x,z,w,d,low,h,sector,y:(low+h)/2,cols,rows,cells:new Uint8Array(cols*rows).fill(1),
      id:m.panels.length,removed:0,changed:0,reinforced:false}
    // The station is closed at deployment. Passageways shared by two
    // interior sectors remain open until a defender boards them up.
    const dx=axis==='x'?.3:0,dz=axis==='z'?.3:0
    p.exterior=axis!=='y'&&m.inside(x-dx,z-dz,0,low)!==m.inside(x+dx,z+dz,0,low)
    if(kind==='door'&&!p.exterior){p.cells.fill(0);p.removed=p.cells.length}
    m.panels.push(p)
    m.blocks.push(...faces(p))
    return p
  }
  // Wall intervals are defined in the horizontal axis perpendicular to
  // their normal. Slots carry no gaps at their joints, even after a breach.
  function partition(axis,a,b,q,y,slots=[]){
    if(variant===1)slots=gallerySlots(axis,a,b,q,y,sector,slots)
    const along=axis==='x'
    const region=(u,v,t)=>along?[q,(u+v)/2,t,v-u]:[(u+v)/2,q,v-u,t]
    let at=a
    function close(to){
      if(to-at>.00001)solid('wall',...region(at,to,wall),y,y+clear)
    }
    for(const [s,len,kind] of slots){
      const l=s-len/2,r=s+len/2
      if(l<at-.0001||r>b+.0001)throw new Error('Invalid slot '+[axis,q,l,r,a,b])
      close(l);at=r
      if(kind==='span'){
        const [x,z,w,d]=region(l,r,wall)
        const opening={x,z,w,d,y,axis,graphOnly:true}
        m.spans.push(opening)
        m.archways.push(opening)
        continue
      }
      if(kind==='open'){
        const [x,z,w,d]=region(l,r,wall)
        m.archways.push({x,z,w,d,y,axis})
        continue
      }
      const top=y+(kind==='wall'?clear:2.57)
      if(top<y+clear)solid('wall',...region(l,r,wall),top,y+clear)
      if(kind==='door'){
        const [x,z,w,d]=region(l,r,wall)
        const p=panel(kind,axis,...region(l,r,.15),y+gap,top)
        m.doors.push({x,z,y,w,d,axis,panel:p,sector,exterior:p.exterior})
      }else{
        const p=panel(kind,axis,...region(l,r,.17),kind==='window'?y+gap:y,top)
        if(kind==='window'){
          const nx=along?Math.sign(q):0,nz=along?0:Math.sign(q)
          if(y===H)m.ropes.push({x:p.x+nx*.85,y:0,z:p.z+nz*.85,nx,nz,panel:p,panels:[p],top:roof})
          else m.ropes.find(r=>r.panel.x===p.x&&r.panel.z===p.z).panels.push(p)
        }
      }
    }
    close(b)
  }
  // Subdivide the slab around stairs and removable decking. Only the gaps
  // in the staircase span remain open on a fresh round.
  function storey(top,holes,xmin=-13.12,xmax=13.12,zmin=-10.12,zmax=10.12){
    const X=[...new Set([xmin,xmax,...holes.flatMap(([x,z,w])=>[x-w/2,x+w/2])])].sort((a,b)=>a-b)
    for(let i=1;i<X.length;i++){
      const x=(X[i-1]+X[i])/2,w=X[i]-X[i-1]
      let z0=zmin
      for(const [px,pz,pw,d] of holes.filter(([px,pz,pw])=>Math.abs(x-px)<pw/2).sort((a,b)=>a[1]-b[1])){
        const z1=pz-d/2
        if(z1-z0>.0001)solid('floor',x,(z0+z1)/2,w,z1-z0,top-slab,top)
        z0=pz+d/2
      }
      solid('floor',x,(z0+zmax)/2,w,zmax-z0,top-slab,top)
    }
    for(const [x,z,w,d,kind] of holes)if(kind)panel(kind,'y',x,z,w,d,top-slab,top)
  }
  if(variant===2)return buildLighthouse(m,solid,partition,storey)
  // Roof entries are offset from the objectives and serve the outer rooms.
  for(const top of [H,2*H,roof]){
    const gaps=[]
    if(top<roof){
      gaps.push([6.3,-6,4.2,4.42,'floor'],[-6.58,6,3.58,4.14,'floor'],
        [6.61,6,3.65,4.4,'floor'],[-6.3,-6,4,4.18,'floor'],[0,-6,3.62,4.53,'floor'])
      if(top===H)gaps.push([0,0,2.04,2.04,'hatch'],[-.26,6.32,3.44,4.21,'floor'],
        [-3.13,.31,3.08,2.66,'floor'])
      else gaps.push([.21,7.39,3.46,3.22,'floor'],[-7.33,.3,2.56,2.83,'floor'],[7.92,-.21,2.28,3.06,'floor'])
      for(const a of m.openings)if(a.y===top)gaps.push([a.x,a.z,a.w,a.d])
      for(const dir of [-1,1]){
        const x=(top===H?11.25:15.25)*dir,z=top===H?(dir===1?.72:-.36):(dir===1?-.36:1.08),up=top===H?dir:1
        gaps.push([x,z,3.16,7.2],[dir*21,dir*5.4,3.81,4.59,'floor'],
          [dir*21,-dir*5.4,2,2,'hatch'],[dir*8,16.8*dir,2.28,2.15,'hatch'])
        m.stairs.push({x,z,y:top-H,w:3.1,d:7.2,dir:up,high:top})
        for(let i=1;i<=20;i++)solid('step',x,z+up*(-3.6+.36*(i-.5)),3.1,.36,top-H,i===20?top:top-H+i*.18)
      }
    }else for(const s of [-1,1]){
      gaps.push([0,16.5*s,2.04,2.04,'hatch'])
      for(const x of [-21,21])gaps.push([x,s*6,2.04,2.04,'hatch'])
    }
    storey(top,gaps.filter(g=>g[1]>-13.5),-25.12,25.12,-13.5,20.12)
    storey(top,gaps.filter(g=>g[1]<-13.5),-12.12,25.12,-20.12,-13.5)
    storey(top,[[29.4,3.2,2.06,2.06,'hatch']],25.12,34.12,-4.12,20.12)
  }
  const props=(y,k,x,z,w,d,h,mat='wood')=>solid(k,x,z,w,d,y,y+h,mat)
  const room=(name,x,z,y,w,d)=>m.rooms.push({x,z,y,w,d,name,sector})
  for(const y of [0,H,2*H]){
    const level=Math.round(y/H)
    const north=[-2.06,-2.55,-1.86][level],south=[2.24,1.84,2.38][level]
    const core=(s)=>s<0?[[-3.17,3.01],[-2.94,3.35],[-3.26,3.1]][level]:[[-3.14,3.2],[-3.32,3.07],[-3.06,3.31]][level]
    sector='main'
    for(const s of [-1,1]){
      const middle=level===1&&s>0?[]:[[0,3.18,s<0||level===2?'wall':'door']]
      partition('z',-13.12,13.12,10*s,y,[[-6.25,4.4,'wall'],...middle,[6.25,4.4,'wall']])
      partition('x',-9.88,9.88,13*s,y,[[-8.48,2.17,'wall'],[-6,2.32,'door'],[6,2.32,'door'],[8.48,2.17,'wall']])
      if(level===2){
        // Two stepped bays turn the concourse into a cross-shaped salon.
        const a=s===1?-3.08:-1.4,b=s===1?1.8:3.62
        partition('x',-9.88,a-.12,9.5*s,y,[[-6,2.1,'door']])
        partition('x',b+.12,9.88,9.5*s,y,[[6,2.1,'door']])
        partition('x',a+.12,b-.12,s*11.34,y)
        for(const z of [a,b])partition('z',s>0?9.38:-11.46,s>0?11.46:-9.38,z,y)
      }else partition('x',-9.88,9.88,9.5*s,y,[[-6,2.1,'door'],[6,2.1,'door']])
      const inner=s<0?north:south
      if(level===1){
        // The second floor opens toward the atrium, with L-shaped
        // partitions shielding the recording suites from across the hall.
        for(const x of [-6.25,0,6.25])m.archways.push({x,z:inner,w:4,d:wall,axis:'z',y,graphOnly:true})
        if(s<0){
          partition('x',-9.88,-7.78,-4.34,y)
          partition('z',-4.46,-1.86,-7.66,y,[[ -3.17,2.29,'wall']])
          partition('x',-7.54,-3.46,-1.98,y,[[-5.5,3.49,'wall']])
          partition('z',-6.22,-1.86,-3.34,y,[[-4.14,3.74,'wall']])
          partition('x',-9.88,-3.02,3.54,y,[[-6.02,4.7,'wall']])
          partition('z',3.42,6.53,-2.9,y,[[5.04,2.51,'wall']])
        }else{
          partition('x',2.87,9.88,-3.32,y,[[6.17,4.72,'wall']])
          partition('z',-6.65,-3.2,2.75,y,[[-4.97,2.87,'wall']])
          partition('x',2.99,9.88,3.07,y,[[6.24,4.76,'wall']])
          partition('z',2.95,6.12,2.87,y,[[4.54,2.73,'wall']])
          props(y,'hearth',0,9.47,3.84,.714,3.36,'concrete')
        }
        continue
      }
      if(level===2){
        // The upper gallery wraps around an uninterrupted two-storey void.
        for(const q of [-1,1]){
          const boundary=core(s)[q===1?1:0]
          if(s<0)partition('x',-9.88,-6.8,boundary,y,[[-8.28,2.71,'wall']])
          else partition('x',7.31,9.88,boundary,y,[[8.61,2.23,'wall']])
          const link=(axis,x,z)=>m.archways.push({axis,x,z,w:1.7,d:1.7,y,graphOnly:true})
          link('x',boundary,s<0?-5.23:6.34)
          link('z',q*6.33,inner)
          if(q===1){
            partition('z',4.48,9.38,inner,y,[[6.03,2.6,s<0?'door':'open']])
          }else partition('z',-9.38,-4.48,inner,y,[[-6.03,2.6,s<0?'open':'door']])
        }
        continue
      }
      const bridge=s===1
      partition('z',-9.38,9.38,inner,y,[[-7.78,2,bridge?'door':'wall'],[-4.9,2.65,'wall'],[0,2.1,'door'],[4.9,2.65,'wall'],[7.78,2,'door']])
      for(const q of core(s)){
        const lo=s===1?inner+.12:-9.88,hi=s===1?9.88:inner-.12
        const cuts=[[s*6,4.4,'wall']]
        if(!bridge&&q<0)cuts.push([s*9.02,1.54,'door'])
        partition('x',lo,hi,q,y,cuts.sort((a,b)=>a[0]-b[0]))
      }
    }
    const labels=[
      ['Мастерская','Экспедиция','Серверная','Диспетчерская','Приёмная','Склад','Вестибюль'],
      ['Архив','Студия','Релейная','Рубка','Галерея','Редакция','Мостик'],
      ['Гостиная','Кабинет','Зимний сад','Спальня','Каминный балкон','Библиотека']
    ][level]
    let n=0
    for(const s of [-1,1]){
      const edges=[-9.5,...core(s),9.5],inner=s<0?north:south
      for(let i=1;i<4;i++)room(labels[n++],(edges[i]+edges[i-1])/2,(inner+10*s)/2,y,edges[i]-edges[i-1],10-Math.abs(inner))
    }
    if(level===2){
      const a=m.openings[0]
      for(const s of [-1,1]){
        room(s<0?'Балкон · запад':'Балкон · восток',s*6.7,(north+south)/2,y,5.6,south-north)
        props(y,'balustrade',s*(a.w/2+.08),a.z,.16,a.d,1.05,'wood')
        props(y,'balustrade',0,a.z+s*(a.d/2+.08),a.w+.32,.16,1.05,'wood')
      }
    }else room(level===1?'Атриум':labels[6],0,(north+south)/2,y,19,south-north)
    for(const s of [-1,1]){
      const name=s>0?'Восточная лестница':'Западная лестница'
      room(level<2?name:s>0?'Малая анфилада':'Живописная',11.25*s,0,y,3.5,20)
    }
    if(level===0){
      // A service corridor from the freight doors, with a dog-leg
      // through the repairs workshop and a baffled store entrance.
      partition('z',-17.38,-15.28,-3.16,y)
      partition('x',-3.04,.28,-15.4,y)
      partition('z',-15.51,-13.12,1.64,y)
      partition('z',-17.38,-14.8,3.88,y)
      partition('z',13.12,15.67,-4.22,y)
      partition('z',14.66,17.38,1.28,y)
      partition('x',1.4,4.63,14.78,y)
      partition('z',-9.38,-6.53,-.56,y)
      partition('z',6.17,9.38,.38,y)
      partition('x',-1.94,-.68,-6.65,y)
    }else if(level===1){
      // A short free-standing monitor wall breaks the long sight line.
      partition('x',-1.42,1.61,-5.62,y,[[.1,2.68,'wall']])
      partition('z',4.32,7.11,.12,y,[[5.7,2.47,'wall']])
    }
    if(level<2)furnish(solid,y)
    else upperHouse(props,y)
    for(const s of [-1,1]){
      sector=s>0?'east':'west'
      // Each side entrance leads through a salon, a gallery, a guarded
      // landing and only then to a central room. Side doors are offset
      // from the facade to eliminate a straight lane from the street.
      const entry=y?'window':'door',span=y?2.4:2.6
      const west=[[5,span,entry]]
      if(level<2)west.unshift([-6,level===0?5.44:2.44,level===0?'open':'door'])
      partition('x',-9.88,9.88,25*s,y,s<0?west:[[-7,span,entry],[6,2.42,level===1?'wall':'door']])
      partition('x',-9.88,9.88,17.5*s,y,[[-7.82,2.15,s>0&&level===1?'wall':'door'],[-4.91,2.68,'wall'],[4.91,2.68,'wall'],[7.82,2.15,'door']])
      const mirror=(a,b)=>s<0?[-b,-a]:[a,b]
      const slots=list=>list.map(([x,w,k])=>[s*x,w,k]).sort((a,b)=>a[0]-b[0])
      const offset=(s>0?[-.84,.45,-1.17]:[.7,-.54,1.59])[level]
      if(level===1&&s<0){
        // Uninterrupted west loft, with a central weather recording booth.
        partition('x',-2.68,2.36,-22.38,y,[[-.12,3.78,'wall']])
        partition('x',-2.68,2.36,-19.77,y,[[-.41,2.31,'door']])
        partition('z',-22.5,-19.65,-2.8,y)
        partition('z',-22.5,-19.65,2.48,y)
      }else if(level===2&&s>0){
        partition('z',17.62,24.88,-3.5,y,[[19.17,2.44,'door'],[22.86,3.4,'wall']])
        partition('z',17.62,24.88,2.83,y,[[19.58,3.21,'wall'],[23.25,2.38,'door']])
      }else partition('z',...mirror(17.62,24.88),offset,y,slots([[19.7,2.1,s>0&&level===1?'wall':'door'],[22.96,2.85,'wall']]))
      const names=s>0?[['Пост спасателей','Погрузочная'],['Лазарет','Аппаратная'],['Детская','Бильярдная']]:
        [['Прокат','Цех'],['Метеопост','Лаборатория'],['Картинная','Зал приёмов']]
      for(const q of [-1,1]){
        partition('z',...mirror(13.12,25.12),10*q,y,slots([[15.1,2.29,'door'],[19,2.5,'wall'],[22.3,2.14,'door']]))
        if(level===1&&s<0){
          if(q===1)room('Метеостанция',-21.25,0,y,7.5,20)
        }else if(level===2&&s>0){
          if(q===1)room('Игровая',21.25,-.335,y,7.5,6.33)
          room(names[level][q>0?1:0],21.25,q<0?-6.75:6.415,y,7.5,q<0?6.5:7.17)
        }else room(names[level][q>0?1:0],21.25*s,5*q+offset/2,y,7.5,10-q*offset)
        wingProps(props,y,s,q)
      }
      room(level===0?(s>0?'Погрузочный коридор':'Коридор сервиса'):(s>0?'Мраморная лестница':'Дубовая лестница'),15.25*s,0,y,4.5,20)

      if(level!==1)props(y,'planter',s*16.71,-s*4.24,.78,1.22,.77,'concrete')

      sector=s>0?'south':'north'
      // Deep passages connect the original halls to later additions.
      // The sleeping level above the service wings has full-height cover.
      const northFace=[
        [-8,y?2.4:3.1,y?'window':'wall'],
        ...(level===0?[[.51,4.64,'open'],[8,3.1,'wall']]:level===1?[[3.48,7.96,'open']]:[]),
        [18,span,entry]
      ]
      const southFace=[
        [-17,level===2?2.44:7.24,level===2?'door':'open'],
        [-8,y?2.46:3.1,y?'window':'wall'],
        ...(level<2?[[0,span,'door']]:[]),
        [8,y?2.46:3.1,y?'window':'wall'],
        ...(level===0?[[19.29,7.98,'open']]:level===1?[[19,2.48,'door']]:[])
      ]
      partition('z',s<0?-12.12:-25.12,25.12,s*20,y,s<0?northFace:southFace)
      if(level>0){
        upperWing(level,s,y,partition,props,room,mirror,slots)
        continue
      }
      partition('z',s<0?-25.12:-24.88,24.88,s*13.5,y,
        [...(s>0?[[-21,2.12,'door'],[-15.6,3,'wall']]:[]),[-8,2.18,'door'],[-1.5,2.11,'door'],[8,2.18,'door'],[15.6,3,'wall'],[21,2.12,'door']])
      const divide=s>0?4.36:4.07
      const band=(x,a,b,cuts)=>partition('x',...mirror(a,b),x,y,slots(cuts))
      for(const q of [-1,1]){
        if(s<0&&q<0)band(-25,10.12,13.38,[])
        else band(25*q,10.12,19.88,[[16,3.1,s>0&&q>0?'door':'wall']])
        band(12*q,10.12,13.38,[[11.65,2.02,'door']])
        band(12*q,13.62,19.88,s<0&&q<0?[]:[[17.55,2.15,'door']])
        band(divide*q,13.62,19.88,[[15.62,2,'door'],[18.29,2.28,'wall']])
        props(y,'sofa',q*17.96,s*10.72,1.84,.65,.6)
        props(y,'supply',q*5.35,s*12.91,1.66,.76,1.17,'metal')
      }
      const facing=s<0?[null,'Гардероб','Пропускная','Бюро','Котельная']:['Лыжная','Магазин','Парадная','Охрана','Гараж']
      const boundaries=[-25,-12,-divide,divide,12,25]
      for(let i=s<0?1:0;i<5;i++){
        if(i===2&&s>0){
          room('Парадная',0,18.36,y,8.72,3.28)
          room('Досмотр',0,15.11,y,8.72,3.22)
          partition('z',-4.24,4.24,16.72,y,[[-.21,3.48,'door']])
        }else room(facing[i],(boundaries[i]+boundaries[i+1])/2,s*16.75,y,boundaries[i+1]-boundaries[i],6.5)
        reception(props,s,i)
      }
      // Returning partitions carve cloak rooms into the open salons.
      const niche=s<0?20.04:17.6
      partition('x',...mirror(13.62,16.58),niche,y)
      partition('z',niche,niche+1.92,16.7*s,y)
      const gallery=(s>0?'Южная':'Северная')+' галерея'
      room(gallery,0,11.75*s,y,24,3.5)
      for(const q of [-1,1])room((s>0?'Юг':'Север')+(q>0?' · восток':' · запад'),18.5*q,11.75*s,y,13,3.5)
    }
    sector='annex'
    const entry=y?'window':'door'
    partition('z',25.12,34.12,-4,y)
    partition('z',25.12,34.12,20,y)
    partition('x',-3.88,19.88,34,y,[[2,2.4,entry],[16,2.4,entry]])
    const edges=[[-4,6.22,12.22,20],[-4,8.34,13.72,20],[-4,10.24,20]][level]
    const rooms=[['Горнолыжная','Сушилка','Депо'],['Бар','Буфетная','Баня'],['Оранжерея','Зал охотников']][level]
    for(let i=0;i<rooms.length;i++){
      const lo=edges[i],hi=edges[i+1]
      room(rooms[i],29.5,(lo+hi)/2,y,9,hi-lo)
      if(i)partition('z',25.12,33.88,lo,y,[[27.3,3.5,i===level?'wall':'door'],[31.6,3.5,i===level?'door':'wall']])
      if(!i)props(y,'rack',26.58,-2.7,1.86,.72,1.91)
      else props(y,i===1?'table':'sofa',26.63,(lo+hi)/2+.38,1.86,.72,1.12)
    }
    // Bent partitions screen the boot room, bar and conservatory.
    const elbow=[28.6,30.42,27.86][level],end=[.65,3.35,1.9][level]
    partition('x',-3.88,end,elbow,y)
    partition('z',elbow+.12,elbow+2.3,end-.12,y)
    if(level!==1)partition('z',elbow-1.7,elbow-.12,end-.12,y)
    partition('x',14.4+level*.9,19.88,29.42+level,y)
  }
  sector='wing'
  terraces(m,solid,partition,storey,props)
  sector='roof'
  for(const s of [-1,1]){
    solid('supply',9.65*s,2.05*s,2.12,3,roof,roof+1.47,'metal')
    solid('supply',s*15.89,s*11.59,2.12,3.04,roof,roof+1.43,'metal')
    if(s===-1)ridge(solid,-6.5,16.65,7,2.84,roof,4)
    else ridge(solid,6.5,16.65,7,2.84,roof,2.72)
    solid('barrier',s*12.34,-6.9*s,1.05,6.92,roof,roof+.92)
    if(s>0)ridge(solid,18.9,-14.62,7.54,7.46,roof,3.7)
    solid('barrier',s*2.91,8.71*s,6.23,.82,roof,roof+1.08)
  }
  solid('antenna',0,0,1.46,1.46,roof,roof+7.93,'metal')
  ridge(solid,30,10,6,7,roof,4.5,true)
  solid('chimney',-2.8,13.3,1.1,1.1,roof,roof+3.62)
  solid('chimney',27,5,1.27,1.27,roof,roof+4.23)
  sector='yard'
  yard(solid)
  m.blocks=m.blocks.filter(b=>b.sector!=='yard'||!m.footprint.some(([x,z,w,d])=>
    Math.abs(x-b.x)<(w+b.w)/2+1.56&&Math.abs(z-b.z)<(d+b.d)/2+1.56))
  // Keep drop points and the centres of destructible openings clear.
  const partitions=m.blocks.filter(b=>b.kind==='wall'||b.kind==='step')
  m.blocks=m.blocks.filter(b=>{
    if(b.low===2*H&&['pillar','sofa','rack','desk'].includes(b.kind)){
      const a=m.openings[0]
      if(Math.abs(b.x-a.x)<(a.w+b.w)/2+.25&&Math.abs(b.z-a.z)<(a.d+b.d)/2+.25)return false
    }
    if(b.panel||['wall','step','floor','balustrade','lookout','roofBlock','parapet','ridge','ridgeBlock'].includes(b.kind)||['roof','yard'].includes(b.sector))return true
    if(partitions.some(p=>p.h>b.low+.01&&p.low<b.h-.01&&Math.abs(b.x-p.x)<(b.w+p.w)/2-.001&&Math.abs(b.z-p.z)<(b.d+p.d)/2-.001))return false
    return !m.panels.some(p=>{
      if(p.axis==='y')return (Math.abs(b.low-p.h)<.01||Math.abs(b.low+H-p.h)<.01)&&Math.abs(b.x-p.x)<b.w/2+.47&&Math.abs(b.z-p.z)<b.d/2+.47
      if(p.h<b.low||p.low>b.h)return false
      if(Math.abs(b.x-p.x)<(b.w+p.w)/2-.001&&Math.abs(b.z-p.z)<(b.d+p.d)/2-.001)return true
      const passage=p.kind==='wall'?.66:1.22
      return Math.abs(b.x-p.x)<b.w/2+(p.axis==='x'?passage:.48)&&Math.abs(b.z-p.z)<b.d/2+(p.axis==='z'?passage:.48)
    })
  })
  // Resolve defender spawns only after both stair openings have been cut.
  sector='cellar'
  addCellar(m,solid,panel,partition,storey)
  if(variant){
    // Removing the partitions makes two upper-level furniture candidates
    // valid again. Keep them off the timber decks even before a breach.
    m.blocks=m.blocks.filter(b=>b.low!==2*H||!['desk','planter'].includes(b.kind)||
      !m.panels.some(p=>p.axis==='y'&&p.h===b.low&&Math.abs(b.x-p.x)<(p.w+b.w)/2&&Math.abs(b.z-p.z)<(p.d+b.d)/2))
    for(const [floor,kind,x,z,w,d,h,material] of galleryCover){
      sector=floor<0?'cellar':'main'
      props(floor*H,kind,x,z,w,d,h,material)
    }
  }
  const objectives=[[-5.04,-5.21],[.73,-7.43],[-7.08,5.32],[5.61,7.32],[-7.66,-5.98],[20.43,5.67],[5.69,-4.86],[7.58,5.56],[-6.32,-7.61],[-.98,-6.33],[6.13,-7.69],[-5.69,4.87],
    [-3.12,.33],[.71,7.53],[.47,-5.43],[.54,6.89],[-7.38,.39],[7.81,-.46],
    [-6.16,-5.91],[.23,-8.07],[6.76,-5.91],[19.96,-7.42],[-6.33,6.21],[5.78,6.43],[13.34,7.48]]
  for(const [i,name] of siteNames.slice(3).entries()){
    const r=m.rooms.find(r=>r.name===name),[x,z]=objectives[i],y=r.y
    const defend=[]
    for(const [dx,dz] of [[0,0],[-1.55,1.56],[1.65,-1.34],[1.74,1.46],[-1.54,-1.72],[0,-2.3],[0,2.3],[-1.6,0],[1.6,0],[0,1.28],[0,-1.28],[2.56,.22],[-2.5,-.41],[1.72,2.98],[-1.78,2.94],[.61,-3.22]]){
      if(!m.blocks.some(b=>b.h>y+.01&&b.low<y+1.82&&Math.abs(b.x-x-dx)<b.w/2+.38&&Math.abs(b.z-z-dz)<b.d/2+.38))defend.push([x+dx,z+dz,y])
      if(defend.length===5)break
    }
    sites.push({x,z,y,r:2.1,name,defend})
  }
  return m
}

// Public galleries alternate with deep rooms along the stepped facade.
// Distances are positive from the centre, mirrored only to address -Z.
function upperWing(level,s,y,partition,props,room,mirror,slots){
  const run=(a,b,z,cuts=[])=>partition('z',a,b,z*s,y,cuts)
  const cross=(x,a,b,cuts=[])=>partition('x',...mirror(a,b),x,y,slots(cuts))
  const area=(n,l,r,a,b)=>room(n,(l+r)/2,s*(a+b)/2,y,r-l,b-a)
  const put=(k,x,z,w,d,h)=>props(y,k,x,z*s,w,d,h)
  cross(25,10.12,19.88,[[16,3.1,s>0?'door':'wall']])
  if(s<0){
    cross(-25,10.12,13.38)
    run(-25.12,-11.88,13.5)
    cross(-12,13.62,19.88)
    cross(-12,10.12,13.38,[[11.63,2.14,'door']])
    area('Север · запад',-25,-12,10,13.5)
  }else cross(-25,10.12,19.88,[[16,3.1,'wall']])
  if(level===1&&s<0){
    // Open conference hall with a private sound booth and staggered rows.
    area('Конференц-зал',-12,10,10,20)
    area('Северная галерея',10,13.53,10,20)
    area('Фонотека',13.53,25,10,14.9)
    area('Медиатека',13.53,25,14.9,20)
    cross(10,10.12,19.88,[[12,2.78,'open'],[15.3,3.26,'wall'],[18.29,2.32,'door']])
    run(-11.88,-5.27,14.38,[[-9.89,2.38,'door'],[-6.91,2.8,'wall']])
    cross(-5.39,14.5,19.88,[[17.16,3.82,'wall']])
    for(let i=0;i<3;i++)put('sofa',1.91-i*.29,12.65+i*2.21,4.45,.78,1.05)
    put('piano',6.26,18.93,1.77,.71,1.21)
    put('table',-3.69,13.2,1.69,2.34,.86)
    run(13.41,24.88,14.9,[[15.02,2.86,'wall'],[19.21,2.34,'door'],[22.6,3.52,'wall']])
    cross(13.53,10.12,14.78,[[12.55,2.04,'door']])
    cross(13.53,15.02,19.88,[[17.51,2.68,'open']])
    for(const x of [17.15,20.5])put('rack',x,12.34,.78,2.61,2.26)
  }else if(level===1){
    // Deep screening theatre to the west, a row of dressing rooms,
    // a service passage and canteen to the east.
    area('Кинозал',-25,-10.63,10,20)
    area('Фойе',-10.63,10.85,10,14.58)
    area('Гримёрная',-10.63,-3.47,14.58,20)
    area('Буфет',-3.47,10.85,14.58,20)
    area('Раздача',10.85,25,10,12.91)
    area('Кухня',10.85,25,12.91,20)
    cross(-10.63,10.12,19.88,[[12.04,2.48,'door'],[15.24,3.44,'wall'],[18.34,2.04,'door']])
    cross(10.85,10.12,19.88,[[11.51,2.3,'door'],[15.12,3.61,'wall'],[18.48,2.35,'door']])
    run(-10.51,10.73,14.58,[[-7.59,3.7,'wall'],[-1.43,2.58,'door'],[3.44,4.34,'wall'],[8.4,3.03,'open']])
    cross(-3.47,14.7,19.88,[[17.72,2.56,'door']])
    run(10.97,24.88,12.91,[[14.1,4.36,'wall'],[21.16,5.08,'wall']])
    run(-22.42,-14.45,13.74,[[-18.36,5.43,'wall']])
    for(const z of [15.21,17.29]){
      put('sofa',-20.64,z,3.74,.76,1)
      put('sofa',-14.78,z,3.39,.76,1)
    }
    put('table',-6.28,17.71,3.15,1.28,.88)
    put('desk',3.37,16.73,4.08,.78,1.11)
    put('island',15.16,16.34,3.2,1.36,1.04)
    put('kitchen',13.68,19.45,4.82,.71,2.41)
    put('table',21.82,16.34,2.94,1.67,.9)
  }else if(s<0){
    // Guest suite, an open dining lounge, private library and bath.
    area('Будуар',-12,-3.26,10,20)
    area('Салон',-3.26,13.06,10,20)
    area('Гостевая',13.06,25,10,20)
    cross(-3.26,10.12,19.88,[[12.56,2.1,'door'],[15.46,3.21,'wall'],[18.75,1.89,'door']])
    cross(13.06,10.12,19.88,[[12.2,2.15,'door'],[16.73,4.48,'wall']])
    run(-11.88,-6.09,13.96,[[-8.84,4.11,'wall']])
    cross(-6.21,14.08,17.39)
    put('bed',-10.39,16.98,1.92,2.3,.91)
    put('rack',-10.6,11.92,.81,2.33,2.14)
    run(2.46,12.94,15.02,[[4.35,3.1,'wall'],[7.68,2.52,'open'],[11.27,2.86,'wall']])
    put('pool',6.78,17.49,3.56,1.8,.92)
    put('sofa',1.12,12.18,3.4,.88,.98)
    run(13.18,22.83,13.45,[[15.61,3.14,'wall'],[19.14,2.33,'door']])
    cross(20.89,13.57,19.88,[[17.3,2.15,'door']])
    put('bed',15.77,17.46,2.27,2.44,.85)
    put('cabinet',23.74,18.11,.74,2.08,1.98)
  }else{
    area('Банкетный зал',-25,-7.56,10,20)
    area('Зал часов',-7.56,5.68,10,20)
    area('Музыкальная',5.68,17.47,10,20)
    area('Зелёная спальня',17.47,25,10,20)
    cross(-7.56,10.12,19.88,[[12.31,3.8,'open'],[16.2,3.48,'wall'],[18.93,1.78,'door']])
    cross(5.68,10.12,19.88,[[11.8,2.64,'door'],[15.67,3.8,'wall'],[18.73,2.17,'door']])
    cross(17.47,10.12,19.88,[[12.14,2.58,'door'],[16.33,4.19,'wall']])
    run(-24.88,-18.81,15.13,[[-21.7,3.67,'wall']])
    run(-14.78,-7.68,15.64,[[-12.44,3.79,'wall']])
    for(const x of [-19,-11.8])put('table',x,12.83,4.89,1.46,.92)
    run(-4.82,2.33,13.65,[[-1.45,5.35,'wall']])
    put('sofa',-4.2,17.76,2.7,.88,.96)
    put('piano',8.68,18.99,1.77,.71,1.21)
    put('sofa',8.46,12.39,3.22,.87,.97)
    cross(12.21,13.91,19.88,[[16.58,3.66,'wall']])
    run(12.09,15.89,13.79)
    put('bed',22.95,17.55,1.92,2.24,.87)
    put('sofa',20.79,11.38,2.68,.89,.94)
  }
}

function upperHouse(put,y){
  const prop=(...args)=>put(y,...args)
  prop('piano',-5.24,-8.36,1.77,.71,1.21)
  prop('sofa',-7.04,-3.32,2.52,.87,1.06)
  prop('desk',1.52,-7.83,1.94,1,.98)
  prop('rack',-2.43,-4.22,.69,2.12,2.32)
  prop('bed',-5.14,8.09,2.09,1.6,.67)
  prop('cabinet',-8.66,7.55,.79,1.6,1.97)
  prop('sofa',1.57,9.15,2.26,.89,1.02)
  prop('table',4.73,8.45,1.73,.88,.86)
  prop('rack',8.77,8.15,.78,2.53,2.35)
  prop('rack',5.19,3.32,2.81,.76,2.35)
  prop('rack',3.67,4.41,.69,1.37,2.35)
  for(const q of [-1,1]){
    prop('planter',q<0?4.04:8.26,-6.15,.91,3.29,.91,'concrete')
    prop('pillar',q*2.12,.91*q,.58,.58,clear,'concrete')
    prop('sofa',q*5.72,-q*1.23,2.18,.89,1.04)
    prop('table',q*10.45,.8,1.19,.89,.88)
  }
}

function wingProps(put,y,s,q){
  const prop=(k,x,z,w,d,h,mat)=>put(y,k,x*s,z*q,w,d,h,mat)
  if(y===0){
    prop('crate',23.24,2.2,1.77,1.97,s===q?1.53:1.12)
    prop(s===q?'supply':'server',19,2.88,1.21,1.67,s===q?1.1:2.2,'metal')
    prop('desk',20.42,s>0&&q<0?8.88:8.02,1.9,.82,1.04)
    prop('cabinet',24.14,8.8,.77,1.47,1.92)
  }else if(y===H){
    if(q===-1&&s===1){
      prop('bed',23.74,2.47,1.39,2.33,.89)
      prop('bed',21.03,2.47,1.39,2.33,.89)
      prop('table',19.12,8.91,1.74,.91,.86)
    }else{
      prop(s===q?'server':'desk',22.78,1.49,2.31,.87,s===q?2.15:1.13,'metal')
      prop('cabinet',s<0?18.02:18.41,2.95,.77,1.63,1.91)
      prop('desk',20.21,8.08,1.77,.89,1.04)
    }
  }else{
    prop(q>0?(s>0?'pool':'table'):(s>0?'bed':'sofa'),21.52,2.71,2.9,1.59,.95)
    prop('sofa',23.17,8.52,2.38,.87,1.12)
    prop('rack',18.41,3.24,.79,2.04,2.41)
  }
}

function reception(put,s,i){
  const x=[-18.5,-8,0,8,18.5][i]
  const prop=(k,u,z,w,d,h,mat)=>put(0,k,x+u,z*s,w,d,h,mat)
  if(i===0||i===4){
    const q=i===0?-1:1
    prop('crate',q*4.08,17.81,2.31,1.16,1.69)
    prop('desk',-q*2.97,15.86,2.45,1.08,.94)
    prop('server',-q*4.67,19.08,2.55,.79,2.15,'metal')
    prop('planter',q*4.91,14.83,1,1.21,.81,'concrete')
  }else if(i===2){
    prop('desk',1.55,14.98,2.08,.81,.99)
    prop('planter',-2.82,18.47,1.46,1.32,.89,'concrete')
  }else{
    prop('cabinet',Math.sign(x)*2.67,14.72,1.62,.91,1.93)
    prop('desk',-Math.sign(x)*2.4,18.59,1.86,1.17,.91)
  }
}

function furnish(solid,y){
  const put=(k,x,z,w,d,h,mat='wood')=>solid(k,x,z,w,d,y,y+h,mat)
  // The dispatch cabinet breaks the line from the north door to the workshop,
  // while leaving a pair of paths around the desk for flanking.
  if(!y)put('cabinet',0,-3.88,1.33,.74,2.04,'metal')
  for(const s of [-1,1]){
    put('server',-8.2*s,9.03*s,1.92,.77,2.16,'metal')
    put('desk',-4.38*s,3.65*s,1.9,.78,1.04)
    put('cabinet',-8.82*s,7.96*s,.68,1.2,1.72,'metal')
    put('crate',4.28*s,3.94*s,1.29,1.18,1.32)
    if(!y&&s===1)put('desk',6.65,8.96,2.21,.93,1.04)
    else put('desk',7.92*s,(y?8.87:7.8)*s,2.21,.93,1.04)
    put('cabinet',8.77*s,4.11*s,.67,1.22,1.85,'metal')
    if(y&&s<0)put('desk',2.12,-6.46,1.02,1.82,.99)
    else put('desk',s*(y?-1.59:1.59),(!y&&s>0?5.36:6.46)*s,1.82,1.02,.99)
    put('supply',s*(y?2.34:-2.34),3.14*s,.82,1.48,1.57,'metal')
    put('supply',(s<0?(y?4.32:5.08):4.29)*s,(y&&s<0?1.56:.81)*s,1.83,.86,1.14,'metal')
    if(!y)put('pillar',1.8*s,1.31*s,.59,.59,clear,'concrete')
  }
}
function yard(solid){
  for(const s of [-1,1]){
    solid('rail',s*47.8,0,.39,86,0,1.02)
    solid('rail',0,s*42.8,95.2,.39,0,1.02)
    const put=(k,x,z,w,d,h,mat='concrete')=>solid(k,s*x,s*z,w,d,0,h,mat)
    const cargo=(x,z,side=false)=>put('container',x,z,side?2.44:6.1,side?6.1:2.44,2.6,'metal')
    // Offset rows ensure a usable view and two exits from every spawn.
    cargo(-5.75,32.46);cargo(7.2,32.28,true)
    cargo(13.6,31.9);cargo(24.2,30.2,true)
    cargo(36.79,-17.55,true);cargo(36.79,-7.03,true)
    cargo(35.35,27.82);cargo(-30.84,34.1,true)
    put('crate',2.26,32.19,1.88,1.66,1.34,'wood')
    put('crate',31.21,-16.32,2.44,2.11,1.93,'wood')
    put('supply',-24.15,35.12,2.92,1.78,1.76,'metal')
    put('barrier',-15.62,31.8,1.27,5.4,1.02)
    put('barrier',3.1,25.15,4.79,.84,1.19)
    put('barrier',19.27,25.82,5.62,.91,1.14)
    put('barrier',31.18,-.81,1.01,4.81,1.13)
    put('planter',-10.68,25.44,5.75,1.6,1.11)
    put('planter',42.89,2.17,1.68,8.11,.83)
    put('planter',9.91,-39,1.41,5.16,.94)
    put('supply',-19.27,32.9,2.91,2.11,1.63,'metal')
    put('crate',-20.54,25.24,2.24,2.12,1.32,'wood')
    put('crate',10.63,34.7,1.69,1.88,1.1,'wood')
    put('barrier',28.85,-8.38,.87,4.72,.96)
    put('planter',29.4,12.88,1.55,6.64,.89)
    put('supply',33.47,7.7,1.52,3.18,1.77,'metal')
    put('crate',40.33,19.7,3.57,2.22,1.97,'wood')
    put('planter',41.76,31.22,1.56,6.37,1.08)
  }
}

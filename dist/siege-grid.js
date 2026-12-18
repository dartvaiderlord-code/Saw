// The cellar, three storeys and roof share a 36 cm grid. Stairs connect adjacent heights,
// including the top step on the upper deck. Open hatches are deliberate
// drop routes, never ordinary floor: a guard won't walk into a new hole.

const H=3.6, step=.36, N=276, K=N*N, cells=K*5, C=N/2
// Negative heights are real positions. Layer zero contains the cellar.
const blocked=-100
const layerOf=y=>Math.round(y/H)+1
const baseOf=i=>(i-1)*H
const dx=i=>(i%N-C)*step,dz=i=>(((i%K/N)|0)-C+.5)*step
const point=(x,z,y=0)=>({x,z,y})
const estimate=(x,z)=>{
  x=Math.abs(x);z=Math.abs(z)
  return Math.max(x,z)+Math.min(x,z)*.414
}
const sides=[1,-1,N,-N,N+1,N-1,1-N,-N-1]

export class SiegeGrid{
  constructor(g){
    this.g=g
    this.h=new Float32Array(cells)
    this.gates=new Int16Array(cells)
    this.cost=new Float32Array(cells)
    this.stamp=new Int32Array(cells)
    this.turn=0
    this.via=new Int32Array(cells)
    this.nodes=new Int32Array(cells)
    this.weight=new Float32Array(cells)
    this.plan()
  }

  plan(){
    this.job=null
    const {g,h}=this
    this.revision=g.map.revision
    this.updateAt=g.elapsed+.22
    this.gates.fill(0)
    const fill=(b,r,f)=>{
      const x0=Math.ceil((b.x0-r)/step)+C,x1=Math.floor((b.x1+r)/step)+C
      const z0=Math.ceil((b.z0-r)/step-.5)+C,z1=Math.floor((b.z1+r)/step-.5)+C
      for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++)f(z*N+x)
    }
    const mask=b=>{
      if(b.h<=-H+.2)return
      fill(b,.347,i=>{
        for(;i<cells;i+=K){
          const y=h[i]
          if(y===blocked||b.h<y+.215||b.low>=y+1.78)continue
          // Passable doorways are marked with the physical barricade ID.
          // An operator must shoot through; a rover fits the 14 cm gap.
          if(b.panel?.kind==='door')this.gates[i]=b.panel.id+1
          else h[i]=blocked
        }
      })
    }
    // Static scenery and stair geometry never need re-rasterising after
    // a gunshot. Only the actual mutable rectangles are rebuilt.
    if(!this.terrain){
      h.fill(blocked)
      for(const b of g.rects)if(b.kind==='floor'){
        const offset=layerOf(b.h)*K
        fill(b,0,i=>h[i+offset]=b.h)
      }
      this.decks=g.map.panels.filter(p=>p.axis==='y').map(p=>{
        const b={x0:p.x-p.w/2,z0:p.z-p.d/2,x1:p.x+p.w/2,z1:p.z+p.d/2}
        const offset=layerOf(p.h)*K
        fill(b,0,i=>h[i+offset]=p.h)
        return {p,b,offset}
      })
      for(const b of g.rects)if(b.kind==='step'){
        const offset=layerOf(b.low)*K
        fill(b,0,i=>h[i+offset]=b.h)
      }
      for(const b of g.rects)if(!b.panel)mask(b)
      // Side lips next to an open stairwell are narrower than an
      // operator's footprint. Transfer decks only at the top landing.
      for(const t of g.map.stairs){
        const k=layerOf(t.high)*K
        fill({x0:t.x-t.w/2-.3,x1:t.x+t.w/2+.3,z0:t.z-t.d/2,z1:t.z+t.d/2},0,i=>h[k+i]=blocked)
      }
      this.terrain=h.slice()
    }else h.set(this.terrain)
    for(const {p,b,offset} of this.decks)if(p.removed){
      fill(b,0,i=>{
        const x=Math.min(p.cols-1,((dx(i)-b.x0)/p.w*p.cols)|0)
        const z=Math.min(p.rows-1,((dz(i)-b.z0)/p.d*p.rows)|0)
        if(!p.cells[x+z*p.cols])h[i+offset]=blocked
      })
    }
    for(const b of g.rects)if(b.panel&&b.panel.axis!=='y')mask(b)
  }

  nearest(p,reach=9){
    const cx=C+Math.round(p.x/step),cz=C+Math.round(p.z/step-.5)
    let best=Infinity,chosen=0
    for(let n=0;n<=reach;n++){
      for(let z=cz-n;z<=cz+n;z++)for(let x=cx-n;x<=cx+n;x++){
        if(n&&Math.abs(cx-x)<n&&Math.abs(cz-z)<n)continue
        for(let i=z*N+x;i<cells;i+=K){
          const d=this.h[i]-p.y
          if(this.h[i]===blocked||Math.abs(d)>.67)continue
          const score=(dx(i)-p.x)**2+(dz(i)-p.z)**2+d*d
          if(score<best){chosen=i;best=score}
        }
      }
      if(chosen&&best<((n+.5)*step)**2)break
    }
    return chosen
  }
  point(i){return point(dx(i),dz(i),this.h[i])}

  // A shot from below can take out the very square an operator was
  // approaching. Pick another piece of the platform inside plant range
  // and leave space for the rest of the squad at the broken edge.
  approachSite(a,preferred,strict=false){
    const isolated=a.order?.isolation?.revision===this.revision?a.order.isolation.points:null
    const {site}=this.g.map
    const allies=this.g.actors.filter(b=>b!==a&&b.team===a.team&&b.alive)
    const cx=C+Math.round(site.x/step),cz=C+Math.round(site.z/step-.5)
    const level=K*layerOf(site.y),range=Math.ceil(site.r/step)
    let chosen=0,score=Infinity
    for(let z=cz-range;z<=cz+range;z++)for(let x=cx-range;x<=cx+range;x++){
      const i=level+z*N+x
      if(Math.abs(this.h[i]-site.y)>.1||this.gates[i]||isolated?.has(i))continue
      const px=dx(i),pz=dz(i)
      if((px-site.x)**2+(pz-site.z)**2>(site.r-.19)**2)continue
      let cost=(px-preferred.x)**2+(pz-preferred.z)**2
      for(const b of allies){
        const p=b.order?.home
        if(p&&(px-p.x)**2+(pz-p.z)**2<.6)cost+=6
        if(Math.abs(b.y-site.y)<1&&(px-b.x)**2+(pz-b.z)**2<.7)cost+=12
      }
      if(cost<score){score=cost;chosen=i}
    }
    return chosen?this.point(chosen):strict?null:a.order?.home||site
  }

  // Binary heap. Reuse arrays across all nine agents, including replans
  // triggered by bullet holes, opened doors and gadget detonations.
  push(n,w){
    const {nodes,weight}=this
    let i=++this.size
    while(i>1&&weight[i>>1]>w){
      nodes[i]=nodes[i>>1];weight[i]=weight[i>>1];i>>=1
    }
    nodes[i]=n;weight[i]=w
  }
  shift(){
    const {nodes,weight}=this
    const first=nodes[1],last=nodes[this.size],w=weight[this.size--]
    let i=1
    while(2*i<=this.size){
      let j=i*2
      if(j<this.size&&weight[j+1]<weight[j])j++
      if(weight[j]>=w)break
      nodes[i]=nodes[j];weight[i]=weight[j];i=j
    }
    nodes[i]=last;weight[i]=w
    return first
  }
  // Use the cost via a real staircase as the estimated remaining
  // distance. Between the ground and third floors the shortest route
  // may use two different stairwells, with a long transfer in between.
  approaches(end){
    const last=(end/K)|0,exits=[]
    for(const dir of [1,-1]){
      for(let deck=last-dir;deck>=0&&deck<4;deck-=dir){
        const stairs=this.g.map.stairs.filter(t=>layerOf(t.y)===Math.min(deck,deck+dir))
        const next=exits[deck+dir]
        exits[deck]=stairs.map(t=>{
          const z=t.z+t.dir*dir*t.d*.5
          const tail=next?.length?Math.min(...next.map(n=>n.cost+estimate(t.x-n.x,z-n.z))):
            estimate(t.x-dx(end),z-dz(end))
          return {x:t.x,z:t.z-t.dir*dir*t.d*.5,cost:t.d+tail}
        })
      }
    }
    return exits
  }
  // One shared heap for the whole squad. A broken deck or a barricaded
  // room can force A* to visit the entire level. Keep the frontier alive
  // across simulation ticks and give it a fixed budget, independent of
  // CPU speed. A direct route query (e.g. the recon rover) can pre-empt it.
  request(a,b){
    const now=this.g.elapsed
    if(now!==this.slice){
      this.slice=now
      this.budget=4200
    }
    if(this.job&&(!this.job.a.alive||this.job.phase!==this.g.phase||
       now-this.job.at>.04||this.job.a===a&&this.job.b!==b))this.job=null
    if(!this.budget||this.job&&this.job.a!==a)return null
    const job=this.job??this.begin(a,b,false)
    if(!job)return []
    job.at=now
    return this.search(job,true)
  }

  begin(a,b,drone){
    this.failed=false
    const start=this.nearest(a),end=this.nearest(b)
    if(!start||!end)return null
    if(!drone&&this.g.phase==='prep'&&this.gates[end]&&this.gates[start]!==this.gates[end])return null
    const exits=(start/K|0)!==(end/K|0)?this.approaches(end):[]
    this.stamp[start]=++this.turn
    this.cost[start]=0
    this.size=0;this.push(start,0)
    return {a,b,drone,start,end,exits,phase:this.g.phase}
  }

  route(a,b,drone=false){
    this.job=null
    const job=this.begin(a,b,drone)
    return job?this.search(job,false):[]
  }

  search(job,sliced){
    const {h,cost,via,stamp,gates,turn}=this
    const {start,end,b,drone,exits,phase}=job,prep=phase==='prep'&&!drone
    this.job=null
    while(this.size){
      if(sliced){
        if(!this.budget){this.job=job;return null}
        this.budget--
      }
      const i=this.shift()
      if(i===end){
        const path=[]
        let prev=0
        for(let j=i;j!==start;j=via[j]){
          const door=!drone&&gates[j]!==gates[via[j]]&&gates[j]
          if(prev!==j-via[j]||door){
            const p=this.point(j)
            if(door)p.gate=this.g.map.panels[door-1]
            path.push(p)
          }
          prev=j-via[j]
        }
        if(!path.length)path.push(this.point(i))
        // A replan beside a newly boarded doorway may start in a cell
        // masked by the gate itself. A* only records *entered* gates.
        // Preserve the breach if the first leg crosses to the other side.
        const gate=!drone&&!prep&&gates[start]&&this.g.map.panels[gates[start]-1]
        if(gate){
          const axis=gate.axis,next=path.at(-1)
          if((next[axis]-gate[axis])*(job.a[axis]-gate[axis])<=0)next.gate=gate
        }
        return path.reverse()
      }
      const d=cost[i]
      if(d<0)continue
      cost[i]=-1
      for(let s=0;s<8;s++){
        let j=i+sides[s]
        if(h[j]===blocked||Math.abs(h[i]-h[j])>.21){
          // Stair-landings connect two vertical layers.
          const landing=layerOf(h[i])
          if(s<2||s>=4||landing<=0||landing>=4||Math.abs(h[i]-baseOf(landing))>.21)continue
          j+=i>=landing*K?-K:K
          if(h[j]===blocked||Math.abs(h[i]-h[j])>.21)continue
        }
        if(s>=4){
          const corner=i+(s===4||s===6?1:-1)
          if(Math.abs(h[corner]-h[i])>.21||Math.abs(h[j+i-corner]-h[i])>.21)continue
        }
        const gate=!drone&&gates[j]&&gates[j]!==gates[i]
        if(gate&&prep)continue
        const score=d+(s<4?1:1.414)+(gate?14:0)
        if(stamp[j]===turn&&score>=cost[j]-.0001)continue
        if(prep&&!this.g.map.inside(dx(j),dz(j),.5,h[j]))continue
        stamp[j]=turn
        via[j]=i;cost[j]=score
        const x=dx(j),z=dz(j),deck=layerOf(h[j])
        const ramps=exits[deck]
        let remaining=estimate(x-b.x,z-b.z)
        if(ramps?.length&&Math.abs(h[j]-baseOf(deck))<.08){
          remaining=Infinity
          for(let m=0;m<ramps.length;m++){
            const t=ramps[m]
            remaining=Math.min(remaining,t.cost+estimate(x-t.x,z-t.z))
          }
        }
        this.push(j,score+remaining*1.16/step)
      }
    }
    this.failed=true
    return []
  }

  // A collapsed deck can leave an island of supporting tiles. Reuse the
  // failed search to discard unreachable points for *this* operator only.
  reachableSite(a){
    const site=this.g.map.site,k=layerOf(site.y)*K
    const cx=C+Math.round(site.x/step),cz=C+Math.round(site.z/step-.5)
    const points=new Set()
    for(let x=cx-7;x<=cx+7;x++)for(let z=cz-7;z<=cz+7;z++){
      const i=k+z*N+x
      if(this.stamp[i]!==this.turn)points.add(i)
    }
    a.order.isolation={revision:this.revision,points}
    return this.approachSite(a,site,true)
  }
}

// Fixed obstacles, moving agents. Routes use a visibility graph around expanded corners.
const clearance = 0.335
export function freeSegment(a, b, rects, margin = clearance) {
  const x = b.x - a.x, z = b.z - a.z
  const dx = Math.abs(x) < 1e-10 ? 1e-10 : x, dz = Math.abs(z) < 1e-10 ? 1e-10 : z
  const left=Math.min(a.x,b.x)-margin, right=Math.max(a.x,b.x)+margin
  const north=Math.min(a.z,b.z)-margin, south=Math.max(a.z,b.z)+margin
  for (const box of rects) {
    if (box.x1<left || box.x0>right || box.z1<north || box.z0>south) continue
    const x0 = (box.x0 - margin - a.x) / dx, x1 = (box.x1 + margin - a.x) / dx
    const z0 = (box.z0 - margin - a.z) / dz, z1 = (box.z1 + margin - a.z) / dz
    if (Math.max(0, Math.min(x0,x1), Math.min(z0,z1)) <=
        Math.min(1, Math.max(x0,x1), Math.max(z0,z1))) return false
  }
  return true
}

export const distance = (a,b) => Math.hypot(a.x - b.x, a.z - b.z)

export function createNavigation(rects) {
  const corners = []
  function canStand(p, r=clearance) {
    return rects.every(b => p.x < b.x0-r || p.x > b.x1+r || p.z < b.z0-r || p.z > b.z1+r)
  }
  const pad = clearance + 0.09
  for (const box of rects) {
    for (const x of [box.x0 - pad, box.x1 + pad]) {
      for (const z of [box.z0 - pad, box.z1 + pad]) {
        const p = {x, z}
        if (canStand(p) && corners.every(q => distance(p,q)>.04)) corners.push(p)
      }
    }
  }
  const n = corners.length
  const edges = Array.from({length: n}, () => [])
  for (let i=0; i<n; i++) {
    for (let j=i+1; j<n; j++) {
      if (!freeSegment(corners[i],corners[j],rects)) continue
      const len = distance(corners[i],corners[j])
      edges[i].push([j,len])
      edges[j].push([i,len])
    }
  }
  function route(from,to) {
    if (freeSegment(from,to,rects)) return [to]
    // Relax the start tolerance for a bot touching a wall after strafing.
    const startRadius = canStand(from) ? clearance : Math.min(...rects.map(b =>
      Math.max(b.x0-from.x, from.x-b.x1, b.z0-from.z, from.z-b.z1)
    ),clearance) - 0.0001
    const cost = new Float32Array(n).fill(Infinity)
    const heuristic = new Float32Array(n)
    const via = new Int32Array(n).fill(-1)
    const visited = new Uint8Array(n)
    for (let i=0; i<n; i++) {
      heuristic[i]=distance(corners[i],to)
      if (freeSegment(from,corners[i],rects,startRadius)) cost[i]=distance(from,corners[i])
    }
    for (;;) {
      let best=-1, f=Infinity
      for (let i=0; i<n; i++) if (!visited[i] && cost[i]+heuristic[i]<f) {
        best=i
        f=cost[i]+heuristic[i]
      }
      if (best<0) return []
      if (freeSegment(corners[best],to,rects)) {
        const path=[to]
        for (let i=best; i>=0; i=via[i]) path.push(corners[i])
        return path.reverse()
      }
      visited[best]=1
      for (const [i,length] of edges[best]) {
        if (cost[best]+length<cost[i]) {
          cost[i]=cost[best]+length
          via[i]=best
        }
      }
    }
  }
  return {route, canStand, corners}
}

// The island has thousands of objects. A metre grid stores their footprints
// once. Each search only expands cells in a short section of the route, and
// the same scratch arrays serve all bots. Doorways remain traversable.
export function islandNavigation(map,rects) {
  const N=map.width+2,off=N>>1,blocked=new Uint8Array(N*N)
  const cell=(x,z)=>(z+off)*N+x+off
  for(const b of rects){
    const y=map.ground(.5*(b.x0+b.x1),.5*(b.z0+b.z1))
    if(b.low>y+1.75||b.h<y+.2)continue
    for(let z=Math.ceil(b.z0-.43);z<=b.z1+.43;z++)
      blocked.fill(1,cell(Math.ceil(b.x0-.43),z),cell(Math.floor(b.x1+.43),z)+1)
  }
  // Distances across the reservoir are more than a local search can see.
  // Use the actual bridge deck as a waypoint and tag submerged cells with
  // a traversal cost. Swimming remains possible if the bank is cut off.
  const bridge=map.landmarks?.find(b=>b.kind==='bridge')
  if(bridge){
    for(let z=bridge.z-75;z<=bridge.z+75;z++){
      for(let x=bridge.x-235;x<=bridge.x+235;x++){
        const id=cell(x,z)
        if(!blocked[id]&&map.ground(x,z)<0)blocked[id]=2
      }
    }
  }
  const stand=(x,z)=>Math.abs(x)<off-1&&Math.abs(z)<off-1&&blocked[cell(x,z)]!==1
  const canStand=p=>stand(Math.round(p.x),Math.round(p.z))
  const width=165,mid=(width-1)/2,K=width*width
  const costs=new Float32Array(K),via=new Int32Array(K),tags=new Int32Array(K)
  const open=new Int32Array(K*2),weights=new Float32Array(K*2)
  let count=0,ticket=0
  function put(n,f) {
    let i=++count
    while(i>1&&weights[i>>1]>f) {
      open[i]=open[i>>1];weights[i]=weights[i>>1];i>>=1
    }
    open[i]=n;weights[i]=f
  }
  function pop(){
    const n=open[1],last=open[count],score=weights[count--]
    let i=1
    while(i*2<=count){
      let j=i*2
      if(j<count&&weights[j+1]<weights[j])j++
      if(weights[j]>=score)break
      open[i]=open[j];weights[i]=weights[j];i=j
    }
    open[i]=last;weights[i]=score
    return n
  }
  function bridgeLeg(from,to){
    if(!bridge)return to
    const dir=Math.sign(to.z-from.z),reach=bridge.d*.5+7
    const bank=(bridge.z-from.z)*dir
    if((to.z-bridge.z)*dir<reach||bank>225||bank< -reach)return to
    if(Math.abs(from.x-bridge.x)<bridge.w*.42&&bank<reach+6)
      return {x:bridge.x,z:bridge.z+dir*(reach+4)}
    if(bank<reach-4)return to
    const crossing=from.x+(to.x-from.x)*bank/Math.abs(to.z-from.z)
    if(Math.abs(crossing-bridge.x)>89)return to
    return {x:bridge.x,z:bridge.z-dir*(reach+3)}
  }
  function route(from,to){
    to=bridgeLeg(from,to)
    const ox=Math.round(from.x)-mid,oz=Math.round(from.z)-mid
    const scale=Math.min(1,66/Math.max(1,distance(from,to)))
    const gx=Math.round(from.x+(to.x-from.x)*scale),gz=Math.round(from.z+(to.z-from.z)*scale)
    count=0;ticket++
    const start=mid*width+mid
    tags[start]=ticket
    costs[start]=0
    via[start]=-1
    put(start,0)
    let best=start,dmin=Infinity
    for(let k=0;count&&k<2100;k++){
      const n=pop()
      if(tags[n]===-ticket)continue
      tags[n]=-ticket
      const u=n%width,v=(n/width)|0,x=ox+u,z=oz+v
      const d=(gx-x)**2+(gz-z)**2
      if(d<dmin){dmin=d;best=n}
      if(!d)break
      if(!u||!v||u===width-1||v===width-1)continue
      for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
        const adj=n+dx+dz*width
        if(tags[adj]===-ticket||!stand(x+dx,z+dz))continue
        if(dx&&dz&&(!stand(x+dx,z)||!stand(x,z+dz)))continue
        const score=costs[n]+(dx&&dz?1.414:1)*(blocked[cell(x+dx,z+dz)]===2?2.65:1)
        if(tags[adj]===ticket&&costs[adj]<=score+.001)continue
        tags[adj]=ticket;via[adj]=n;costs[adj]=score
        const tx=Math.abs(gx-x-dx),tz=Math.abs(gz-z-dz)
        put(adj,score+1.09*(Math.max(tx,tz)+.414*Math.min(tx,tz)))
      }
    }
    const path=[]
    let previous=-1,heading=0
    for(let n=best;n!==start;n=via[n]){
      const step=n-via[n]
      if(previous<0||step!==heading)path.push({x:ox+n%width,z:oz+Math.floor(n/width)})
      previous=n;heading=step
    }
    return path.reverse()
  }
  return {route,canStand}
}

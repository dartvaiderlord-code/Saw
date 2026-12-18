// Local grading for the airstrip, port and reservoir. The solid causeway
// uses the terrain grid too, so cars and foot traffic follow the same deck.
const {abs,min,max,sin,cos,hypot}=Math
function ease(t){t=min(1,max(0,t));return t*t*(3-2*t)}
function blend(v,w,f){return v+(w-v)*ease(f)}
export function shapeCoast(x,z,y,towns){
  if(z>846&&abs(x-257)<342){
    const f=max((abs(x-257)-233)/102,(abs(z-939)-31)/54)
    y=blend(y,towns[21].y,(1-f)*ease((z-906)/13))
  }
  if(z>110&&z<388&&abs(x+76)<287){
    const r=hypot((x+76)/210,(z-236)/53)+.071*sin(x*.077+z*.094)+.055*cos(x*.051-z*.153)
    const valley=blend(-3.8,y,(r-.68)/.98)
    const deck=blend(7,y,(abs(z-236)-46)/65)
    const road=blend(deck,valley,(abs(x+76)-5)/6)
    y=blend(y,road,(115-abs(z-236))/36*ease((x+292)/70))
  }
  if(x<-943&&abs(z+331)<177){
    const bay=max((x+1044)/6,(abs(z+331)-80)/49)
    y=blend(y,-7,1-bay)
    y=blend(y,8,1-max((abs(x+1019)-21)/5,(abs(z+331)-65)/16))
  }
  if(x>38&&x<462&&z<-236&&z> -761){
    const d=hypot(x-257,(z+496)*.88)
    const crest=63+11*sin(.076*x+.052*z)+8*cos(.055*z-.042*x)
    y+=crest*ease((211-d)/167)*ease((x-150)/40)
  }
  if(x< -818&&z<322&&z>16){
    const r=hypot(x+953,(z-142)*1.2)
    const quarry=blend(6,12,(r-24)/4)+blend(0,8,(r-39)/6)+blend(0,7,(r-59)/5)
    y=blend(y,quarry,(97-r)/26*ease((-x-883)/13))
  }
  return y
}
export function clearing(x,z,r,towns){
  if(abs(x-257)<242+r&&abs(z-939)<36+r)return true
  if(abs(x+76)<26+r&&abs(z-236)<66+r)return true
  if(x< -942+r&&abs(z+331)<92+r)return true
  return towns.some(t=>abs(x-t.x)<t.r+6+r&&abs(z-t.z)<t.r+6+r)
}
export function landmarks(m,block){
  const sites=m.landmarks=[],flats=m.aprons=[]
  function special(t,kind,u,v,w,d,height,mat='concrete',extra={}){
    const x=t.x+u,z=t.z+v,y=m.ground(x,z)
    const spec={town:t.id,kind,x,z,y,w,d,height,...extra}
    sites.push(spec)
    if(mat)block('monument',x,z,w,d,y-.6,y+height,mat,{town:t.id})
    return spec
  }
  function floor(t,u,v,w,d,style='hardstand'){
    flats.push({x:t.x+u,z:t.z+v,w,d,style})
  }
  function object(t,kind,u,v,w,d,h,mat='metal'){
    const x=t.x+u,z=t.z+v,y=m.ground(x,z)
    block(kind,x,z,w,d,y-.05,y+h,mat,{town:t.id})
  }
  // Breaking up the regular street grid. Each settlement has a different
  // approach landmark, with gaps around it wide enough for movement.
  for(const t of m.towns){
    const site=(...args)=>special(t,...args)
    const apron=(...args)=>floor(t,...args)

    const container=(u,v,n=1)=>object(t,'container',u,v,10.4,2.67,n*2.56)
    const silo=(u,v,n)=>site('silo',u,v,5.8,5.8,n,'metal')
    const mast=(u,v,n)=>site('mast',u,v,2.4,2.4,n,'metal')
    const trees=(u,v,n,step,pine=false)=>{
      for(let i=0;i<n;i++){
        const scale=.74+.15*sin(i*44.13)
        const x=t.x+u+i*step,z=t.z+v+.83*cos(i*34),y=m.ground(x,z)
        block('tree',x,z,.51,.51,y-.6,y+scale*(pine?12.96:8.61),'wood',{pine,scale})
      }
    }
    const chapel=(u,v)=>{site('belfry',u,v,5.34,5.34,25);apron(u,v,15,15,'gravel')}
    switch(t.id){
      case 0: // Municipal market
        for(const s of [-1,1]){
          apron(s*40,-74,68,25,'plaza')
          for(let i=0;i<5;i++)site('stall',s*(16+i*12),-74,5.44,2.46,1.1,'wood',{stripe:i%3})
          trees(s<0?-66:14,-84,7,8.6)
        }
        site('clock',10,-27,4.63,4.63,24)
        trees(-69,67,6,10)
        break
      case 1:
        site('headframe',-21,-72,6,5,36,'metal');apron(-28,-72,51,19)
        for(let i=0;i<3;i++)silo(-64,14+i*8,12+i*3)
        break
      case 2:mast(17,-59,55);mast(32,-57,41);trees(-50,35,6,6,true);break
      case 3:
        site('clock',-10,39,4.82,4.82,32)
        apron(-42,75,67,28,'plaza')
        for(let i=0;i<7;i++)site('column',-16-i*8,81,2.22,2.22,i===3?21:6)
        trees(12,-68,8,8,true)
        break
      case 4:case 19:{
        const s=t.id===4?1:-1
        for(let i=0;i<6;i++)for(let j=0;j<2;j++){
          const h=1.15+6.34*abs(sin(i*17.11+j*2.733))
          site('ruin',s*(15+i*8.41),-64+j*6.57,4.87,1.24,h)
        }
        for(let i=0;i<4;i++)site('column',-s*62,-14-i*11,2,2,i===0?9:4.6)
        break
      }
      case 5: // Power station
        for(const j of [-1,1]){
          site('cooler',j*77,-53,29,29,j===1?58:48)
          apron(j*77,-53,39,41)
          for(const k of [22,39,56])silo(j*73,k,15)
          apron(j*73,39,23,56)
        }
        mast(22,82,52);mast(44,82,42)
        break
      case 6: // Freight handling and a cut into the coastline
        apron(-79,0,45,132)
        for(const i of [-1,1]){
          site('crane',-91,i*31,5.8,6.8,26,'metal')
          for(let j=0;j<4;j++)for(let k=0;k<2;k++)
            container(-75+13.9*k,i*(11+10*j),1+(j+k)%2)
          for(let k=0;k<3;k++)container(-89+14*k,i*54,1+k%2)
        }
        break
      case 7:chapel(63,-39);trees(-63,-66,8,7,true);trees(15,66,7,8,true);break
      case 8:
        apron(66,0,19,126)
        for(let j=0;j<4;j++)site('carriage',65,-28+j*17,3.2,14.4,4,'metal',{stripe:j})
        site('station',65,0,12,140,0,null)
        break
      case 9:chapel(-63,36);trees(18,63,6,7);trees(-55,-64,6,7);break
      case 10:
        for(let j=0;j<5;j++)site('tent',14+9.8*j,63,6.8,6.1,3.1,'wood')
        mast(-64,17,26);break
      case 11:site('headframe',-72,-18,6,5,46,'metal');site('crane',-71,31,5.8,6.8,26,'metal')
        for(let i=0;i<4;i++)container(66,18+i*8,1+i%2);break
      case 12:chapel(64,11);trees(-53,-65,6,7.2);break
      case 13:case 18:
        site('beacon',13,-68,6.8,6.8,t.id===13?31:19)
        for(let i=0;i<4;i++)site('stall',64,16+i*9,5.44,2.46,1.1,'wood',{stripe:2});break
      case 14:
        for(const k of [-1,1]){
          mast(k*17,70,53);mast(k*37,70,39);mast(k*57,70,53)
          for(let i=0;i<4;i++)container(k*(16+14*i),-66,1+i%2)
          apron(k*39,-66,64,13)
        }
        break
      case 15:
        for(let i=0;i<9;i++)trees(-73+i*6,74,1,1)
        for(let i=0;i<3;i++){silo(73,-18-i*10,14);trees(13,68+i*8,9,7)}
        break
      case 16:case 20:
        for(let i=0;i<3;i++)silo(-62,-11-i*8,13.6+i%2*1.86)
        for(let i=0;i<4;i++)site('hay',64,14+i*10,4.48,3,2.8,'wood')
        break
      case 17:
        chapel(10,-46);apron(42,-76,76,28,'plaza')
        for(let j=0;j<2;j++)for(let i=0;i<4;i++)site('stall',18+i*13,-70-j*12,5.44,2.46,1.1,'wood',{stripe:2-j})
        trees(-65,71,7,8.2);break
      case 21:
        site('atc',-69,72,6.8,6.8,25)
        site('runway',0,95,451,33,0,null)
        apron(0,95,451,33,'airstrip');apron(0,69,125,30)
        for(let i=0;i<5;i++)container(-72+i*14,-68,1+i%2)
        break
      case 22:
        mast(64,-22,46);trees(-55,66,6,6)
        for(let i=0;i<4;i++)site('tent',19+i*10,-65,6.8,6.1,3.1,'wood')
    }
  }
  // A grounded freighter breaks up the eastern approach to the runway.
  // Leave a clear line under the wings and the raised section of the tail.
  {
    const x=366,z=939,y=m.ground(x,z)
    m.airframe={x,y:y+2.23,z}
    const section=(u,v,w,d,base,h)=>block('airframe',x+u,z+v,w,d,y+base,y+h,'metal',{town:21})
    section(-2,0,20.1,4.27,-.13,4.6)
    section(-13.5,0,2.94,2.95,.12,3.48)
    section(9.5,0,3.1,3.1,1.72,5)
    section(13.5,0,5,1.58,3.17,5.42)
    section(14.5,0,2.9,.38,5.35,12.26)
    section(14,0,3.33,15.2,5.19,5.91)
    for(const sign of [-1,1]){
      section(-.76,6.75*sign,5.93,9.31,3.68,4.85)
      section(-.44,15.31*sign,3.67,7.82,4.08,4.91)
      for(const j of [5.06,10.8])section(-3.82+(.13*j),j*sign,6.96,1.65,2.73,4.81)
    }
    for(const [dx,dz,h] of [[9,-5,1.27],[11,-5,1.27],[17,2,1.24],[19,2,2.48],[20,5,1.24],[-14,8,1.32]]){
      block('crate',x+dx,z+dz,1.94,1.63,y,y+h,'wood',{town:21})
    }
  }
  // Road narrows at the bridge. Rails also prevent a car driving through
  // the supports, while the dry shoulders are wide enough to pass on foot.
  for(const s of [-1,1])block('monument',-76+s*5.39,236,.438,93,6.46,8.07,'metal')
  sites.push({town:0,kind:'bridge',x:-76,z:236,y:7,w:11,d:94,height:10})
}

// Cut and fill are shared by the terrain and collision grid. The crown of
// the road follows the straight grades between junctions, preserving the
// winding hillside beyond the verge. Average points where two routes fork.
export function camber(data,N,step,half,map){
  const weight=new Float32Array(data.length),height=new Float32Array(data.length)
  for(const path of map.roads){
    const points=path.map(([x,z])=>[x,z,map.ground(x,z)])
    for(let i=1;i<points.length-1;i++){
      const [x,z,h]=points[i]
      if(map.towns.some(t=>hypot(x-t.x,z-t.z)<t.r*1.04))continue
      if(x===-76&&z>=180&&z<=300){points[i][2]=7;continue}
      points[i][2]=h*.36+.32*(points[i-1][2]+points[i+1][2])
    }
    for(let i=1;i<points.length;i++){
      const [x,z,y]=points[i-1],[a,b,h]=points[i]
      const dx=a-x,dz=b-z,L=hypot(dx,dz)
      const width=25
      for(let j=Math.floor((min(x,a)+half-width)/step);j<=(max(x,a)+half+width)/step;j++)
        for(let k=Math.floor((min(z,b)+half-width)/step);k<=(max(z,b)+half+width)/step;k++){
          const X=j*step-half,Z=k*step-half
          if(X>=-112&&X<=-40&&Z>=188&&Z<=284)continue
          const t=max(0,min(1,((X-x)*dx+(Z-z)*dz)/(L*L)))
          const d=hypot(X-x-dx*t,Z-z-dz*t)
          if(d>width)continue
          const p=j+k*N
          const w=ease((width-d)/(width-7))
          weight[p]+=w
          height[p]+=w*(y+(h-y)*t)
        }
    }
  }
  for(let i=0;i<data.length;i++)if(weight[i]>0){
    const x=(i%N)*step-half,z=Math.floor(i/N)*step-half
    if(map.towns.some(t=>hypot(x-t.x,z-t.z)<t.r-.5))continue
    data[i]=blend(data[i],height[i]/weight[i],weight[i])
  }
}

// A defender draws a post only once per round. The shuffled routes keep
// patrols separated even when the entire defending team leaves the site.
import {BALANCE,lurkerChance} from './balance.js'
import {distance} from './navigation.js'

const locations=[
  [[-8,-17.6],[-8.4,-5.2],[-8.2,-.2],[-11,-.8],[-6.2,2.6]],
  [[14,-16],[14,-5],[14.2,-1],[16,2],[16.3,6.8]],
  [[14,-17.6],[14.6,-6.1],[11.5,-3],[11.8,-.4],[12.4,-4.6]]
]
const intercepts=[
  [[-8,-17.6],[-8.4,-5.2],[-9.2,0],[-9.6,5],[-8.2,8.9],[-10,12.6],[-6,7.4]],
  [[14,-16],[14,-5],[14.2,-1],[16,2],[16.3,6.8],[16.5,11.5],[16.3,8]],
  [[4,-12],[4,-5],[6,-2],[6,4],[.6,6.8],[.5,12.4],[1.4,8.8]]
]
function shuffle(rows,rand){
  for(let i=rows.length-1;i>0;i--){
    const j=Math.floor(rand()*(i+1))
    ;[rows[i],rows[j]]=[rows[j],rows[i]]
  }
  return rows
}
export function defendStreets(g,rand=Math.random){
  // Tight, split and wide setups are equally likely. Even a tight setup
  // can leave the site empty. The player is never assigned a role.
  const prob=lurkerChance*[.35,1,1.65][Math.floor(rand()*3)]
  g.tempo={push:rand()<.3,cautious:rand()<.25}
  const routes=shuffle(locations.map((_,i)=>i),rand)
  const wave=rand()
  for(const a of g.actors){
    if(a===g.player||a.team!==g.attack)continue
    // Walk to staging cover immediately. Wait for the second pair unless
    // an enemy breaks the sight line or a teammate makes contact.
    const left=a.x<0
    a.stage=g.tempo.cautious?{
      x:left?-5.1:a.x>0?4.7:0,z:left?17:17.5,
      until:BALANCE.timers.buy+5+wave*2+a.role*1.65
    }:null
  }
  for(const a of g.actors){
    if(a===g.player||a.team===g.attack)continue
    a.patrol=null
    if(rand()>=(g.tempo.push?Math.max(.74,prob):prob))continue
    const src=(g.tempo.push?intercepts:locations)[routes.pop()]
    const points=src.map(([x,z])=>({x,z})).filter(p=>g.nav.canStand(p,.53)&&g.nav.route(a,p).length)
    if(points.length<3)continue
    const split=g.tempo.push?points.length-3:2
    const posts=shuffle(points.slice(split),rand)
    a.waypoints=points.slice(0,split)
    a.patrol={posts,push:g.tempo.push,index:0,until:0,search:null,heardUntil:0,scan:0}
  }
}
export function patrolGoal(g,a,target){
  const p=a.patrol,now=g.elapsed
  if(a.waypoints.length)return a.waypoints[0]
  if(p.push&&now>BALANCE.timers.buy+16)p.push=false
  const goal=p.posts[p.index]
  if(target){
    p.search={x:target.x,z:target.z}
    p.heardUntil=now+1.8
    p.until=0
  }else if(now>=p.scan){
    p.scan=now+.26
    // Freeze the audible position instead of tracking through a wall.
    for(const b of g.actors){
      if(b.team===a.team||!b.alive||b.loudUntil<=now||distance(a,b)>9)continue
      p.search={x:b.x,z:b.z}
      p.heardUntil=now+1.35
      break
    }
  }
  if(!target&&distance(a,goal)<.55){
    if(!p.until)p.until=now+1.3+Math.random()*3.8
    if(now>=p.until&&now>=p.heardUntil){
      p.index=(p.index+1)%p.posts.length
      p.until=0
    }
  }
  return p.posts[p.index]
}
export function watchStreet(a,now){
  const p=a.patrol
  if(p.heardUntil>now)return Math.atan2(a.x-p.search.x,a.z-p.search.z)
  if(!p.until)return null
  // Check the approach, then briefly check the opposite corner.
  return Math.PI+(a.x>0?-.27:.27)+.52*Math.sin(now*1.55+a.id)
}

import {primaries} from '../../dist/assault.js'
import {weapons,matchGuns} from '../../dist/balance.js'
import {remap} from '../../dist/bindings.js'

export function cursor(g,ui){
  return !!(g.choosing||g.plans||ui.gear||ui.bag||ui.atlas)
}
export function controls(g,ui,opts){
  const siege=g.mode==='siege',br=g.mode==='br'
  const bottom=g.map.minY===0?0:-1
  const action=p=>remap(opts,g.mode,p)
  let scope=false,lean=0,previous=null,monitor=false,view=''
  function reset(){
    scope=false;lean=0
  }
  function panels(){
    const key=g.phase==='buy'?'buy'+g.round:g.mode==='dm'&&!g.player.alive?'equipment':'play'
    if(key!==view){ui.gear=key!=='play';view=key}
    if(previous!==g.player||!g.player.alive||monitor!==(g.player.reconId!=null)||g.phase==='end'){
      reset()
      previous=g.player
      monitor=g.player.reconId!=null
      ui.atlas=ui.bag=false
    }
    if(g.phase==='end')ui.gear=false
  }
  function cycle(dir){
    const a=g.player
    scope=false
    if(siege)return g.action(a.reconId==null?'swap':dir<0?'ArrowLeft':'ArrowRight')
    const active=a.alive?a.weapon:a.nextWeapon
    if(br){
      const guns=a.bag.slots
      if(guns.length)g.select(guns[(guns.indexOf(active)+dir+guns.length)%guns.length])
      return
    }
    if(g.mode!=='match')return g.select((active+dir+weapons.length)%weapons.length)
    const next=(matchGuns.indexOf(active)+dir+matchGuns.length)%matchGuns.length
    g.select(g.phase==='buy'?matchGuns[next]:a.weapon?0:a.primary||0)
  }
  function press(code,p){
    const a=g.player
    if(siege){
      if((g.choosing?p==='KeyM':code==='KeyM')&&g.phase!=='end'){
        g.plans=!g.plans
        g.planFloor=Math.min(3,Math.max(bottom,Math.floor(((g.choosing?g.map.site.y:g.reconView()?.y??g.view.y)+.55)/3.6)))
        reset()
        return
      }
      if(g.plans){
        if(p==='Digit5')g.widePlan=!g.widePlan
        if(/^Digit[01234]$/.test(p))g.planFloor=Math.max(bottom,+p.slice(-1)-1)
        return
      }
      if(g.choosing){
        if(/^Digit[123]$/.test(p))g.kit(+p.slice(-1)-1)
        if(p==='Enter'||p==='Space')g.deploy()
        if(p==='ArrowRight'||p==='ArrowLeft')g.force(p==='ArrowRight'?1:0)
        if(p==='KeyT')g.switchSite()
        if(p==='KeyY')g.switchSpawn()
        if(p==='KeyQ'||p==='KeyE')g.arsenal(primaries[(primaries.indexOf(a.primary)+(p==='KeyE'?1:-1)+primaries.length)%primaries.length])
        if(p==='KeyR')g.arsenal(a.sidearm===6?0:6)
        return
      }
    }
    if(br&&['KeyI','Tab','KeyM'].includes(code)){
      const atlas=code==='KeyM'
      ui.atlas=atlas&&!ui.atlas;ui.bag=!atlas&&!ui.bag
      reset();return
    }
    if(ui.bag||ui.atlas)return
    if(g.mode==='range'&&p==='KeyB'&&!code){ui.gear=!ui.gear;return}
    if(!code)return
    if(code==='Mouse0'||code==='Mouse2'){
      if(!a.alive)return g.cycleView()
      if(code==='Mouse2'&&opts.graphics.aimMode==='toggle')scope=!scope
      return
    }
    if(code==='KeyR'||code.startsWith('Digit'))scope=false
    if(siege){
      if(!a.alive)return
      if(['KeyG','KeyB','KeyV','Digit5','Space','KeyX'].includes(code))reset()
      if(['KeyZ','KeyC','KeyR','KeyV','KeyX','KeyG','KeyB','KeyN','Digit1','Digit2','Digit5','ArrowLeft','ArrowRight','Space'].includes(code))g.action(code)
      if(opts.graphics.leanMode==='toggle'&&(code==='KeyE'||code==='KeyQ')&&a.reconId==null&&!a.rope){
        const n=code==='KeyE'?1:-1
        lean=lean===n?0:n
      }
      return
    }
    if(br&&code==='KeyE'){
      if(a.flight)g.jump()
      else if(a.vehicle||g.nearVehicle())g.enterVehicle()
      else g.loot.pickup()
    }
    if(br&&code==='KeyH')g.loot.heal()
    if(code==='Space')a.alive?g.jump():g.cycleView()
    if(code==='KeyR')g.reload()
    if(a.alive&&!a.vehicle&&!a.flight&&!a.vault&&!a.reload&&!a.progress&&g.phase!=='end'){
      if(code==='KeyF'){a.checkAt=null;a.inspectAt=g.elapsed}
      if(code==='KeyC'&&!a.lost.la&&!a.lost.ra){a.inspectAt=null;a.checkAt=g.elapsed}
    }
    if(code==='KeyT'&&g.mode==='range'){g.resetTargets();g.cleanFx=true}
    if(code==='KeyQ')cycle(1)
    if(code==='Minus'&&!br){scope=false;g.select(10);return}
    if(/^Digit[0-9]$/.test(code)){
      const i=(+code.slice(-1)+9)%10
      if(br){if(a.bag.slots[i]!=null)g.select(a.bag.slots[i])}
      else if(matchGuns.includes(i)||g.mode!=='match')g.select(i)
    }
  }
  function read(s){
    const a=g.player
    const startCursor=cursor(g,ui)
    const keys=new Set(s.keys.map(action))
    const down=k=>keys.has(k)
    let tap=false
    for(const p of s.pressed){
      const k=action(p)
      if(startCursor&&p.startsWith('Mouse'))continue
      press(k,p)
      if(k==='Mouse0')tap=true
    }
    if(s.wheel&&g.plans){
      const count=4-bottom
      g.planFloor=bottom+(g.planFloor-bottom+Math.sign(s.wheel)+count)%count
    }
    else if(s.wheel&&!cursor(g,ui)){
      if(a.reconId==null&&(scope||down('Mouse2'))&&a.alive&&[2,8].includes(a.weapon))g.zoom=Math.max(3,Math.min(6,g.zoom-Math.sign(s.wheel)))
      else cycle(Math.sign(s.wheel))
    }
    ui.stats=down('Tab')&&!br
    if(startCursor||cursor(g,ui))return {}
    const aim=!a.install&&(opts.graphics.aimMode==='toggle'?scope:down('Mouse2'))
    if(a.alive&&g.phase!=='end'&&s.locked){
      const k=.000024*opts.sensitivity*(aim?(a.weapon===2||a.weapon===8)?1/(g.zoom||4):a.weapon===3?.34:.64:1)
      g.look(-s.dx*k,-s.dy*k)
    }
    return {forward:down('KeyW')-down('KeyS'),right:down('KeyD')-down('KeyA'),aim,walk:down('AltLeft'),sprint:down('ShiftLeft'),
      lean:opts.graphics.leanMode==='toggle'?lean:down('KeyE')-down('KeyQ'),use:siege?down('KeyF'):!br&&down('KeyE'),fire:tap||down('Mouse0')}
  }
  return {panels,read,reset}
}

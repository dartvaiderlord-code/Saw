import {primaries} from './assault.js'
import {remap,keyLabels} from './bindings.js'
import {weapons,matchGuns} from './balance.js'
const $=id=>document.getElementById(id)
export class Controls{
  constructor(g,opts,hud,pause,audio){
    this.g=g
    this.hud=hud
    this.mx=innerWidth*.5;this.my=innerHeight*.55
    this.inputs=new AbortController()
    const signal=this.inputs.signal
    const on=(t,n,f)=>t.addEventListener(n,f,{signal,passive:false})
    const br=g.mode==='br', siege=g.mode==='siege'
    const interact=()=>{
      if(g.player.flight)return g.jump()
      if(g.player.vehicle||g.nearVehicle())return g.enterVehicle()
      if(!g.loot.pickup())hud.note(g.loot.near().length?'Проверьте рюкзак · '+keyLabels(opts,g.mode).Tab:'Поблизости нет предметов')
    }
    const game=$('game')
    const keys=this.keys=new Set()
    const toggled=key=>opts.graphics?.[key]==='toggle'
    const leanKey=k=>siege&&(k==='KeyE'||k==='KeyQ')
    const releaseAim=()=>{if(toggled('aimMode'))keys.delete('Aim')}
    this.resetPose=()=>{
      releaseAim()
      if(toggled('leanMode')){keys.delete('KeyE');keys.delete('KeyQ')}
    }
    this.unit=g.player
    this.monitor=g.player.reconId!=null
    this.stick={x:0,y:0}
    const look=(dx,dy,touch=false)=>{
      if(!g.player.alive||g.phase==='end')return
      const k=(touch?2.45/Math.max(350,Math.min(innerHeight,innerWidth)):.0024)*opts.sensitivity*.01*(this.scope||keys.has('Aim')?(g.player.weapon===2||g.player.weapon===8)?1/(g.zoom||4):g.player.weapon===3?.34:.64:1)
      g.look(-dx*k,-dy*k)
    }
    const pick=i=>{
      releaseAim()
      if(!g.player.alive&&g.mode!=='dm')return g.cycleView()
      if(g.select(i)){audio.ui('buy');return}
      if(g.phase==='buy')hud.note('Не хватает кредитов')
      else hud.note(g.player.lost.la||g.player.lost.ra?'Доступен только пистолет':br?'Оружие не найдено':'Оружие не куплено')
    }
    const reset=()=>{
      g.resetTargets();g.cleanFx=true
      hud.reset()
      hud.note('Мишени восстановлены')
    }
    const switchGun=(step=1)=>{
      releaseAim()
      if(siege)return g.action(g.player.reconId==null?'swap':step<0?'ArrowLeft':'ArrowRight')
      const active=g.player.alive?g.player.weapon:g.player.nextWeapon
      if(br){
        const guns=g.player.bag.slots
        return pick(guns[(guns.indexOf(active)+step+guns.length)%guns.length])
      }
      if(g.mode!=='match')return pick((active+step+weapons.length)%weapons.length)
      const next=(matchGuns.indexOf(active)+step+matchGuns.length)%matchGuns.length
      pick(g.phase==='buy'?matchGuns[next]:g.player.weapon?0:g.player.primary||0)
    }
    // The kit picker, map and open inventory retain their printed shortcuts.
    // All actions in play, including mouse buttons, use the active profile.
    const action=physical=>remap(opts,g.mode,physical)
    const press=(code,e)=>{
      if(!code)return
      if(code==='Mouse0'||code==='Mouse2'){
        if(!g.player.alive)return g.cycleView()
        if(code==='Mouse0'){keys.add('Fire');this.tap=true}
        else if(!toggled('aimMode')||!keys.delete('Aim'))keys.add('Aim')
        return
      }
      if(code==='KeyR')releaseAim()
      if(siege){
        const a=g.player
        if(code==='KeyM'&&g.phase!=='end'){
          g.plans=!g.plans;keys.clear();this.tap=false
          g.planFloor=Math.min(3,Math.max(g.map.minY===0?0:-1,Math.floor(((g.choosing?g.map.site.y:g.reconView()?.y??g.view.y)+.55)/3.6)))
          return
        }
        if(g.plans){
          if(code==='Digit5')g.widePlan=!g.widePlan
          if(/^Digit[01234]$/.test(code)&&(code!=='Digit0'||g.map.minY!==0))g.planFloor=+code.slice(-1)-1
          return
        }
        if(g.choosing){
          e.preventDefault()
          if(/^Digit[123]$/.test(code))g.kit(+code.slice(-1)-1)
          if(code==='Enter'||code==='Space')g.deploy()
          if(code==='ArrowRight'||code==='ArrowLeft')g.force(code==='ArrowRight'?1:0)
          if(code==='KeyT')g.switchSite()
          if(code==='KeyQ'||code==='KeyE'){
            const i=primaries.indexOf(a.primary)
            g.arsenal(primaries[(i+(code==='KeyE'?1:-1)+primaries.length)%primaries.length])
          }
          if(code==='KeyR')g.arsenal(a.sidearm===6?0:6)
          if(code==='KeyY')g.switchSpawn()
          keys.clear();this.tap=false
          return
        }
        if(a.alive&&['KeyZ','KeyC','KeyR','KeyV','KeyX','KeyG','KeyB','KeyN','Digit1','Digit2','Digit5','ArrowLeft','ArrowRight','Space'].includes(code)){
          e.preventDefault()
          if(['KeyG','KeyB','KeyV','Digit5','Space','KeyX'].includes(code))this.resetPose()
          if(['Digit1','Digit2'].includes(code))releaseAim()
          g.action(code)
          return
        }
        if(leanKey(code)&&toggled('leanMode')){
          if(a.alive&&a.reconId==null&&!a.rope&&!keys.delete(code)){
            keys.delete(code==='KeyE'?'KeyQ':'KeyE')
            keys.add(code)
          }
          return
        }
        if(code.startsWith('Digit'))return
      }
      if(br&&['KeyI','Tab','KeyM'].includes(code)){
        this.tap=false;keys.clear()
        hud.br.toggle(code==='KeyM'?'atlas':'satchel')
        this.mx=innerWidth*.5;this.my=innerHeight*.5
        return
      }
      if(br&&hud.br.panel){
        if(hud.br.panel==='satchel')hud.br.shortcut?.(code)
        return
      }
      keys.add(code)
      if(br&&code==='KeyE')interact()
      if(br&&code==='KeyH'&&!g.loot.heal())hud.note(g.player.bag.med?'Лечение недоступно':'Нет аптечек')
      if(code==='Space'&&g.player.alive)g.jump()
      if(code==='KeyR')g.reload()
      const p=g.player
      if(p.alive&&!p.vehicle&&!p.flight&&!p.vault&&!p.reload&&!p.progress&&g.phase!=='end'){
        if(!siege&&code==='KeyF'){p.checkAt=null;p.inspectAt=g.elapsed}
        if(code==='KeyC'&&!p.lost.la&&!p.lost.ra){p.inspectAt=null;p.checkAt=g.elapsed}
      }
      if(code==='KeyT'&&g.mode==='range')reset()
      if(code==='Space'&&!g.player.alive)g.cycleView()
      if(!siege&&code==='KeyQ')switchGun()
      if(code==='Minus'&&!br&&!siege)return pick(10)
      if(/^Digit[0-9]$/.test(code)){
        const digit=(+code.slice(-1)+9)%10
        if(br){
          const slot=p.bag.slots[digit]
          if(slot!==undefined)pick(slot)
          else hud.note('Пустая ячейка · '+keyLabels(opts,g.mode).Tab)
        }else if(matchGuns.includes(digit)||g.mode!=='match')pick(digit)
      }
    }
    const releaseButton=physical=>{
      const code=action(physical)
      if(code==='Mouse0')keys.delete('Fire')
      else if(code==='Mouse2'){if(!toggled('aimMode'))keys.delete('Aim')}
      else if(!leanKey(code)||!toggled('leanMode'))keys.delete(code)
    }
    on(window,'keydown',e=>{
      if(!this.enabled||e.metaKey||e.altKey&&e.code==='Tab')return
      if(e.ctrlKey&&!action('ControlLeft'))return
      const menu=g.choosing||g.plans||hud.br?.panel
      let code=action(e.code)
      if(menu){
        const closeMap=g.plans&&!g.choosing&&code==='KeyM'&&!/^Digit[0-5]$/.test(e.code)
        const closeBag=hud.br?.panel&&['KeyI','Tab','KeyM'].includes(code)&&!['KeyE','KeyQ','KeyH','Digit1','Digit2','Digit3'].includes(e.code)
        if(!closeMap&&!closeBag)code=e.code
      }
      if(!code||['KeyP','Escape'].includes(code))return
      if(!/^F[0-9]+$/.test(code))e.preventDefault()
      if(!e.repeat)press(code,e)
    })
    on(window,'keyup',e=>releaseButton(e.code))
    on(window,'wheel',e=>{
      if(!this.enabled||!e.deltaY)return
      if(g.choosing&&!g.plans)return
      if(g.plans){
        e.preventDefault()
        const floor=g.map.minY===0?0:-1,count=4-floor
        g.planFloor=floor+(g.planFloor-floor+Math.sign(e.deltaY)+count)%count
        return
      }
      if(hud.br?.panel){
        if(hud.br.panel==='atlas'){
          e.preventDefault()
          hud.br.magnify(this.locked?this.mx:e.clientX,this.locked?this.my:e.clientY,e.deltaY)
          return
        }
        if(this.locked){
          e.preventDefault()
          const column=document.elementFromPoint?.(this.mx,this.my)?.closest('.bagGrid section')
          if(column)column.scrollTop+=e.deltaY*(e.deltaMode===1?20:1)
        }
        return
      }
      e.preventDefault()
      const step=Math.sign(e.deltaY)
      if(g.player.reconId!=null)return switchGun(step)
      if((this.scope||keys.has('Aim'))&&g.player.alive&&[2,8].includes(g.player.weapon)){
        g.zoom=Math.max(3,Math.min(6,(g.zoom||4)-step))
        hud.note('Оптика  ·  '+g.zoom+'×')
      }else switchGun(step)
    })
    on(document,'pointerlockchange',()=>{
      if(document.pointerLockElement===document.body)this.locked=true
      else if(this.locked&&this.enabled){this.locked=false;pause()}
    })
    const underPointer=()=>document.elementFromPoint?.(this.mx,this.my)?.closest('button')
    on(window,'mousemove',e=>{
      if(this.enabled&&!this.touch&&this.menuCursor()){
        if(!this.locked){
          if(hud.br?.panel==='atlas')hud.br.hoverMap(e.clientX,e.clientY)
          if(hud.br?.panel==='satchel')hud.br.inspect?.(e.target.closest?.('button'))
          return
        }
        this.mx=Math.max(1,Math.min(innerWidth-2,this.mx+e.movementX))
        this.my=Math.max(1,Math.min(innerHeight-2,this.my+e.movementY))
        this.hover?.classList.remove('focus')
        if(hud.br?.panel==='atlas')hud.br.hoverMap(this.mx,this.my)
        this.hover=underPointer()
        if(hud.br?.panel==='satchel')hud.br.inspect?.(this.hover)
        this.hover?.classList.add('focus')
        return
      }
      if(this.enabled&&!this.touch&&(this.locked||this.drag||!document.pointerLockElement&&e.target===game))
        look(e.movementX,e.movementY)
    })
    on(window,'mouseup',e=>{this.drag=false;releaseButton('Mouse'+e.button)})
    on(window,'mousedown',e=>{
      if(!this.enabled||this.touch)return
      const code=action('Mouse'+e.button)
      if(e.button!==0&&e.button!==2&&
         (g.plans&&!g.choosing&&code==='KeyM'||hud.br?.panel&&['KeyI','Tab','KeyM'].includes(code))){
        e.preventDefault()
        return press(code,e)
      }
      if(hud.br?.panel==='satchel'&&e.button===2){
        e.preventDefault()
        hud.br.secondary?.(this.locked?underPointer():e.target.closest?.('button'))
        return
      }
      if(e.target.closest?.('button'))return
      e.preventDefault()
      if(this.locked&&this.menuCursor()){
        if(hud.br?.panel==='atlas')hud.br.mark(this.mx,this.my,e.button)
        else if(e.button===0)underPointer()?.click()
        return
      }
      if(hud.br?.panel){
        if(hud.br.panel==='atlas')hud.br.mark(e.clientX,e.clientY,e.button)
        return
      }
      if(g.choosing||g.plans)return
      if(!this.locked)this.lock()
      this.drag=true
      if(!g.player.alive)return g.cycleView()
      press(code,e)
    })
    on(game,'click',e=>{
      const b=e.target.closest('button')
      if(!this.enabled||!b)return
      if(siege&&g.choosing&&!g.plans){
        if(b.dataset.arm!=null)g.arsenal(+b.dataset.arm)
        if(b.dataset.kit!=null)g.kit(+b.dataset.kit)
        if(b.dataset.force!=null)g.force(+b.dataset.force)
        if(b.dataset.site!=null)g.switchSite()
        if(b.dataset.spawn!=null)g.switchSpawn()
        if(b.dataset.study!=null){g.planFloor=Math.round(g.map.site.y/3.6);g.plans=true}
        if(b.dataset.deploy!=null){g.deploy();this.lock()}
        audio.ui('buy')
        return
      }
      if(siege&&g.plans){
        if(g.choosing&&b.dataset.pin!=null)g.switchSite(+b.dataset.pin)
        if(b.dataset.scale!=null)g.widePlan=!g.widePlan
        if(b.dataset.floor!=null)g.planFloor=+b.dataset.floor
        if(b.dataset.back!=null)g.plans=false
        return
      }
      if(br&&hud.br.press(b))return
      if(b.dataset.slot!=null)pick(+b.dataset.slot)
      else if(b.dataset.reset!=null)reset()
      else if(b.dataset.cycle!=null)switchGun()
    })
    this.fingers=new Map()
    const move=e=>{
      const finger=this.fingers.get(e.pointerId)
      if(!finger)return
      const dx=e.clientX-finger.x,dy=e.clientY-finger.y
      if(finger.name==='pad'){
        const scale=Math.max(finger.radius,Math.hypot(dx,dy))
        this.stick.x=dx/scale; this.stick.y=dy/scale
        $('knob').style.transform='translate('+this.stick.x*95+'%,'+this.stick.y*95+'%)'
      }
      if(finger.name==='look'||finger.name==='shoot'){
        look(dx,dy,true)
        finger.x=e.clientX;finger.y=e.clientY
      }
    }
    on(game,'pointerdown',e=>{
      if(!this.touch||!this.enabled)return
      const el=e.target.closest('button,#pad')
      if(el&&!el.closest('#touch'))return
      e.preventDefault()
      const name=el?.id||'look'
      const finger={name,x:e.clientX,y:e.clientY}
      if(name==='pad'){
        const r=$('pad').getBoundingClientRect()
        finger.x=r.left+r.width*.5; finger.y=r.top+r.height*.5;finger.radius=r.width*.37
      }
      if(name==='shoot'){
        if(!g.player.alive)g.cycleView()
        else{keys.add('Fire');this.tap=true}
      }
      if(name==='scope'){this.scope=!this.scope;el.classList.toggle('pressed',this.scope)}
      if(name==='use'){if(br)interact();else keys.add(siege?'KeyF':'KeyE')}
      if(name==='load')g.reload()
      if(el&&name!=='scope')el.classList.add('pressed')
      this.fingers.set(e.pointerId,finger)
      if(game.hasPointerCapture(e.pointerId)||e.isTrusted)game.setPointerCapture(e.pointerId)
      move(e)
    })
    on(game,'pointermove',move)
    const release=e=>{
      const finger=this.fingers.get(e.pointerId)
      if(!finger)return
      if(finger.name==='pad')this.center()
      if(finger.name==='shoot')keys.delete('Fire')
      if(finger.name==='use')keys.delete(siege?'KeyF':'KeyE')
      if(finger.name!=='scope')$(finger.name)?.classList.remove('pressed')
      this.fingers.delete(e.pointerId)
    }
    for(const ev of ['pointerup','pointercancel','lostpointercapture'])on(game,ev,release)
  }
  menuCursor(){return this.g.choosing||this.g.plans||!!this.hud.br?.panel||this.g.phase==='buy'||this.g.mode==='dm'&&!this.g.player.alive}
  lock(){
    if(!this.touch&&!document.pointerLockElement){
      try{document.body.requestPointerLock?.()?.catch(()=>{})}catch{}
    }
  }
  start(touch){this.touch=touch;this.enabled=true;this.lock();document.activeElement?.blur()}
  center(){this.stick.x=this.stick.y=0;$('knob').style.transform=''}
  stop(){
    this.enabled=this.locked=this.drag=this.tap=this.scope=false
    this.keys.clear();this.fingers.clear();this.center()
    this.hud.stats=false
    this.hud.br?.close()
    $('buyPointer').style.display='none'
    document.querySelectorAll('#touch .pressed').forEach(e=>e.classList.remove('pressed'))
    document.exitPointerLock?.()
  }
  dispose(){this.stop();this.inputs.abort()}
  read(){
    const unit=this.g.player,monitor=unit.reconId!=null
    if(!unit.alive||unit!==this.unit||this.monitor!==monitor||this.g.phase==='end'){
      this.resetPose()
      this.unit=unit;this.monitor=monitor
    }
    const down=k=>this.keys.has(k)
    this.hud.stats=down('Tab')
    const cursor=$('buyPointer')
    if(this.menuCursor()&&this.locked&&!this.touch){
      cursor.style.display='block';cursor.style.transform='translate('+this.mx+'px,'+this.my+'px)'
    }else if(cursor.style.display!=='none')cursor.style.display='none'
    if(this.g.choosing||this.g.plans){this.keys.clear();this.tap=false;return {}}
    if(this.hud.br?.panel)return {}
    const input={forward:down('KeyW')-down('KeyS')-this.stick.y,right:down('KeyD')-down('KeyA')+this.stick.x,
      aim:!unit.install&&(this.scope||down('Aim')),walk:down('AltLeft')||down('AltRight'),sprint:down('ShiftLeft')||down('ShiftRight'),lean:down('KeyE')-down('KeyQ'),use:this.g.mode==='siege'?down('KeyF'):this.g.mode!=='br'&&down('KeyE'),fire:this.tap||down('Fire')}
    this.tap=false
    return input
  }
}

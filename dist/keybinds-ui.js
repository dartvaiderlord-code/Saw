import {bindings,bind,keyName,bindable,resetBindings} from './bindings.js'

const instructions='Выберите действие и нажмите клавишу или кнопку мыши. Занятые клавиши поменяются местами.'
const headings={KeyW:'Движение',Mouse0:'Оружие',KeyE:'Действия',KeyF:'Действия',Digit1:'Быстрый выбор'}

export function bindingPanel(root,opts,save){
  const list=root.querySelector('.bindingList'),status=root.querySelector('[role=status]')
  let mode='siege',pending=null
  const modes=root.querySelectorAll('[data-profile]')
  function render(message=instructions){
    pending=null
    status.textContent=message
    for(const b of modes){
      const active=b.dataset.profile===mode
      b.setAttribute('aria-pressed',String(active))
      b.classList.toggle('selected',active)
    }
    list.replaceChildren()
    for(const {code,label,physical} of bindings(opts,mode)){
      const heading=headings[code]
      if(heading&&!(mode==='siege'?['KeyE','Digit1']:['KeyF']).includes(code)){
        const title=document.createElement('div')
        title.className='subhead'
        title.textContent=heading
        list.append(title)
      }
      const b=document.createElement('button'),key=document.createElement('kbd')
      b.type='button';b.dataset.bind=code
      key.textContent=keyName(physical)
      b.append(label,key)
      b.onclick=()=>{
        if(pending===b)return assign('Mouse0')
        cancel()
        pending=b
        b.classList.add('listening')
        key.textContent='…'
        status.textContent=label+' · Нажмите клавишу или кнопку мыши. Esc отменяет ввод.'
      }
      list.append(b)
    }
  }
  function cancel(){
    if(!pending)return
    const current=bindings(opts,mode).find(r=>r.code===pending.dataset.bind)
    pending.querySelector('kbd').textContent=keyName(current.physical)
    pending.classList.remove('listening')
    pending=null
    status.textContent=instructions
  }
  function assign(physical){
    if(!bindable(physical)){
      status.textContent='Эта клавиша зарезервирована. Выберите другую или нажмите Esc.'
      return
    }
    const code=pending.dataset.bind
    const rows=bindings(opts,mode),old=rows.find(r=>r.code===code)
    const swap=rows.find(r=>r.code!==code&&keyName(r.physical)===keyName(physical))
    bind(opts,mode,code,physical)
    const message=old.label+' · '+keyName(physical)+(swap?'   /   '+swap.label+' · '+keyName(old.physical):'')
    save()
    render(message)
    list.querySelector('[data-bind="'+code+'"]').focus({preventScroll:true})
  }
  for(const b of modes)b.onclick=()=>{
    mode=b.dataset.profile
    render()
    root.parentElement.scrollTop=0
  }
  window.addEventListener('keydown',e=>{
    if(!pending)return
    e.preventDefault();e.stopImmediatePropagation()
    if(e.repeat)return
    if(e.code==='Escape')cancel()
    else assign(e.code)
  },true)
  window.addEventListener('mousedown',e=>{
    if(!pending)return
    if(e.button===0){
      // The follow-up click either binds LMB, selects another row or navigates.
      if(e.target.closest('button')===pending)return
      if(e.target.closest('button')||!root.contains(e.target))return cancel()
    }
    e.preventDefault();e.stopImmediatePropagation()
    assign('Mouse'+e.button)
  },true)
  window.addEventListener('blur',cancel)
  render()
  return {
    cancel,
    reset(){
      resetBindings(opts,mode)
      render('Для этого профиля восстановлены стандартные клавиши.')
      save()
    }
  }
}

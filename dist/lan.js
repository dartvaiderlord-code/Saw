// Local package only. The relay pairs each guest exclusively with the owner.
// Neither STUN nor a secure browser context is needed for a private LAN.
export function enterLAN(win,code,{ready,accept,leave,receive,lost}){
  const ws=new win.WebSocket('ws://'+win.location.host+'/bw14/'+(code||'create'))
  const peers=new Map(),encoder=new TextEncoder()
  let done=false
  // Keep an idle lobby or a match paused by the owner alive.
  const heartbeat=setInterval(()=>{if(ws.readyState===1)ws.send('.')},40000)
  const timeout=setTimeout(()=>end(false),9000)
  function end(quiet){
    if(done)return
    done=true
    clearInterval(heartbeat)
    clearTimeout(timeout)
    ws.close()
    peers.clear()
    if(!quiet)lost()
  }
  ws.onclose=()=>end(false)
  ws.onmessage=({data})=>{
    if(done||typeof data!=='string')return
    if(data[0]==='='){
      clearTimeout(timeout)
      ready(data.slice(1))
      return
    }
    if(data[0]==='+'){
      clearTimeout(timeout)
      const id=data.slice(1)
      const p={wire:{
        get open(){return ws.readyState===1&&peers.has(id)},
        get buffered(){return ws.bufferedAmount/Math.max(1,peers.size)},
        send(frame){
          if(!this.open)return false
          const payload=id+'|'+JSON.stringify(frame)
          if(encoder.encode(payload).length>65000)return false
          ws.send(payload)
          return true
        },
        close(quiet=true){
          if(!peers.delete(id))return
          if(ws.readyState===1)ws.send('-'+id)
          if(!quiet)leave(p)
        }
      }}
      peers.set(id,p)
      accept(p)
      return
    }
    if(data[0]==='-'){
      const id=data.slice(1),p=peers.get(id)
      if(p){peers.delete(id);leave(p)}
      return
    }
    const i=data.indexOf('|'),p=peers.get(data.slice(0,i))
    if(!p||i<1)return
    let m
    try{m=JSON.parse(data.slice(i+1),(_,v)=>typeof v==='string'?v.replace(/[<>&]/g,''):v)}catch{return}
    if(m&&typeof m==='object')receive(p,m)
  }
  return {close(){end(true)},lock(){if(ws.readyState===1)ws.send('!')}}
}

// Invite and reply include the data channel fingerprints and gathered ICE
// candidates. They are exchanged by the participants, never stored by the game.
const prefix='BW14.'
const clean=x=>x.trim().split('#join=').at(-1)
async function code(sdp){
  const bytes=new TextEncoder().encode(sdp)
  if(!globalThis.CompressionStream)return prefix+'p'+btoa(sdp)
  const stream=new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))
  const packed=new Uint8Array(await new Response(stream).arrayBuffer())
  return prefix+'z'+btoa(String.fromCharCode(...packed)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
}
async function unpack(input,type){
  const text=clean(input)
  if(!text.startsWith(prefix)||text.length>16000)throw Error('Неверный код соединения')
  const data=atob(text.slice(prefix.length+1).replaceAll('-','+').replaceAll('_','/'))
  let sdp=data
  if(text[prefix.length]==='z'){
    const bytes=Uint8Array.from(data,x=>x.charCodeAt(0))
    const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
    const chunks=[]
    let size=0
    for(;;){
      const next=await reader.read()
      if(next.done)break
      size+=next.value.length
      if(size>32000){reader.cancel();throw Error('Повреждён код')}
      chunks.push(next.value)
    }
    sdp=await new Blob(chunks).text()
  }
  if(!sdp.startsWith('v=0')||!sdp.includes('m=application ')||/m=(audio|video) /.test(sdp))throw Error('Неверный формат')
  return {sdp,type}
}
export function link({internet=true,onopen=()=>{},onmessage=()=>{},onclose=()=>{}}={}){
  const pc=new RTCPeerConnection({iceServers:internet?[{urls:'stun:stun.cloudflare.com:3478'}]:[]})
  let channel,closed=false,started=false,watch
  function close(silent=true){
    if(closed)return
    closed=true;clearTimeout(watch)
    channel?.close();pc.close()
    if(!silent)onclose(started)
  }
  function bind(c){
    if(channel||closed)return c.close()
    channel=c
    c.onopen=()=>{if(!closed){clearTimeout(watch);started=true;onopen()}}
    c.onmessage=e=>{
      if(typeof e.data!=='string'||e.data.length>65000)return
      let msg
      try{msg=JSON.parse(e.data,(_,v)=>typeof v==='string'?v.replace(/[<>&]/g,''):v)}catch{return}
      if(msg&&typeof msg==='object')onmessage(msg)
    }
    c.onclose=()=>close(false)
  }
  pc.onconnectionstatechange=()=>{if(pc.connectionState==='failed')close(false)}
  pc.ondatachannel=e=>bind(e.channel)
  async function gather(description){
    await pc.setLocalDescription(description)
    if(pc.iceGatheringState!=='complete')await new Promise(resolve=>{
      const done=()=>{clearTimeout(timeout);pc.onicegatheringstatechange=null;resolve()}
      const timeout=setTimeout(done,5500)
      pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete')done()}
    })
    if(closed)throw Error('Соединение закрыто')
    if(!pc.localDescription.sdp.includes('a=candidate:'))throw Error('Нет доступных сетевых адресов WebRTC')
    return code(pc.localDescription.sdp)
  }
  return {
    close,
    get open(){return !closed&&channel?.readyState==='open'},
    get buffered(){return channel?.bufferedAmount??0},
    send(data){
      if(!this.open)return false
      const text=JSON.stringify(data)
      if(new TextEncoder().encode(text).length>64000)return false
      try{channel.send(text);return true}catch{return false}
    },
    async invite(){bind(pc.createDataChannel('breakwater-v14',{ordered:true}));return gather(await pc.createOffer())},
    async join(input){await pc.setRemoteDescription(await unpack(input,'offer'));return gather(await pc.createAnswer())},
    async confirm(input){
      await pc.setRemoteDescription(await unpack(input,'answer'))
      watch=setTimeout(()=>{if(!started)close(false)},22000)
    }
  }
}

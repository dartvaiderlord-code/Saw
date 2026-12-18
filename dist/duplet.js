// Shared poses for the side-by-side action. The two barrels and the wooden
// forend rock together around the transverse pin below the chambers.
import {GLTFLoader} from './lib/addons/loaders/GLTFLoader.js'
let cache
export async function duplet(){
  return cache ||= new GLTFLoader().loadAsync(new URL('./assets/duplet.glb',import.meta.url).href)
    .then(gltf=>Object.fromEntries(gltf.scene.children.map(n=>[n.name,n.geometry])))
}
const ease=(t,a,b)=>{
  const u=Math.max(0,Math.min(1,(t-a)/(b-a)))
  return u*u*(3-2*u)
}
export function hingeBarrels(mesh,p,inspect=0){
  const fraction=Math.max(ease(p,.1,.23)-ease(p,.81,.9),inspect)
  mesh.rotation.x=-.725*fraction
  mesh.position.set(0,.028,-.168).applyQuaternion(mesh.quaternion).negate()
  mesh.position.y+=.028
  mesh.position.z-=.168
  return fraction
}
export function serviceGrip(p){
  return ease(p,.21,.349)-ease(p,.704,.808)
}
// The first cartridge left in a partly loaded pair stays in its chamber.
// Spent hulls eject as the barrels open. New cartridges travel in together.
export function cartridgePose(mesh,side,a,p,inspect){
  const chamber=side<0?0:1
  const keep=chamber<a.ammo
  const feed=chamber<a.ammo+(a.reserve??2)
  const enter=p>.36
  const travel=ease(p,.365,.545)
  const push=ease(p,.543,.672)
  const eject=ease(p,.191,.24)
  mesh.visible=(p>.095&&p<.91||inspect>0)&&(keep||(enter?feed:p<.24&&p>0))
  mesh.position.set(side*.016,.058,-.119)
  mesh.rotation.set(0,0,0)
  if(!keep&&enter){
    mesh.position.x-=.143*(1-travel)
    mesh.position.y-=.157*(1-travel)
    mesh.position.z+=.083*(1-push)+.064*(1-travel)
    mesh.rotation.set(.64*(1-travel),-.48*(1-travel),.41*(1-push))
  }else if(!keep)mesh.position.z+=.016*eject
}

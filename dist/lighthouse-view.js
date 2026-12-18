import * as T from './lib/three.module.min.js'
import {Layer,panels,shatter,contact,printShop,lightField} from './bastion-view.js'
import {radiance} from './bastion-light.js'
import {marineAtlas,wetSurface} from './lighthouse-shader.js'
import {marineArt} from './lighthouse-art.js'
import {coast} from './lighthouse-coast.js'

// The station's collider layout is the single source for artwork, probes,
// paint wear and fracture meshes. A new round only rebuilds mutable pieces.
export async function createLighthouse(scene,map,quality){
  const textures=await marineAtlas(),previous=scene.background,oldFog=scene.fog
  const group=new T.Group(),sun=new T.DirectionalLight(0xffd3a9,1.572)
  const sky=new T.HemisphereLight(0xc0dbff,0xb6b8be,1.313)
  const fog=new T.Fog(0x8293a0,27,135)
  sun.position.set(-44,27,-35)
  Object.assign(sun.shadow.camera,{left:-58,right:58,top:58,bottom:-58,near:.1,far:149})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(3072,3072)
  sun.shadow.normalBias=.021;sun.shadow.bias=-.00015
  group.add(sun,sky,sun.target)
  let seed=17142
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const lights=[],labels=printShop(),clock={value:0},tier={value:+!!quality}
  const {t,lit,signs}=marineArt(map,rand,labels,lights)
  const horizon=new Layer(),weather=coast(group,horizon,lit,textures,clock,tier,rand)
  const lamps=lightField(lights),actorField=radiance(map,lights),stains=contact(map)
  const mat=wetSurface(textures,stains,actorField,clock,tier)
  const lampMat=new T.MeshBasicMaterial({vertexColors:true,color:new T.Color(3.47,3.47,3.47)})
  const markerMat=new T.MeshBasicMaterial({vertexColors:true})
  t.draw(group,mat);horizon.draw(group,mat,false,true);lit.draw(group,lampMat,false,true)
  signs.finish(group)
  const atlas=labels.finish(group),bits=shatter(group)
  let active=map,site=map.site,revision=map.revision,parts=panels(group,map,mat,markerMat)
  function setQuality(on){
    sun.castShadow=!!on;tier.value=+!!on
    if(!on&&sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null}
  }
  function setDistance(metres){
    const d=Math.min(220,Math.max(45,metres))
    fog.near=Math.min(26,d*.451);fog.far=Math.min(117,d*.994)
  }
  setQuality(quality);setDistance(quality?150:70)
  scene.add(group);scene.fog=fog;scene.background=new T.Color(0x8293a0)
  return {group,sun,lamps,actorField,setDistance,setQuality,
    update(dt,camera,g){
      clock.value+=dt;weather(g)
      if(active!==g.map||site!==g.map.site){
        parts.dispose();bits.reset()
        active=g.map;site=active.site;revision=active.revision
        parts=panels(group,active,mat,markerMat)
      }else if(active.revision!==revision){
        parts.update(g,bits);revision=active.revision
      }
      parts.advance(g);parts.animate(dt);bits.tick(dt,g)
    },
    dispose(){
      parts.dispose();bits.dispose()
      group.removeFromParent();scene.background=previous;scene.fog=oldFog
      const materials=new Set([mat,lampMat,markerMat])
      group.traverse(o=>{
        if(!o.geometry)return
        o.geometry.dispose();materials.add(o.material)
      })
      for(const m of materials)m.dispose()
      signs.dispose();sun.dispose();lamps.dispose();actorField.dispose();atlas.dispose();stains.dispose()
      for(const tex of Object.values(textures))tex.value.dispose()
    }}
}

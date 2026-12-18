// Island-specific scene layers. All distances are in world metres.
import * as T from './lib/three.module.min.js'
import {createTransit} from './transit.js'
import * as units from './actors.js'
const v=new T.Vector3(),up=new T.Vector3(0,1,0)
const TAU=Math.PI*2
function curtain(){
  const m=new T.ShaderMaterial({
    side:T.DoubleSide,depthWrite:false,forceSinglePass:true,transparent:true,
    uniforms:{tick:{value:0},radius:{value:1}},
    vertexShader:`
      varying vec2 uv0;
      varying float dist;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        uv0=uv;
        dist=length(p.xyz);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      uniform float tick;
      uniform float radius;
      varying vec2 uv0;
      varying float dist;
      float hash(vec2 x){
        return fract(52.982*fract(dot(x,vec2(.06711056,.00583715))));
      }
      float noise(vec2 p){
        vec2 i=floor(p),x=fract(p);
        x=x*x*(3.-2.*x);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),x.x),
                   mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),x.x),x.y);
      }
      void main(){
        // Fade the energy barrier into the landscape. Far away, a
        // subpixel spark used to alias into a vertical line across the sky.
        float close=1.-smoothstep(47.,250.,dist);
        float fade=1.-smoothstep(160.,860.,dist);
        if(fade<=0.)discard;
        vec2 p=vec2(uv0.x*ceil(radius*.146),uv0.y*23.);
        float sky=1.-smoothstep(.18,.73,uv0.y);
        float mist=noise(p*vec2(.47,.58)+vec2(.19,.33)*tick);
        float curl=noise(p*vec2(.86,1.4)+vec2(-.17,.23)*tick);
        float wave=p.x+curl*.63+mist+.14*noise(vec2(p.x*.5,p.y*6.+tick))-.18*tick;
        float arc=abs(fract(wave)-.5);
        float width=max(.031,fwidth(wave));
        float sparks=close*(1.-smoothstep(.009,width+.013,arc))*smoothstep(.43,.91,mist);
        vec3 colour=mix(vec3(.013,.113,.57),vec3(.043,.61,1.65),mist)+sparks*1.58;
        gl_FragColor=vec4(colour,clamp((.16+.32*mist+.56*sparks)*sky*fade,0.,.87));
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.Mesh(new T.CylinderGeometry(1,1,700,256,1,true),m)
  mesh.renderOrder=2
  return mesh
}

function drops(root,models){
  const all=[],pose=new T.Object3D(),resources=new Set()
  const physical=new T.MeshStandardMaterial({roughness:.72,metalness:.17})
  const weapon=new T.MeshStandardMaterial({vertexColors:true,roughness:.49,metalness:.31,color:0x8c8984})
  const shade=new T.MeshBasicMaterial({color:0x101006,transparent:true,depthWrite:false,opacity:.42})
  const beacon=new T.MeshBasicMaterial({color:0xffdda2,transparent:true,opacity:.8,depthWrite:false})
  function batch(geom,mat=physical,num=800,own=true){
    const model=new T.InstancedMesh(geom,mat,num)
    model.count=0;model.frustumCulled=false;model.instanceMatrix.setUsage(T.DynamicDrawUsage)
    if(own)resources.add(geom)
    resources.add(mat)
    all.push(model);root.add(model);return model
  }
  const box=batch(new T.BoxGeometry(),physical,1600)
  const disk=batch(new T.CircleGeometry(1,14),shade)
  const helm=batch(new T.SphereGeometry(1,15,8,0,TAU,0,1.91))
  const pin=batch(new T.OctahedronGeometry(),beacon,128)
  const guns=Array.from({length:11},(_,i)=>models['Distant'+i]&&batch(models['Distant'+i],weapon,32,false))
  const tint=new T.Color()
  function push(mesh,x,y,z,w,h,d,colour,yaw=0,rx=0,rz=0){
    if(mesh.count>=mesh.instanceMatrix.count)return
    pose.position.set(x,y,z);pose.rotation.set(rx,yaw,rz,'YXZ');pose.scale.set(w,h,d);pose.updateMatrix()
    if(colour!=null)mesh.setColorAt(mesh.count,tint.setHex(colour))
    mesh.setMatrixAt(mesh.count++,pose.matrix)
  }
  const paint=[0x4f5741,0x6f7a46,0x455971,0x3a3431]
  const ammo={'762':0x956842,'556':0x53874c,'792':0x5c793c,'57':0x5b8196,'357':0xb2955b,'9mm':0xb78732,'12g':0xa52e20,rocket:0x6b7548}
  function update(dt,c,g){
    for(const m of all)m.count=0
    if(!g.loot)return
    const p=c.position
    if(p.y-g.map.ground(p.x,p.z)<67)for(const pile of g.loot.around(p,48)){
      const {id,x,y,z,items}=pile
      const d2=(x-p.x)**2+(z-p.z)**2
      const stash=pile.biome==='cache'
      const dark=0x1c221d,trim=0xa19261
      if(stash){
        push(box,x,y+.14,z,.74,.28,.44,0x5a4937)
        for(const dx of [-.24,.24])push(box,x+dx,y+.146,z,.062,.297,.46,dark)
        push(box,x,y+.2,z+.225,.12,.074,.025,trim)
      }else for(let i=0;i<Math.min(items.length,5);i++){
        const item=items[i],angle=id*1.35+i*2.399
        const xx=x+Math.cos(angle)*.35,zz=z+Math.sin(angle)*.35
        const col=paint[item.tier||0]
        const by=y+.028
        if(item.kind==='weapon'&&guns[item.gun]){
          push(guns[item.gun],xx,by+.045,zz,1,1,1,null,angle,0,Math.PI/2)
        }else if(item.kind==='helmet'){
          push(helm,xx,by+.038,zz,.164,.147,.152,col)
          push(box,xx,by+.031,zz-.14,.24,.052,.052,dark)
          push(box,xx,by+.18,zz,.072,.013,.08,dark)
        }else if(item.kind==='vest'||item.kind==='pack'){
          push(box,xx,by+.069,zz,.36,.145,.461,col)
          for(const dx of [-.115,.115]){
            push(box,xx+dx,by+.12,zz,.047,.065,.477,dark)
            push(box,xx+dx,by+.146,zz+.21,.081,.018,.041,trim)
          }
          push(box,xx,by+.172,zz,.229,.071,.226,col)
        }else if(item.kind==='med'){
          push(box,xx,by+.074,zz,.304,.155,.215,0xe7dfbb)
          for(const s of [0,1])push(box,xx,by+.155,zz,s?.126:.043,.01,s?.043:.126,0xb21d17)
        }else{
          push(box,xx,by+.059,zz,.245,.115,.164,ammo[item.cal]||col)
          push(box,xx,by+.118,zz,.108,.01,.127,0xeac997)
          for(const dx of [-.09,.09])push(box,xx+dx,by+.105,zz,.023,.042,.166,dark)
        }
        push(disk,xx,by-.006,zz,.22,.263,1,null,0,-Math.PI/2)
      }
      if(d2<650){
        const f=1+.24*Math.sin(g.elapsed*3+id)
        push(pin,x,y+.57+.04*f,z,.039*f,.078*f,.039*f,null,g.elapsed*1.6)
      }
    }
    for(const m of all){
      m.visible=m.count>0
      if(!m.visible)continue
      m.instanceMatrix.needsUpdate=true
      if(m.instanceColor)m.instanceColor.needsUpdate=true
    }
  }
  return {update,dispose(){for(const m of all)m.dispose();for(const r of resources)r.dispose()}}
}

export async function skyfall(scene){
  const root=new T.Group();scene.add(root)
  const wall=curtain();root.add(wall)
  const transit=createTransit(root),gear=drops(root,await units.geometry())
  return {update(dt,c,g,q){
    const z=g.zone
    wall.visible=z.r>0&&z.r<1670
    wall.scale.set(z.r,1,z.r)
    wall.position.set(z.x,331,z.z)
    wall.material.uniforms.radius.value=z.r
    wall.material.uniforms.tick.value=g.elapsed
    gear.update(dt,c,g);transit.update(dt,c,g,q)
  },dispose(){
    root.removeFromParent()
    transit.dispose();gear.dispose()
    wall.material.dispose();wall.geometry.dispose()
  }}
}

// Projectiles are a separate layer because the range also has a launcher.
export function ordnance(scene){
  const geo=new T.CylinderGeometry(.036,.066,.69,10),mat=new T.MeshStandardMaterial({color:0x777856,metalness:.48})
  const body=new T.InstancedMesh(geo,mat,72)
  const trail=new T.InstancedMesh(new T.IcosahedronGeometry(.14,0),
    new T.MeshBasicMaterial({color:0xcaab84,opacity:.086,depthWrite:false,transparent:true}),660)
  body.frustumCulled=trail.frustumCulled=false
  scene.add(body,trail)
  const pose=new T.Object3D()
  return g=>{
    body.count=trail.count=0
    for(const r of g.rockets||[]){
      v.set(r.vx,r.vy,r.vz).normalize()
      pose.position.set(r.x,r.y,r.z);pose.quaternion.setFromUnitVectors(up,v);pose.scale.set(1,1,1);pose.updateMatrix()
      body.setMatrixAt(body.count++,pose.matrix)
      for(let i=1;i<=10;i++){
        pose.position.addScaledVector(v,-.78)
        pose.scale.set(.32+i*.18,1.4+.17*i,.32+i*.18)
        pose.updateMatrix()
        trail.setMatrixAt(trail.count++,pose.matrix)
      }
    }
    body.visible=trail.visible=body.count>0
    if(body.count)body.instanceMatrix.needsUpdate=trail.instanceMatrix.needsUpdate=true
  }
}

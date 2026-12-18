import {Group,InstancedMesh,MeshDepthMaterial,RGBADepthPacking,BackSide} from './lib/three.module.min.js'

// Called after the first frame, while loading still covers the view. At that
// point the rigs exist and the map has decided which lights are active.
// Compile one example of each normally hidden material without reparenting
// scene objects, advancing the simulation or drawing any extra frames.
export async function prewarm(world){
  const {renderer,camera,scene,actors,fx,grade}=world
  const rig=actors?.rigs?.[0]
  if(!rig||!fx||!renderer?.compile)return
  const {wounds,marks,burst,debris}=fx
  const part=wounds.organs.meshes.heart
  const batch=new Group()
  batch.children.push(rig.breach,rig.stumps.head,wounds.strands.mesh,wounds.meat,
    part,marks.mesh,burst.mesh,...debris.groups.map(o=>o.mesh))
  const parallel=renderer.compileAsync&&renderer.extensions?.has('KHR_parallel_shader_compile')
  const prepare=(node,environment)=>parallel
    ?renderer.compileAsync(node,camera,environment):renderer.compile(node,camera,environment)
  // Output encoding is part of the shader key. Match the scene pass and
  // restore the previous binding before yielding to the UI.
  const target=renderer.getRenderTarget()
  try{
    renderer.setRenderTarget(grade?.base??null)
    const tasks=[prepare(batch,scene)]
    if(grade){
      // The shadow pass uses instanced depth with no fog but the same lights.
      if(!part.customDepthMaterial){
        const depth=new MeshDepthMaterial({depthPacking:RGBADepthPacking,side:BackSide})
        part.customDepthMaterial=depth
        part.material.addEventListener('dispose',()=>depth.dispose())
      }
      const lights=new Group()
      scene.traverseVisible(o=>{if(o.isLight)lights.children.push(o)})
      tasks.push(prepare(new InstancedMesh(part.geometry,part.customDepthMaterial,0),lights))
    }
    return Promise.all(tasks)
  }finally{
    renderer.setRenderTarget(target)
    batch.children.length=0
  }
}

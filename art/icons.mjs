// Orthographic silhouettes of the weapons for the loadout menu.
import {GLTFLoader} from '../dist/lib/addons/loaders/GLTFLoader.js'
import {readFile,writeFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
const {createCanvas}=createRequire(import.meta.url)('@napi-rs/canvas')
const original=await readFile(new URL('../dist/assets/arsenal.glb',import.meta.url))
const {scene}=await new GLTFLoader().parseAsync(original.buffer.slice(original.byteOffset,original.byteOffset+original.byteLength),'')
const pair=await readFile(new URL('../dist/assets/duplet.glb',import.meta.url))
const duplet=await new GLTFLoader().parseAsync(pair.buffer.slice(pair.byteOffset,pair.byteOffset+pair.byteLength),'')
for(let i=process.argv.includes('--duplet')?10:0;i<11;i++){
  const canvas=createCanvas(486,150),ctx=canvas.getContext('2d')
  ctx.fillStyle='#fffbf0'
  const names=['Gun'+i,...[
    ['Slide','PistolMag'],['Magazine','Bolt'],['MagazineHeavy','Bolt'],
    ['Cover','AmmoBox','Belt','PKBolt'],['Pump'],['AKMag','AKBolt'],
    ['Cylinder','Hammer'],['PDWMag','PDWGlass','PDWBolt'],
    ['KarBolt'],['Rocket','RPGHammer'],['Breech10','Latch10']
  ][i]]
  const parts=names.map(id=>(i===10?duplet.scene:scene).getObjectByName(id).geometry)
  const bounds=parts.map(g=>{g.computeBoundingBox();return g.boundingBox})
  const box=bounds.reduce((a,b)=>a.union(b),bounds[0].clone())
  const z=(box.min.z+box.max.z)*.5,y=(box.min.y+box.max.y)*.5
  const factor=Math.min(466/(box.max.z-box.min.z),144/(box.max.y-box.min.y))
  for(const geo of parts){
    const idx=geo.index.array,attr=geo.attributes.position
    for(let i=0;i<idx.length;i+=3){
      ctx.beginPath()
      for(let j=0;j<3;j++){
        const k=idx[i+j]
        ctx.lineTo(243+factor*(attr.getZ(k)-z),75-factor*(y-attr.getY(k))*-1)
      }
      ctx.fill()
      ctx.lineWidth=.8
      ctx.strokeStyle=ctx.fillStyle
      ctx.stroke()
    }
  }
  await writeFile(new URL('../dist/assets/gun-'+i+'.png',import.meta.url),canvas.toBuffer('image/png'))
}

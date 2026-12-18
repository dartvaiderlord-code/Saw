import fs from 'node:fs/promises'
import path from 'node:path'
import {createCanvas,loadImage,GlobalFonts} from '@napi-rs/canvas'
import * as T from '../../dist/lib/three.module.min.js'

// Adapter for the GLTF and texture readers. Only local, bundled assets
// can be addressed. Nothing here opens a network listener or a browser.
export function platform(){
  const canvas=()=>createCanvas(1,1)
  globalThis.document={createElement:canvas,createElementNS:canvas}
  globalThis.window=globalThis.self=globalThis
  globalThis.devicePixelRatio=1
  globalThis.ProgressEvent=class{constructor(type,opts){Object.assign(this,{type},opts)}}
  globalThis.fetch=async req=>new Response(await fs.readFile(new URL(req.url||req)))
  T.TextureLoader.prototype.loadAsync=async url=>{
    const image=await loadImage(await fs.readFile(new URL(url)))
    const out=createCanvas(image.width,image.height)
    out.getContext('2d').drawImage(image,0,0)
    return new T.CanvasTexture(out)
  }
  for(const [alias,id] of [['Brand','brand'],['Cond','oswald'],['Base','base'],['Mono','mono']])
    GlobalFonts.registerFromPath(path.join(__dirname,'assets',id+'.ttf'),alias)
}
export function size(w,h){
  globalThis.innerWidth=w
  globalThis.innerHeight=h
}
export function renderSurface(hwnd,w,h){
  size(w,h)
  const raw=require('./gles.node').createWebGLRenderingContext({
    width:w,height:h,majorVersion:3,minorVersion:0,hwnd
  })
  // Three.js expects object handles, overloads accepting a canvas source,
  // and WebGL offsets in array elements. ANGLE takes a byte view instead.
  const cache=Object.create(null)
  const gl=new Proxy(cache,{get:(t,k)=>{
    if(k in t)return t[k]
    if(typeof raw[k]==='function')return t[k]=raw[k].bind(raw)
    return raw[k]
  }})
  gl.createFramebuffer=()=>({id:raw.createFramebuffer()})
  gl.bindFramebuffer=(kind,f)=>raw.bindFramebuffer(kind,f?.id??f)
  gl.deleteFramebuffer=f=>raw.deleteFramebuffer(f?.id??f)
  gl.getParameter=p=>p===gl.VERSION?'WebGL 2.0 ('+raw.getParameter(p)+')':raw.getParameter(p)
  gl.texSubImage2D=(...args)=>{
    const src=args.at(-1)
    if(src?.getContext){
      const w=src.width,h=src.height
      const pixels=src.getContext('2d').getImageData(0,0,w,h).data
      return raw.texSubImage2D(...args.slice(0,4),w,h,...args.slice(-3,-1),new Uint8Array(pixels.buffer,pixels.byteOffset,pixels.byteLength))
    }
    return raw.texSubImage2D(...args)
  }
  gl.bufferSubData=(target,dst,src,off,count)=>raw.bufferSubData(target,dst,off==null?src:src.subarray(off,count?off+count:undefined))
  const canvas={width:w,height:h,style:{},addEventListener(){},removeEventListener(){},setAttribute(){},getContext:()=>gl}
  return {gl,canvas}
}

// A single transparent quad is composited after the world pass, directly
// into the current native back buffer. Keep 3D resolution independent.
export function overlay(renderer){
  const canvas=createCanvas(1280,720),c=canvas.getContext('2d')
  const tex=new T.CanvasTexture(canvas)
  tex.minFilter=tex.magFilter=T.LinearFilter
  tex.generateMipmaps=false
  tex.colorSpace=T.SRGBColorSpace
  tex.flipY=false
  tex.repeat.y=-1
  tex.offset.y=1
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,2)
  const mat=new T.MeshBasicMaterial({map:tex,depthTest:false,depthWrite:false,transparent:true,toneMapped:false})
  scene.add(new T.Mesh(new T.PlaneGeometry(2,2),mat))
  return {c,draw(){
    tex.needsUpdate=true
    renderer.setRenderTarget(null)
    renderer.render(scene,camera)
  }}
}

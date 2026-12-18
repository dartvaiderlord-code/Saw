// Technical panels share one atlas. Each plot, buoy, depth chart and serial
// number is drawn locally so the station works offline and in the native build.
import * as T from './lib/three.module.min.js'
import {Layer} from './bastion-view.js'

export function marinePrints(rand){
  const sheet=document.createElement('canvas'),layer=new Layer()
  sheet.width=2048;sheet.height=1536
  const c=sheet.getContext('2d')
  const labels=['РЕЙД  /  17','СТАНЦИЯ  М-17','ЭВАКУАЦИЯ','ГЛУБИНЫ','ШТОРМ  /  08','СЕВЕРНЫЙ МОЛ',
    'ГИДРОФОН  /  04','АПТЕЧКА','НАВИГАЦИЯ','БЕЗОПАСНОСТЬ','РАССОЛ','ХРАНИЛИЩЕ']
  const dark='#142d39',light='#e7e4c9',red='#bc482f',yellow='#eead4e',mint='#85ebc5'
  const text=(s,x,y,sz,col,face='Cond')=>{
    c.fillStyle=col;c.font='bold '+sz+'px '+face+', sans-serif';c.fillText(s,x,y,462)
  }
  const rect=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)}
  function path(points,col,size=2){
    c.beginPath();for(const [x,y] of points)c.lineTo(x,y)
    c.strokeStyle=col;c.lineWidth=size;c.stroke()
  }
  function ring(x,y,r,width,col){
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.strokeStyle=col;c.lineWidth=width;c.stroke()
  }
  for(const [id,title] of labels.entries()){
    c.save();c.translate((id%4)*512,Math.floor(id/4)*512)
    c.beginPath();c.rect(0,0,512,512);c.clip()
    const bg=[dark,'#f1e8ce',red,'#e1d7af',dark,'#236c72',dark,'#217c63','#c4d2cc',yellow,'#2d6585','#d1d1b3'][id]
    const ink=[1,3,8,9,11].includes(id)?dark:light
    rect(0,0,512,512,bg);rect(21,69,470,3,ink)
    text(title,22,57,39,ink)
    if(id===1||id===5){
      rect(0,347,512,165,dark)
      for(let j=0;j<8;j++){
        const w=52-j*3
        rect(258-w,317-j*25,w*2,26,j%3?red:dark)
      }
      rect(201,129,114,11,dark);rect(223,94,70,37,dark);rect(237,99,42,30,yellow)
      path([[239,107],[16,85],[16,121],[239,117]],yellow,4)
      for(let j=0;j<6;j++)path(Array.from({length:80},(_,i)=>[i*7,341+j*19+Math.sin(i*.27+j*.5)*(i%9+8)]),light,5)
    }else if(id===2||id===7||id===9){
      if(id===7){
        rect(207,122,98,286,light);rect(113,216,286,98,light)
      }else if(id===2){
        rect(105,236,255,36,light);path([[260,136],[383,254],[260,372]],light,34)
      }else{
        ring(256,247,118,71,ink)
        for(let i=0;i<4;i++){c.save();c.translate(256,247);c.rotate(Math.PI*.5*(i+.5));rect(-26,82,52,73,light);c.restore()}
      }
      text(['СПАСАТЕЛЬНЫЙ ПОСТ','ПЕРВАЯ ПОМОЩЬ','КРУГ НА ВОДУ'][id===2?0:id===7?1:2],37,438,23,ink)
    }else if(id===3||id===8||id===11){
      for(let j=0;j<17;j++){
        path([[j*31,77],[j*31,448]],'#3855684b',1)
        path([[0,79+j*23],[512,79+j*23]],'#3855684b',1)
      }
      for(let j=0;j<23;j++){
        const pts=[]
        for(let i=0;i<=120;i++){
          const a=i/120*6.2832
          const d=(1+.09*Math.sin(6*a)+.026*Math.cos(19*a)+.04*Math.sin(3*a+j*.19))*(36+j*12)
          pts.push([302+Math.cos(a)*d*1.6,227+Math.sin(a)*d*.68])
        }
        path(pts,j%4?dark:red,j%4?1:2)
      }
      path([[29,398],[134,283],[228,277],[362,206],[451,151]],red,4)
      for(let i=0;i<16;i++)text((2+rand()*43).toFixed(1),22+412*rand(),92+338*rand(),15,dark,'Mono')
      ring(364,206,16,5,red)
    }else if(id===0||id===4){
      for(let j=1;j<=6;j++)ring(213,264,j*28,1.3,'#5d9c8b')
      for(let j=0;j<36;j++){
        const a=j*.17453,x=Math.cos(a),y=Math.sin(a)
        path([[213+x*168,264+y*168],[213+x*175,264+y*175]],mint)
      }
      for(let j=0;j<65;j++){
        const a=rand()*6.28,d=161*rand()
        rect(213+Math.cos(a)*d,264+Math.sin(a)*d,3+rand()*7,4,rand()<.82?mint:yellow)
      }
      for(let i=0;i<9;i++)text((rand()*89).toFixed(3),392,118+i*34,19,mint,'Mono')
      path([[213,264],[213+109,264-126]],mint,3)
    }else{
      for(let n=0;n<4;n++){
        const a=Array.from({length:156},(_,i)=>[19+i*3,131+n*84+21*Math.sin(i*.26+n*1.4)*Math.sin(i*.11)+rand()*13])
        path(a,n%2?mint:yellow,2)
        text('М '+(28+n),27,106+n*84,14,ink,'Mono')
      }
    }
    rect(0,455,512,57,dark)
    text('МС 17   /   68° 14′ N     39° 47′ E',21,492,20,light,'Mono')
    for(let i=0;i<23;i++)rect(376+i*5,469,rand()*4,27,light)
    for(let i=0;i<2200;i++)rect(512*rand(),512*rand(),rand()*4,rand()*4,rand()<.5?'#141c2331':'#fff2d526')
    c.restore()
  }
  const texture=new T.CanvasTexture(sheet)
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4
  const material=new T.MeshLambertMaterial({map:texture,emissiveMap:texture,emissive:0x75797c})
  function put(id,x,y,z,nx,nz,w,h){
    const p=(u,v)=>[x+u*w*nz,y+v*h,z-u*w*nx]
    layer.quad(p(-.5,-.5),p(.5,-.5),p(.5,.5),p(-.5,.5),0xffffff,0,(id%4+.006)/4,1-(Math.floor(id/4)+.994)/3,.988/4,.988/3)
  }
  return {put,finish(group){layer.draw(group,material,false,true)},dispose(){texture.dispose();material.dispose()}}
}

// Nine new pieces of room-specific artwork share the existing print atlas.
// The prints are drawn once when a level is loaded, never in the frame loop.
export function alpinePrint(n,c,r,rect,disc,text,path){
  const linen='#f4deaf',ink='#151e2a',red='#ab3022',gold='#d29e51'
  const {cos,sin,PI}=Math
  const shape=(p,col)=>path(p,col,1,true)
  if(n<=18){
    // Three wool runners with alternating knots and woven chevrons.
    const [base,accent,edge]=[
      ['#793120','#b55b3f','#263338'],['#203c48','#509598','#482329'],['#5a463b','#82614d','#c3a475']
    ][n-16]
    rect(0,0,512,512,base)
    for(const [i,col] of [[7,edge],[13,linen],[16,base],[21,accent],[44,edge],[48,gold],[51,edge],[54,base]]){
      rect(i,i,512-2*i,512-2*i,col)
    }
    function diamond(x,y,w,d,col){
      shape([[x-w,y],[x,y-d],[x+w,y],[x,y+d]],col)
    }
    for(let j=0;j<4;j++){
      for(let i=0;i<19;i++){
        const x=40+i*24
        diamond(x,32,12,10,edge)
        diamond(x,32,6,5,i%2?linen:gold)
      }
      c.translate(512,0);c.rotate(PI*.5)
    }
    for(let j=0;j<9;j++){
      const x=j*47+68
      for(let i=0;i<9;i++){
        const y=i*47+68
        diamond(x,y,15,14,(i+j)%2?edge:accent)
        diamond(x,y,7,7,base)
        rect(x-2,y-2,4,4,linen)
      }
    }
    for(const [size,col] of [[183,linen],[179,edge],[164,accent],[153,edge],[149,base],[120,gold],[115,edge],[94,base],[88,accent],[71,linen],[65,base],[43,edge],[26,gold]]){
      diamond(256,256,size,size,col)
    }
    for(let i=0;i<4;i++){
      for(let j=0;j<9;j++){
        const v=79+j*20
        diamond(256+j*20,v,7,8,linen)
        diamond(256+j*20,v,4,4,base)
      }
      c.translate(512,0);c.rotate(PI*.5)
    }
    for(let i=0;i<512;i+=2)rect(0,i,512,1,'#210f0e33')
    for(let i=0;i<512;i+=3)rect(i,0,1,512,'#eac58b19')
  }else if(n===19){
    // Printed celestial planisphere with brass setting circle.
    rect(0,0,512,512,'#061a30')
    for(let i=0;i<2600;i++){
      const x=r()*512,y=r()*512
      const cloud=Math.exp(-(((x*.63-y+122)/75)**2))
      rect(x,y,1+r()+cloud,1+r()+cloud,cloud>.6?'#a0b8d7ac':'#c8edff59')
    }
    for(let j=0;j<36;j++){
      const a=j*PI/18,b=[sin(a),cos(a)]
      path([[256,256],[256+b[0]*215,256+b[1]*215]],'#50849e6f',1)
      path([[256+b[0]*216,256+b[1]*216],[256+b[0]*224,256+b[1]*224]],gold,2)
    }
    for(let j=0;j<6;j++)disc(256,256,(j+1)*36,'#4d728a',true,1)
    for(const i of [201,216,225])disc(256,256,i,gold,true,2)
    for(let i=0;i<16;i++){
      const a=i*2.4,t=24+i*9,s=[]
      let x=256+cos(a)*t,y=256+sin(a)*t
      for(let j=0;j<6;j++){
        x+=r()*62-31;y+=r()*51-25
        s.push([x,y])
        disc(x,y,2.4+r()*1.8,j%3?linen:'#afdffd')
      }
      path(s,'#85b1cc',1.5)
    }
    text('П О Л Я Р Н А Я',256,24,16,linen)
    text('СЕВЕРНОЕ   НЕБО   /   48°',256,504,17,linen)
  }else if(n===20){
    rect(0,0,512,512,'#35232b')
    disc(256,241,186,'#7e3640')
    for(let i=0;i<35;i++){
      const u=i-17
      rect(256+u*13,285,9,-56-r()*112,'#cc8856')
      rect(256+u*13,295,9,6,gold)
    }
    for(let i=0;i<2;i++)rect(24,32+436*i,464,2,gold)
    rect(64,202,384,160,'#30272b')
    text('П Е Р Е В А Л',256,275,54,linen)
    text('З И М Н И Й    Д Ж А З',256,334,27,gold)
    text('1 9    •    3 0',256,425,30,linen)
  }else if(n===21){
    rect(0,0,512,512,'#14313e')
    text('КАНАТНАЯ ДОРОГА',256,62,42,linen)
    text('О Т П Р А В Л Е Н И Е',256,96,18,'#8abec3')
    for(let j=0;j<7;j++){
      rect(15,122+j*53,482,48,'#101e2b')
      for(let k=0;k<13;k++)rect(26+36*k,124+j*53,32,43,'#293d44')
      text(['06:00    СЕВЕР','06:30    ДОЛИНА','07:00    ТУННЕЛЬ','08:10    МАЯК','09:25    ЗАПАД','10:00    ДОЛИНА','11:45    МАЯК'][j],256,157+j*53,30,j===0?'#f2be50':linen)
    }
  }else if(n===22){
    rect(0,0,512,512,'#254131')
    for(let j=0;j<4;j++){
      rect(26,26,460,4,linen)
      shape([[256,26],[242,44],[270,44]],linen)
      c.translate(512,0);c.rotate(PI*.5)
    }
    text('МЕНЮ',256,117,62,linen)
    const line=['КРЕМ-СУП','СЫРНОЕ ФОНДЮ','ТРЕСКА НА ГРИЛЕ','ШТРУДЕЛЬ','ГОРЯЧИЙ ШОКОЛАД']
    for(let j=0;j<5;j++){
      text(line[j],256,174+j*62,32,linen)
      rect(81,187+j*62,350,1,'#ffebbd9d')
    }
  }else if(n===23){
    rect(0,0,512,512,'#212d3a')
    rect(0,0,512,145,'#d58b3a')
    for(let i=0;i<7;i++)shape([[i*87-55,139],[i*87,39+r()*70],[i*87+91,139]],ink)
    text('В Ы С О Т А',256,227,39,linen)
    text('2480',256,378,172,'#f6be61')
    text('М Е Т Р О В',256,457,33,linen)
  }else{
    // A vintage downhill slalom poster.
    rect(0,0,512,512,'#6ca7b4')
    disc(129,137,96,'#f8c671')
    for(const q of [0,1,2]){
      const y=253+q*43
      for(let j=0;j<5;j++){
        const u=j*144
        shape([[u-202,y+133],[u,y-72-r()*150],[u+185,y+133]],['#dfeaf0','#a4c3cd','#35616e'][q])
      }
    }
    shape([[0,415],[512,187],[512,512],[0,512]],linen)
    for(const [x,y,q] of [[373,246,.5],[247,317,.72],[136,387,1]]){
      const w=85*q
      shape([[x,y],[x-w,y-w*.62],[x-5,y-w*.77]],red)
      path([[x+5,y+26],[x-12,y-w]],ink,5*q)
    }
    text('С Л А Л О М',256,474,45,ink)
  }
}

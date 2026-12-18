// The North Gallery shares the structural grid with White Pass. Furnishings
// follow the new wall runs. No free-standing visual proxies occupy the halls.
const ink=0x152c30,emerald=0x21504f,gold=0xc29253,shade=0x4f3e2f,cream=0xffe8a7
const {min,max,cos,sin,PI}=Math
export const gallerySurface=`
      // Oiled ash, polished quartz and fluted panels. Keep all breakable
      // faces unambiguous, including the chevrons on horizontal surfaces.
      if(K>19.5){
        float grain=texture2D(rock,st*.743).r;
        vec3 mineral=diffuseColor.rgb;
        vec3 mid=P.xyz+vec3(.08*grain,.09*dirt,.023*grain);
        float cut=dot(mid,vec3(6.484,13.927,4.863))+1.235*sin(mid.x*7.117+mid.z*6.23);
        float seam=abs(sin(cut+.242*sin(cut*4.75)+.193*bump));
        c=mineral*(.27+.76*grain+.25*bump+.284*seam);
        c+=vec3(.616,.351,.084)*(1.-smoothstep(.0,.126,seam));
        c+=vec3(.491,.514,.317)*pow(seam,17.5);
        spec=.514;
      }else if(interior&&K>.5&&K<1.5&&abs(N.y)<.5){
        vec3 enamel=level<-.5?vec3(.143,.182,.228):level<.5?vec3(.041,.169,.148):
                       level<1.5?vec3(.028,.121,.107):vec3(.146,.066,.047);
        vec3 mineral=texture2D(cement,st*.245).rgb;
        float ribs=abs(fract(st.x*11.)-.5);
        float edge=1.-smoothstep(.345,.436,ribs);
        float patinaTone=1.+.46*(bump-.5)+.22*(dirt-.5);
        if(fh<.92||fh>2.955||level<-.5){
          c=enamel*patinaTone*(.58+.39*edge+.26*smoothstep(.16,.458,ribs));
          c*=.53+.47*smoothstep(.09,.39,fh);
          spec=.133;
        }else{
          vec3 slab=cell==2.||cell==5.?enamel:vec3(.727,.648,.485);
          c=slab*mineral*(.921+.21*bump)*1.14;
          c*=1.-.175*mortar(vec2(st.x*.65,.5),.005);
          spec=.191;
        }
        float seam=min(abs(fh-.921),abs(fh-2.951));
        if(seam<.026||abs(fh-.087)<.013){
          c=vec3(.692,.356,.112)*patinaTone;
          spec=.73;
        }
      }else if(interior&&K>1.5&&K<2.5&&level>=0.){
        if(N.y>.5&&level<1.5){
          vec2 slab=(st.xy+vec2(.21,.14))*.815;
          vec3 mineral=texture2D(cement,st*.192).rgb;
          float grain=texture2D(rock,st*.095).r;
          vec2 veinPos=st*.414+vec2(grain,grain*.3);
          float vein=abs(sin(veinPos.x*5.6+sin(veinPos.y*2.9)));
          vec3 quartz=vec3(.91,.818,.673)*mineral;
          quartz*=.888+.224*grain+.146*(1.-smoothstep(.016,.092,vein));
          quartz*=1.-.181*mortar(slab,.002);
          if(level<.5)quartz*=vec3(.72,.81,.83);
          if(abs(room.x)<9.37&&abs(room.y)<9.36){
            float rim=abs(length(room)-3.486);
            if(rim<.244)quartz*=vec3(.141,.353,.336);
            if(abs(rim-.206)<.019||rim<.013)quartz=vec3(.754,.449,.186);
          }
          c=quartz;spec=.331;
        }else if(N.y<-.5){
          c=vec3(.601,.612,.539)*(.61+.69*bump);
          c*=1.-.23*mortar(st*.53,.004);
        }
      }else if(K>13.5&&K<14.5){
        // Charred oak surround with a blond, visibly soft plywood core.
        vec2 edge=abs(chart-.5);
        if(max(edge.x,edge.y)<.419&&abs(N.y)<.5){
          c*=vec3(.771,.912,1.063);
          if(edge.x>.355||edge.y>.363)c=mix(c,vec3(.022,.112,.101),.78);
        }
      }else if(K>3.5&&K<4.5){
        c*=vec3(.728,.892,1.074);
      }else if(K>8.5&&K<9.5){
        c*=vec3(.797,.932,1.13);
      }
`

// Mobile of concentric tilted light rings. The suspension points are above
// the open centre of the atrium, clear of the balustrade on both levels.
export function orrery(f,lights){
  const tau=2*PI
  f.B(0,3.305,0,1.48,.092,1.48,ink)
  f.B(0,3.243,0,1.24,.033,1.24,gold)
  for(const [count,r,h,a,phase] of [[36,1.81,1.41,.268,.5],[28,1.31,.509,-.546,.9],[20,.864,.188,.631,.7],[16,.51,-.224,-.27,.78]]){
    const X=t=>r*cos(t),Y=t=>h+r*sin(t)*sin(a),Z=t=>r*sin(t)*cos(a)
    const q=(j,d)=>{
      const t=tau*j/count,x=X(t),z=Z(t)
      return [x*cos(phase)-z*sin(phase),Y(t)+d,z*cos(phase)+x*sin(phase)]
    }
    for(let i=0;i<count;i++){
      f.line(q(i,.048),q(i+1,.048),.047,gold)
      f.line(q(i,-.048),q(i+1,-.048),.026,shade)
      f.glow(q(i,0),q(i+1,0),.039,r>1.35?0xa6e2d5:0xffc072)
      if(i%(count/4)===0){
        const [x,y,z]=q(i,.071)
        f.line([x,y,z],[x*.23,3.262,z*.23],.011,ink)
        f.B(x,y,z,.091,.132,.091,gold)
      }
    }
  }
  for(const s of [-1,1])lights.push([...f.at(s*.5,.247,s*.183),3.526,6.31,[1.062,.927,.632]])
  lights.push([...f.at(0,1.847,0),3.617,4.775,[.457,1.288,1.195]])
}

// Broad luminous bridges distinguish open crossings from a barricade slot.
// Keep them clear of any destructible ceiling directly above a crossing.
export function lightBridges(map,bay,lights){
  for(const a of map.spans||[]){
    const X=a.axis==='x',W=X?a.d:a.w
    if(W<2.247||!Number.isFinite(W+a.y))continue
    const f=bay(a.x,a.y,a.z,X?1:0,X?0:1)
    const overhead=p=>Math.abs(p.x-a.x)<(p.w+a.w)*.5+.14&&Math.abs(p.z-a.z)<(p.d+a.d)*.5+.14
    if(map.panels.some(p=>p.axis==='y'&&Math.abs(p.h-a.y-3.6)<.02&&overhead(p))||
       map.stairs.some(p=>Math.abs(p.y-a.y)<.02&&overhead(p))||
       map.openings?.some(p=>Math.abs(p.y-a.y-3.6)<.02&&overhead(p)))continue
    f.B(0,3.214,0,W+.102,.292,.286,ink)
    f.B(0,3.081,0,W+.106,.051,.322,gold)
    const n=Math.ceil(W/2.032),spacing=W/n
    for(let i=0;i<n;i++){
      const u=(i+.5-n*.5)*spacing
      f.G(u,3.049,0,spacing-.159,.052,.132,a.y<0?0x86d6f5:cream)
    }
    const tint=a.y<0?[.492,.861,1.287]:[1.147,.923,.582]
    lights.push([...f.at(0,2.849,0),1.467,min(4.66,W*.947),tint])
    for(const s of [-1,1]){
      f.B(s*(W/2-.188),3.193,0,.127,.291,.298,gold)
      f.B(s*(W/2-.424),3.193,0,.026,.291,.298,gold)
    }
  }
}

export function curated(f,w,id,lights){
  const size=min(w-.221,3.62),tria=size>2.28
  if(size<.847)return
  const index=(id%2===0?10:11)
  const height=tria?1.538:min(1.794,size*1.129)
  f.B(0,1.783,.041,size+.113,height+.142,.068,ink)
  f.B(0,1.783,.082,size+.067,height+.097,.033,gold)
  f.B(0,1.783,.112,size+.028,height+.047,.039,shade)
  f.plate(index,0,1.783,.133,size,height)
  f.B(0,2.852,.098,size*.73,.076,.177,ink)
  f.G(0,2.808,.122,size*.688,.023,.069,cream)
  f.label('№ '+String(id+1).padStart(2,'0')+'   /   '+(index===10?'НОЧЬ':'РАССВЕТ'),0,1.783-height*.5-.204,.062,min(.839,size),'#113132','#ffd78a')
  lights.push([...f.at(0,2.528,.607),.91,2.614,[1.187,1.,.716]])
}

// Two companion linocuts printed directly into the shared artwork atlas.
export function northernPrint(n,c,rand,rect,disc,text,path){
  const night=n===10,sky=c.createLinearGradient(0,0,0,448)
  sky.addColorStop(0,night?'#0a2634':'#af4426')
  sky.addColorStop(.56,night?'#156361':'#ffae56')
  sky.addColorStop(1,night?'#87bba0':'#fff3bb')
  rect(0,0,512,512,sky)
  const x=night?336:155,y=night?182:217
  const gold=night?'#fce4b2':'#ffefb8'
  for(let j=0;j<240;j++)disc(rand()*512,rand()*302,.34+rand()*1.084,'#fff5cd7e')
  for(let i=0;i<3;i++)disc(x,y,91+i*13,gold,true,1.3)
  disc(x,y,79,gold)
  const hues=night?['#4d9681','#1d6964','#0c4950','#082832','#061d29']:['#bf843e','#994e30','#592e2a','#2f3032','#111f27']
  for(let j=0;j<hues.length;j++){
    const pts=[]
    for(let i=0;i<=260;i++){
      const u=i*2
      const v=211+j*52+42*cos(u*.0157+j*1.651)+15*sin(u*.035-j)+4*sin(u*.183)+rand()*8
      pts.push([u,v])
    }
    path([...pts,[520,512],[0,512]],hues[j],1,true)
    for(let k=0;k<6;k++)path(pts.map(([x,y])=>[x,y+k*3]),'#ffefc441',1.15)
    if(j>2)for(let k=0;k<82;k++){
      const [u,v]=pts[Math.floor(rand()*256)],h=rand()*34+11
      path([[u-h*.129,v+6],[u,v-h],[u+h*.129,v+6]],hues[j],1,true)
    }
  }
  rect(0,478,512,1,gold)
  text(night?'П О Л Я Р Н А Я   Н О Ч Ь':'П Е Р В Ы Й   С В Е Т',256,502,16,gold)
}

// Each cabinet has a matching solid volume in the gameplay map. Cut stone
// slabs are opaque cover. Only the gold inlay is drawn as thin detail.
export function gallerySculpture(t,lit,b,labels){
  const {x,z,w,d,low:y,h}=b,wide=w>2
  const [name,tint]=wide?['ПОЛЯРНЫЙ УРАЛ',0x5c9b92]:
    x<0?['ЛАЗУРИТ',0x4067ae]:['КРАСНАЯ ЯШМА',0xb84823]
  const box=(a,b,offset,c,k=3)=>t.box(x,y+(a+b)*.5,z,w-offset,b-a,d-offset,c,k)
  box(.001,.152,.039,ink)
  box(.126,.179,0,gold)
  box(.178,.767,.01,emerald,17)
  box(.749,.802,0,gold)
  box(.796,.869,.016,ink)
  lit.box(x,y+.843,z,w-.004,.023,d-.004,cream)
  const count=wide?3:1,width=(w-.018)/count
  for(let i=0;i<count;i++){
    const cx=x+width*(i+.5-count*.5)
    t.box(cx,(h+y+.851)*.5,z,width-.018,h-y-.851,d-.043,tint,20)
    if(i)t.box(cx-width*.5,(h+y+.842)*.5,z,.026,h-y-.88,d-.012,gold,3)
  }
  for(const s of [-1,1]){
    t.box(x+s*(w/2-.044),y+.475,z,.032,.584,d+.004,gold,3)
    labels.label(name,x,y+.507,z+s*(d/2+.005),0,s,wide?1.273:.772,'#192b2d','#f6d18b')
    labels.label('МИНЕРАЛЫ',x+s*(w/2+.005),y+.507,z,s,0,.772,'#192b2d','#f6d18b')
  }
}

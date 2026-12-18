import {finishEdges} from './material-finish.js'
// North Atlantic station. Beam shadows come from the sun atlas. The static
// probe field supplies local coloured bounce, including on freshly cut faces.
import * as T from './lib/three.module.min.js'

export const footprint=`
  bool enclosed(vec2 q){
    return (q.x>=-23.&&q.x<=4.&&q.y>=-9.&&q.y<=16.)||
      (q.x>=-10.&&q.x<=13.&&q.y>=-16.&&q.y<=11.)||
      (q.x>=4.&&q.x<=23.&&q.y>=-6.&&q.y<=11.);
  }
`
export async function marineAtlas(){
  const names={cement:'br-concrete',salt:'patina',timber:'woodgrain',oxide:'br-rusty_metal_sheet',
    cracks:'br-asphalt',gravel:'br-cliff',paintN:'flaked-n',pavingN:'paving-n',overcast:'squall',grout:'grime'}
  const out={},loader=new T.TextureLoader()
  await Promise.all(Object.entries(names).map(async ([name,file])=>{
    const tex=await loader.loadAsync(new URL('./assets/'+file+'.webp',import.meta.url).href)
    tex.wrapS=T.RepeatWrapping
    tex.wrapT=name==='overcast'?T.ClampToEdgeWrapping:T.RepeatWrapping
    tex.anisotropy=name==='overcast'?1:4
    if(name==='overcast')tex.colorSpace=T.SRGBColorSpace
    out[name]={value:tex}
  }))
  return out
}

export const oceanSky=`
  vec3 skyColour(vec3 v, float seconds, float lod){
    vec2 uv=vec2(atan(v.z,v.x)*.15915494+.5+seconds*.00094,
      clamp(.555+asin(clamp(v.y,-1.,1.))*.28,.544,.995));
    vec3 sky=textureLod(overcast,uv,lod).rgb;
    float sun=max(0.,dot(v,normalize(vec3(-44.,27.,-35.))));
    float clear=smoothstep(.22,.96,sky.r);
    float density=pow(max(.006,sky.r*.71+sky.g*.29),1.85);
    sky=mix(vec3(.021,.034,.057),vec3(.307,.411,.492),density);
    sky+=vec3(.039,.039,.037)*(1.-smoothstep(.0,.52,v.y));
    sky+=vec3(1.,.658,.341)*(.187*pow(sun,7.)+clear*.633*pow(sun,65.));
    return mix(vec3(.21,.291,.345),sky,smoothstep(-.044,.127,v.y));
  }
`
export function wetSurface(atlas,ambient,localLight,seconds,quality){
  const mat=new T.MeshLambertMaterial({vertexColors:true})
  mat.userData.edgeFinish=true
  mat.customProgramCacheKey=()=> 'bw15-marine-v1'
  mat.onBeforeCompile=sh=>{
    Object.assign(sh.uniforms,atlas,{contactTex:{value:ambient},lightVolume:{value:localLight},seconds,quality})
    const vars='varying vec3 P,N; varying float skinId; varying vec2 chart;\n'
    sh.vertexShader=vars+'attribute float skin;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      P=position;N=normal;chart=uv;skinId=skin;`)
    sh.fragmentShader=vars+`
      uniform sampler2D cement,salt,timber,oxide,cracks,gravel,paintN,pavingN,overcast,grout,contactTex;
      uniform highp sampler3D lightVolume;
      uniform float seconds,quality;
      ${footprint}
      ${oceanSky}
      float seam(vec2 st,float w){
        vec2 d=abs(fract(st)-.5);
        vec2 mark=smoothstep(.5-w-max(fwidth(st),vec2(.0002)),vec2(.5-w),d);
        return max(mark.x,mark.y);
      }
    `+sh.fragmentShader.replace('#include <normal_fragment_maps>',`
      float k=skinId;
      vec3 q=P+N*.04;
      bool inside=q.y<10.79&&enclosed(q.xz);
      float floorNo=clamp(floor((P.y+.017)/3.6),0.,3.);
      float y=P.y-floorNo*3.6;
      bool horizontal=abs(N.y)>.58;
      vec2 st=horizontal?P.xz:vec2(abs(N.x)>.58?P.z:P.x,P.y);
      float wear=texture2D(salt,st*.316).r;
      float dirt=texture2D(grout,st*.192).r;
      float crust=smoothstep(.479,.623,.73*wear+.27*(1.-dirt));
      float bloom=smoothstep(.411,.625,wear*.42+dirt*.58);
      float smear=texture2D(grout,st*vec2(.743,.128)+vec2(.147,.334)).r;
      float leak=1.-smoothstep(.245,.498,smear*.72+wear*.28);
      float rind=1.-smoothstep(.257,.581,dirt*.71+wear*.29);
      float moist=0.,gloss=.072;
      vec3 base=diffuseColor.rgb;
      vec3 zone=floorNo<.5?vec3(.031,.181,.215):floorNo<1.5?vec3(.357,.096,.037):vec3(.038,.104,.182);
      vec3 grain=texture2D(timber,st.yx*vec2(.63,.28)).rgb;
      if(k<.5){
        base*=.69+.55*wear;
      }else if(k<1.5){
        // Salt-stained concrete outside, low washable dado and tile splashback inside.
        float concrete=texture2D(cement,st*.28).r;
        base*=.42+1.31*concrete;
        if(!horizontal){
          if(!inside){
            float runoff=texture2D(grout,st*vec2(.617,.085)).r;
            base*=.55+runoff*.478;
            float drip=leak*(.32+.68*smoothstep(.47,3.142,y));
            float tide=(1.-smoothstep(.0,1.46,y))*rind;
            base=mix(base,vec3(.101,.077,.057),.71*drip+.27*tide);
            base*=1.-.39*tide-.17*rind;
            base*=.62+.38*smoothstep(.0,.49,abs(fract(st.x*.47)-.5));
            base*=mix(.72,1.,smoothstep(.0,.48,y));
            float cladding=seam(st*vec2(.47,1.11111),.006);
            base=mix(base,zone*.91+.018,step(2.76,y));
            base*=1.-cladding*.46;
            float coat=smoothstep(.44,.67,wear*.65+runoff*.35);
            if(y<.382)base=mix(zone*.38,base,coat*.39);
            if(abs(y-2.88)<.052)base=mix(vec3(.93,.46,.075),base,coat*.49);
            float slot=abs(fract(st.x*.47)-.5);
            if(length(vec2((slot-.45)*2.12,abs(fract(y*1.111)-.5)-.38))<.021)base*=.36;
          }else{
            if(y<1.17){
              base=mix(zone*(.92+.19*wear),base,crust*.53);
              base*=1.-.45*seam(st*vec2(2.65,5.3),.015);
              gloss=.32;
            }
            if(abs(y-1.228)<.018||abs(y-2.995)<.048)base=zone;
            if(y<.141||y>3.236)base=vec3(.046,.060,.064);
            base*=.418+.582*smoothstep(.0,.718,min(y,3.36-y));
            float scuffs=smoothstep(.46,.648,.55*wear+.45*(1.-dirt))*(1.-smoothstep(.192,1.279,y));
            base=mix(base,vec3(.157,.112,.087),scuffs*.61);
            base*=1.-.169*rind-.247*leak*smoothstep(.56,2.973,y);
          }
        }
      }else if(k<2.5){
        if(N.y<-.5){
          base=vec3(.518,.56,.58)*(.65+.44*wear)*(1.-.32*seam(st*vec2(.835,1.67),.008));
        }else if(N.y>.5&&!inside){
          float tarmac=texture2D(cracks,st*.176).r;
          base=mix(vec3(.093,.115,.126),vec3(.245,.251,.232),step(10.,P.y));
          base*=.14+tarmac*2.35;
          if(P.y<.5){
            float dock=max(abs(P.x)-36.6,abs(P.z)-31.);
            float margin=max(abs(P.x)-42.42,abs(P.z)-37.42);
            float stripe=step(.49,fract((P.x+P.z)*1.69));
            float chip=smoothstep(.21,.41,wear*.67+tarmac*.33);
            if(abs(dock)<.086||abs(margin)<.21)
              base=mix(base,vec3(.86,.43,.037)*((abs(margin)<.21&&stripe>.5)?.115:1.),chip*.78);
            if(abs(dock-.289)<.053&&fract((P.x+P.z)*.37)>.31)base=mix(base,vec3(.84,.80,.638),chip*.65);
          }else base*=1.-.47*seam(st*vec2(.5,.31),.009);
          float pooled=texture2D(salt,st*.075).r*.52+.32*dirt+.16*tarmac;
          moist=smoothstep(.389,.528,pooled);
          base*=mix(1.,.48,moist);gloss=.23;
        }else{
          float patina=texture2D(cement,st*.293).r;
          vec2 tiling=st*(floorNo<.5?.6:1.6667);
          float tile=fract(dot(floor(tiling),vec2(5.961,2.127)));
          base=mix(vec3(.316,.36,.359),vec3(.468,.453,.408),step(.5,floorNo));
          base*=(.19+1.267*patina+.12*tile)*(.764+.34*wear-.152*rind);
          base*=1.-.47*seam(tiling,.006);
          gloss=.39;
        }
      }else if(k<3.5||abs(k-6.)<.5){
        vec3 rust=texture2D(oxide,st*.45).rgb;
        base=base*(.53+.67*wear)+rust*rust*.049;
        float oxidation=smoothstep(.48,.686,wear*.41+(1.-rust.g)*.43+.16*(1.-dirt));
        float corrosion=.83*oxidation*clamp(.17+leak*.83+bloom*.45,.0,1.);
        base=mix(base,vec3(.257,.079,.024)*(.123+rust.r),corrosion);
        base*=1.-.231*rind-.26*leak;
        if(!inside&&!horizontal){
          float rim=abs(fract(st.y*.38168)-.5);
          base*=.819+.241*smoothstep(.0,.71,rim);
          base=mix(base,vec3(.169,.071,.024),smoothstep(.327,.505,rim)*rind*.71);
        }
        gloss=.69;
        if(k>5.5)base*=.51+.65*smoothstep(.08,.14,fract(st.x*6.));
      }else if(k<5.5){
        base*=grain*grain*4.34;
        if(k>4.5)base*=.67+.33*smoothstep(.02,.07,fract(st.y*5.));
      }else if(k<7.5){
        vec3 stone=texture2D(gravel,st*.232).rgb;
        base*=stone*stone*2.069;
        base*=mix(.39,1.42,smoothstep(-1.61,4.69,P.y));
        base*=mix(.58,1.17,smoothstep(.12,.79,N.y));
      }else if(k<8.5){
        base*=texture2D(cement,st*.37).rgb*2.43;
      }else if(abs(k-9.)<.5||k>13.5){
        // UVs belong to the full destructible panel, stripes tear away cell by cell.
        vec2 uv=k>13.5?chart:vec2(chart.x,chart.y*.082);
        float span=abs(uv.x-.5);
        float groove=k>13.5?fract(st.y*4.9):fract(chart.y);
        base*=grain*grain*4.05*(.46+.76*smoothstep(.009,.049,groove));
        float nick=smoothstep(.2,.49,wear)*.92;
        if(k>13.5){
          if(span>.462||abs(uv.y-.5)>.457)
            base=mix(base,mix(vec3(.029),vec3(.991,.474,.032),step(.51,fract((st.x+st.y)*3.))),nick);
          if(abs(span*.71-abs(uv.y-.5))<.017&&span<.137)base=mix(base,vec3(.971,.39,.027),nick);
        }else{
          float arrow=abs(uv.y+.69*span-.529);
          if((arrow<.042||abs(arrow-.184)<.025)&&span<.329)base=mix(base,vec3(.957,.582,.15),nick);
          if(length(vec2((span-.441)*11.,groove-.49))<.103)base=vec3(.072);
        }
      }else if(k<10.5){
        base*=texture2D(cement,st*.31).rgb*2.38;
        base*=1.-.51*seam(vec2(st.x*.713,st.y*2.44),.008);
      }else if(k<11.5){
        gloss=.49;base*=.39+.91*wear;
      }
      vec2 auv=vec2(.5,.625-floorNo*.25)+P.xz*vec2(1./102.4,-1./409.6);
      float stain=floorNo>2.5?1.:mix(texture2D(contactTex,auv).r,1.,smoothstep(.015,.64,y));
      base*=.651+.439*dirt+.212*wear;
      diffuseColor.rgb=base*stain;
      if(quality>.5){
        vec2 slope=horizontal?texture2D(pavingN,st*.41).rg:texture2D(paintN,st*.36).rg;
        slope=(slope-.5)*mix(.91,.18,moist);
        if(moist>.0)slope+=(texture2D(salt,st*1.29+vec2(.0,seconds*.134)).rg-.5)*.064;
        vec3 U=horizontal||abs(N.x)<.58?vec3(1,0,0):vec3(0,0,1);
        vec3 V=horizontal?vec3(0,0,1):vec3(0,1,0);
        normal=normalize(normal+mat3(viewMatrix)*(U*slope.x+V*slope.y));
      }
    `).replace('#include <opaque_fragment>',`
      vec3 density=vec3(1./80.,1./16.,1./64.);
      vec3 lookup=(P+vec3(40.,4.,32.)+.186*N)*density;
      vec4 probe=texture(lightVolume,lookup);
      float valid=1.-smoothstep(10.49,10.87,P.y);
      float ao=mix(1.,probe.a,valid);
      vec3 ambient=valid*probe.rgb*probe.rgb;
      vec3 dir=normalize(vViewPosition);
      vec3 R=inverseTransformDirection(reflect(-dir,normal),viewMatrix);
      float edge=pow(clamp(1.-abs(dot(normal,dir)),.0,1.),4.);
      vec3 spec=vec3(0.);
      if(quality>.5){
        vec3 l=texture(lightVolume,lookup+density*R*1.72).rgb;
        vec3 l2=texture(lightVolume,lookup+density*R*3.13).rgb;
        spec=(l*l+.56*l2*l2)*valid;
      }
      if(inside){
        outgoingLight*=(quality>.5?.47:.36)*ao;
        outgoingLight+=diffuseColor.rgb*(vec3(.09,.109,.132)+ambient*1.997)*ao;
        outgoingLight+=spec*gloss*(.116+.63*edge);
      }else{
        outgoingLight*=ao;
        outgoingLight+=ambient*diffuseColor.rgb*1.68;
        outgoingLight+=spec*gloss*(.21+edge);
        float sun=max(0.,dot(R,normalize(vec3(-44.,27.,-35.))));
        outgoingLight+=gloss*vec3(1.,.727,.49)*pow(sun,48.)*(.44+edge);
        outgoingLight+=gloss*vec3(.157,.221,.275)*(.13+.92*edge)*max(0.,R.y);
        if(moist>.001&&quality>.5){
          float aperture=smoothstep(0.,.036,R.y);
          vec3 sky=skyColour(R,seconds,2.1);
          outgoingLight=mix(outgoingLight,sky,aperture*moist*(.081+.59*edge));
        }
      }
      #include <opaque_fragment>`).replace('#include <fog_fragment>',`
      #include <fog_fragment>
      #ifdef USE_FOG
        // The haze behind distant outcrops follows the cloud colour at
        // their elevation, including when viewed from the roof.
        if(skinId>6.5&&skinId<7.5&&length(P.xz)>49.){
          vec3 ray=normalize(P-cameraPosition);
          float blend=smoothstep(.02,.94,fogFactor)*smoothstep(-.068,.011,ray.y);
          vec3 sky=skyColour(ray,seconds,.15);
          gl_FragColor.rgb=mix(gl_FragColor.rgb,linearToOutputTexel(vec4(sky,1.)).rgb,blend);
        }
      #endif`)
    finishEdges(sh,{
      tier:'quality',radius:'k==2. ? .001 : mix(.015,.006,gloss)',height:'.0014*(wear+dirt)',
      metal:'(k==3.||k==6.)?.64:0.',roughness:'.73-.46*gloss+.17*(dirt-.51)-.22*moist',
      sun:'vec3(-44.,27.,-35.)',wear:'.14+.27*conductor+.22*crust'
    })
  }
  return mat
}

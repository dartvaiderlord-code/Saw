import * as T from './lib/three.module.min.js'

// Precompute the steady component of indoor lighting. The voxel field
// contains RGB radiance and a soft sky-occlusion term. Dynamic holes and
// barricades are left to the sun's shadow map, so lighting can change as
// the players work their way through a floor.
// The four wings extend beyond the old central 64 x 48 m grid. Keep
// the texture's memory footprint constant and preserve vertical precision.
const sx=256,sy=64,sz=192,xScale=sx/80,zScale=sz/64
const clamp=(x,b)=>Math.max(0,Math.min(b,x))
const ix=x=>clamp(Math.floor((x+40)*xScale),sx)
const iy=y=>clamp(Math.floor((y+4)*4),sy)
const iz=z=>clamp(Math.floor((z+32)*zScale),sz)
export function radiance(map,lights){
  const n=sx*sy*sz,pixels=new Uint8Array(n*4),field=new Uint8Array(n),tmp=new Uint8Array(n)
  for(const b of map.blocks){
    if(b.kind==='panel'||b.kind==='rail'||b.kind==='floor')continue
    const x0=ix(b.x-b.w/2),x1=Math.min(sx,Math.max(x0+1,ix(b.x+b.w/2)))
    const y0=iy(b.low),y1=iy(b.h)
    const z0=iz(b.z-b.d/2),z1=Math.min(sz,Math.max(z0+1,iz(b.z+b.d/2)))
    if(x1<=x0||z1<=z0)continue
    for(let z=z0;z<z1;z++)for(let y=y0;y<y1;y++){
      const k=sx*(sy*z+y)
      field.fill(b.kind==='wall'?255:205,k+x0,k+x1)
    }
  }
  // One compact filter kernel replaces per-pixel multi-ray probes.
  for(const stride of [1,sx,sx*sy]){
    for(let i=stride*3;i<n-stride*3;i++){
      tmp[i]=(field[i]*72+53*(field[i-stride]+field[i+stride])+28*(field[i-2*stride]+field[i+2*stride])+11*(field[i-3*stride]+field[i+3*stride]))>>8
    }
    field.set(tmp)
  }
  for(let k=0;k<n;k++)pixels[k*4+3]=255-Math.min(151,field[k]*.932)
  // Test two positions along the light path in the filtered occupancy
  // grid. Only permanent occluders contribute. A destroyed panel must never
  // leave a baked black silhouette. Use float stepping in texel space so
  // adjacent probes walk through the same filter as distance increases.
  for(const [x,y,z,flux,r,c] of lights){
    const color=c||((x< -13.2||x>3&&z<0&&x<9.5&&y<3.5)?[.52,.864,1.15]:[1.,.693,.417])
    const level=Math.floor(y/3.6)*3.6
    const x0=ix(x-r),x1=ix(x+r),y0=iy(Math.max(y-r,level)),y1=iy(Math.min(y+r,level+3.6)),z0=iz(z-r),z1=iz(z+r)
    const r2=r*r
    const lightX=(x+40)*xScale,lightY=(y+4)*4,lightZ=(z+32)*zScale
    const indoor=lightX>=0&&lightX<sx&&lightY>=0&&lightY<sy&&lightZ>=0&&lightZ<sz
    for(let k=z0;k<z1;k++){
      const Z=(k+.5)/zScale-32-z
      const za=Math.floor(k+.5-Z*zScale*.34)*sy
      const zb=Math.floor(k+.5-Z*zScale*.65)*sy
      for(let j=y0;j<y1;j++){
        const Y=(j+.5)*.25-4-y,F=Y*Y+Z*Z
        if(F>r2)continue
        const q=(k*sy+j)*sx
        const qa=(za+Math.floor(j+.5-Y*4*.34))*sx
        const qb=(zb+Math.floor(j+.5-Y*4*.65))*sx
        for(let i=x0;i<x1;i++){
          const X=(i+.5)/xScale-40-x,d2=F+X*X
          if(d2>=r2)continue
          const slot=(q+i)*4,f=1.-d2/r2
          let transmittance=1
          if(indoor&&d2>.61){
            const a=field[qa+Math.floor(i+.5-X*xScale*.34)]
            const b=field[qb+Math.floor(i+.5-X*xScale*.65)]
            const coverage=Math.min(1,(a+b)*.0058)
            transmittance-=.78*coverage*(2-coverage)
          }
          const value=flux*f*f/(.264+d2)*18600*transmittance
          for(let ch=0;ch<3;ch++){
            const b=pixels[slot+ch]
            pixels[slot+ch]=Math.min(255,Math.sqrt(b*b+value*color[ch]))
          }
        }
      }
    }
  }
  const t=new T.Data3DTexture(pixels,sx,sy,sz)
  t.format=T.RGBAFormat;t.type=T.UnsignedByteType;t.unpackAlignment=1
  t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true
  return t
}

export const roomsGLSL=`
      vec2 room=P.xz+N.xz*.033;
      bool interior=inside>.5;
      float cell=mod(floor((room.x+26.)/6.5)+level*2.+step(0.,room.y)+2.*step(11.,abs(room.y)),6.);
      vec3 tint=vec3(1.),skirt=level<.5?vec3(.071,.149,.141):
        (level<1.5?vec3(.253,.067,.026):vec3(.026,.097,.174));
      if(interior)tint=level<.5?vec3(.84,.963,1.034):level<1.5?vec3(1.077,.998,.934):vec3(.922,.979,1.038);
      if(level<-.5&&interior){
        tint=vec3(.867,.821,.893);
        skirt=vec3(.291,.097,.027);
      }
      float parquet=level<.5?.0:level<1.5?.971:.796;
      float carpet=level>1.5?.941:(level>.5&&(cell==1.||cell==4.))?.886:.0;
      float tileFreq=level<.5?1.337:1.13;
`
export const lightingGLSL=`
      vec3 coords=(P+vec3(40.,4.,32.))*vec3(1./80.,1./16.,1./64.);
      vec3 vN=N*vec3(.0027,.01,.0031);
      vec4 probe=texture(lampGrid,coords+vN);
      float indoors=inside;
      vec3 viewDir=normalize(vViewPosition);
      vec3 R=reflect(-viewDir,normal);
      float fresnel=pow(max(0.,1.-abs(dot(normal,viewDir))),3.);
      vec3 worldR=inverseTransformDirection(R,viewMatrix);
      float sheen=pow(max(0.,dot(worldR,normalize(vec3(-.687,.44,.31)))),38.);
      float valid=1.-smoothstep(10.57,10.84,P.y);
      float ambientOcclusion=mix(1.,probe.a,valid);
      vec3 localLight=probe.rgb*probe.rgb*valid;
      vec3 reflected=vec3(0.);
      if(tier>.5){
        vec4 offsetProbe=texture(lampGrid,coords+vN*3.);
        vec3 fall=max(vec3(.0),offsetProbe.rgb-probe.rgb);
        localLight+=fall*.513*valid;
        vec3 probeStep=vec3(1./80.,1./16.,1./64.);
        vec3 rayStep=worldR*probeStep;
        vec4 sampleRay=texture(lampGrid,coords+vN+rayStep*1.38);
        reflected=sampleRay.rgb*sampleRay.rgb*valid;
        if(spec>.105&&interior){
          // Trace a second reflection lobe to the ceiling. Clamp its
          // travel at each slab, preventing spill from an upstairs light.
          float dist=worldR.y>0.?(3.12-fh)/max(worldR.y,.01):fh/max(-worldR.y,.01);
          vec3 farPos=coords+vN+rayStep*clamp(dist,1.42,5.25);
          vec4 glossy=texture(lampGrid,farPos);
          reflected+=glossy.rgb*glossy.rgb*sampleRay.a*valid*(.88+.67*spec);
        }
        ambientOcclusion*=mix(1.,min(1.,.46+offsetProbe.a*.57),valid);
        // Keep sun patches on indoor floors, but replace the uniform
        // outdoor sky fill with the actual light of nearby fixtures.
        vec3 bounce=vec3(.97,.841,.709)*smoothstep(.0,.95,-N.y)+
                    vec3(.589,.793,1.)*max(.0,N.y);
        outgoingLight-=reflectedLight.indirectDiffuse*indoors*(vec3(.67)-.17*bounce);
      }else outgoingLight*=1.-.61*indoors;
      outgoingLight*=tint*ambientOcclusion;
      outgoingLight+=diffuseColor.rgb*(localLight*2.44+indoors*vec3(.106,.123,.143))*ambientOcclusion;
      outgoingLight+=spec*(.142+fresnel)*(.67+1.13*bump)*(
        reflected*.952+vec3(1.,.749,.423)*sheen*(1.-indoors)+
        vec3(.147,.267,.35)*max(0.,worldR.y)*(1.-indoors));
      if(K>12.5&&K<13.5){
        float x=st.x*4.96;
        float h=clamp((fh-.401)*1.029,.0,1.);
        float t=emberClock*3.98;
        float sway=sin(t*.893+x*.847-h*4.)*.184+sin(t+sin(x*2.))*.063;
        vec2 flameUV=vec2(x*.093+sway*h,h*.772-t*.194);
        float turbulent=texture2D(oxide,flameUV).r+.42*texture2D(patina,flameUV*1.73).r;
        float tongue=sin(x*3.+sway*5.31)*.176+cos(x*8.37-.13*t)*.097;
        float energy=1.-h*1.39+1.67*(turbulent-.623)+tongue;
        outgoingLight+=vec3(1.483,.237,.021)*smoothstep(.08,.437,energy)+
             vec3(1.921,.952,.224)*smoothstep(.493,.94,energy);
      }else if(K>11.5&&K<12.5){
        outgoingLight+=vec3(.873,.372,.109)*(.438+bump*.522);
      }
      #include <opaque_fragment>`

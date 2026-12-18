// Metric edge distances for merged primitives. One 8-byte attribute avoids
// tessellating thousands of bevels and leaves the atlas UVs available for
// signage and destructible panels. Coordinates survive rotation and batching.
import {Uint16BufferAttribute} from './lib/three.module.min.js'

export function edgeDistances(geo,boxes,cyclic=false){
  const dst=new Uint16Array(geo.attributes.position.count*4)
  dst.fill(65535) // non-box faces, such as a crossed leaf card, have no bevel
  for(let i=0;i<boxes.length;i+=4){
    let at=boxes[i]*4
    const w=Math.min(65535,Math.round(Math.abs(boxes[i+1])*1000))
    const h=Math.min(65535,Math.round(Math.abs(boxes[i+2])*1000))
    const d=Math.min(65535,Math.round(Math.abs(boxes[i+3])*1000))
    for(let face=0;face<6;face++){
      // Three.BoxGeometry orders faces X Y Z and uses a triangle strip.
      // The island's builder uses Z X Y and walks around each perimeter.
      const ax=cyclic?(face<2?2:face<4?0:1):face>>1
      const u=ax===0?d:w,v=ax===1?d:h
      for(let j=0;j<4;j++){
        const right=cyclic?j===1||j===2:j%2
        dst[at++]=right?u:0;dst[at++]=right?0:u
        dst[at++]=j<2?v:0;dst[at++]=j<2?0:v
      }
    }
  }
  geo.setAttribute('edgeMM',new Uint16BufferAttribute(dst,4,true))
}

// Use the screen-space surface gradient so the same physical height field
// works on rotated beams, split shutters and cliff faces without tangents.
// The derivative is taken in view space, not in texture-pixel coordinates.
export const reliefGLSL=`
vec3 coatNormal(vec3 p,vec3 n,float height){
  vec3 dx=dFdx(p),dy=dFdy(p);
  vec3 r1=cross(dy,n),r2=cross(n,dx);
  float det=dot(dx,r1);
  vec3 grad=(dFdx(height)*r1+dFdy(height)*r2)*sign(det)/max(1.e-10,abs(det));
  return normalize(n-grad*inversesqrt(1.+dot(grad,grad)*.79));
}
// Direct GGX lobe, with Smith visibility and Schlick Fresnel. The caller
// passes shadowed irradiance recovered from the renderer's diffuse lighting.
vec3 coatSun(vec3 n,vec3 v,vec3 l,vec3 irradiance,float roughness,vec3 f0){
  float nv=max(.075,dot(n,v)),nl=max(.001,dot(n,l));
  vec3 h=normalize(v+l);
  float a=roughness*roughness,a2=a*a,nh=clamp(dot(n,h),.0,1.);
  float den=nh*nh*(a2-1.)+1.;
  float distribution=a2/max(.00014,den*den);
  float visibility=.5/(nl*mix(nv,1.,a)+nv*mix(nl,1.,a));
  vec3 F=f0+(1.-f0)*pow(clamp(1.-dot(v,h),0.,1.),5.);
  return min(irradiance*F*distribution*visibility,vec3(3.2));
}
`

// A rounded edge made from the physical falloff of a shallow chamfer.
// Limit its width on narrow hardware, and filter subpixel highlights.
export function finishEdges(shader,{tier,radius,height,roughness,metal,sun,wear}){
  shader.vertexShader='attribute vec4 edgeMM; varying vec4 coatD;\n'+shader.vertexShader.replace(
    '#include <begin_vertex>', '#include <begin_vertex>\ncoatD=edgeMM*65.535;')
  shader.fragmentShader='varying vec4 coatD;\n'+reliefGLSL+shader.fragmentShader
    .replace('#include <lights_lambert_fragment>',`
      float polish=0.;
      float conductor=${metal};
      float coatRough=${roughness};
      if(${tier}>.5){
        float reach=1.-smoothstep(8.,29.,length(vViewPosition));
        float r=max(.001,min(${radius},.23*min(coatD.x+coatD.y,coatD.z+coatD.w)));
        float edge=min(min(coatD.x,coatD.y),min(coatD.z,coatD.w));
        float rim=clamp(1.-edge/r,0.,1.);
        float lip=rim*rim*r*.66;
        polish=rim*reach*(1.-smoothstep(1.,4.,fwidth(edge)/r));
        float relief=(${height})-lip;
        normal=normalize(mix(normal,coatNormal(-vViewPosition,normal,relief),reach));
        diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.47,.389,.297),vec3(.44,.45,.456),conductor),
                         polish*(${wear}));
        coatRough-=.15*polish;
      }
      #include <lights_lambert_fragment>`)
    .replace('#include <opaque_fragment>',`
      if(${tier}>.5){
        vec3 sunlight=reflectedLight.directDiffuse/max(diffuseColor.rgb,vec3(.018));
        vec3 F0=mix(vec3(.035),clamp(diffuseColor.rgb*.76+.067,.07,.63),conductor);
        outgoingLight+=coatSun(normal,normalize(vViewPosition),mat3(viewMatrix)*normalize(${sun}),sunlight,clamp(coatRough,.24,.89),F0);
      }
      #include <opaque_fragment>`)
}

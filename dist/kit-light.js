// Port lamps are monochrome over 96×8×96 m. Room probes use an RGB
// square-root encoding and store short-range visibility in alpha.
// Keep the two layouts here so a sleeve, a face and the wall beside
// them see the same lamp, including on the basement and upper floors.
import * as T from './lib/three.module.min.js'

export const kitLight={
  kitGrid:{value:null},
  kitGridType:{value:0},
  kitSun:{value:new T.Vector3()},
  kitSunTint:{value:new T.Color()},
  kitClimate:{value:0}
}
export function updateKitLight(g,port,quality){
  const grid=quality&&(port?.actorField||port?.lamps)
  kitLight.kitGrid.value=grid||null
  kitLight.kitGridType.value=grid?(port.actorField?2:1):0
  const dry=!quality||g.mode==='br'||g.map?.reactor
  kitLight.kitClimate.value=dry?0:g.mode==='siege'&&g.variant!==2?-1:1
  const sun=port?.sun
  if(sun){
    kitLight.kitSun.value.copy(sun.position).normalize()
    kitLight.kitSunTint.value.copy(sun.color).multiplyScalar(Math.min(1.45,sun.intensity*.36))
  }
}

export const kitGLSL=`
  uniform highp sampler3D kitGrid;
  uniform float kitGridType,kitClimate;
  uniform vec3 kitSun,kitSunTint;

  vec3 kitUVW(vec3 p){
    return kitGridType>1.5?(p+vec3(40.,4.,32.))*vec3(1./80.,1./16.,1./64.):
                            p*vec3(1./96.,1./8.,1./96.)+vec3(.5,0.,.5);
  }
  vec4 kitProbe(vec3 uv){
    if(kitGridType<.5||any(greaterThan(abs(uv-.5),vec3(.5))))return vec4(0.,0.,0.,1.);
    vec4 probe=texture(kitGrid,uv);
    if(kitGridType<1.5)return vec4(vec3(1.,.51,.21)*probe.r*probe.r,1.);
    return vec4(probe.rgb*probe.rgb,probe.a);
  }
`

// A single filtered lookup per visible fragment, regardless of light count.
// Reconstruct the world position from the *current* view. This also handles
// reflected and magnified passes, stowed pieces and instanced fallen actors.
export const unitLampGLSL=`
  vec3 kitPoint=cameraPosition-mat3(transpose(viewMatrix))*vViewPosition;
  vec4 kitSample=kitProbe(kitUVW(kitPoint));
  outgoingLight*=.52+.48*kitSample.a;
  outgoingLight+=diffuseColor.rgb*kitSample.rgb*1.72;
`

// Keep sub-pixel ripstop threads from moiré as the limb turns. The dark
// trough and bright ridge are paired so the weave averages back to the dye.
export const fabricGLSL=`
  float ripstop(vec2 uv,float footprint){
    vec2 weave=fract(uv*149.)-.5;
    float seam=min(abs(weave.x),abs(weave.y));
    return (smoothstep(.0,.051,seam)-smoothstep(.062,.142,seam)-.146)
        *(1.-smoothstep(.0008,.0038,footprint));
  }
  vec3 fibreRim(vec3 base,vec3 sky,float edge,float visibility,float wetness){
    return sqrt(max(vec3(.0),base))*sky*edge*visibility*(.94-.69*wetness);
  }
`

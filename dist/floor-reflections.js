// Short screen-space reflections for polished station flooring and wet piers.
// Port and Reactor already use a second camera on their ground plane.
// The half-resolution lighting pass supplies depth-consistent normals.
// Misses contribute zero: local material probes remain visible off-screen.
export const floorReflection=`
  uniform mat4 cameraPose;
  uniform int reflectionMode;
  vec2 projectView(vec3 p){
    return .5-.5*projection*p.xy/min(-.001,p.z);
  }
  float depthDelta(vec3 probe,vec2 uv){
    float buffer=texture2D(depth,uv).r;
    float z=span.x*span.y/(span.y-buffer*(span.y-span.x));
    return -probe.z-z;
  }
  vec3 sheen(vec3 p,vec3 n,float noise){
    if(reflectionMode==0||-p.z>22.)return vec3(0.);
    vec3 up=vec3(cameraPose[0].y,cameraPose[1].y,cameraPose[2].y);
    if(dot(up,n)<.993)return vec3(0.);
    vec3 world=mat3(cameraPose)*p+cameraPose[3].xyz;
    float level=floor(world.y/3.6+.5);
    if(abs(world.y-level*3.6)>.032)return vec3(0.);
    if(reflectionMode==1&&(level>2.5||(level==0.&&
       (abs(world.x)>22.||abs(world.z)>21.))))return vec3(0.);
    vec3 ray=reflect(normalize(p),up);
    float facing=dot(ray,up);
    if(facing<=.046)return vec3(0.);
    float gain=.054+.165*pow(1.-facing,3.);
    gain*=1.-smoothstep(12.,22.,-p.z);
    // Keep broad glints stable under camera movement by anchoring the
    // roughness pattern to the world, not to the pixel coordinates.
    float undulation=sin(world.z*19.+sin(world.x*3.7))*sin(world.x*12.7);
    ray+=vec3(.003,.011,0.)*(undulation+.17*(noise-.5));
    float last=.035;
    for(int i=1;i<=13;i++){
      float stepIndex=float(i)+.15*noise;
      float t=.085*stepIndex+.055*stepIndex*stepIndex;
      vec3 q=p+ray*t;
      vec2 uv=projectView(q);
      if(q.z>=-.1||any(greaterThan(abs(uv-.5),vec2(.495))))break;
      float dz=depthDelta(q,uv);
      if(dz>0.){
        // Binary refinement also rejects false hits caused by crossing
        // a depth discontinuity in front of the reflecting surface.
        for(int j=0;j<4;j++){
          float mid=.5*(last+t);
          vec3 b=p+ray*mid;
          if(depthDelta(b,projectView(b))>0.)t=mid;
          else last=mid;
        }
        q=p+ray*t;
        uv=projectView(q);
        float confidence=1.-smoothstep(.062,.21,abs(depthDelta(q,uv)));
        float vignette=max(abs(uv.x-.5),abs(uv.y-.5));
        confidence*=1.-smoothstep(.38,.5,vignette);
        confidence*=smoothstep(.15,.55,t)*(1.-smoothstep(6.,10.,t));
        vec3 lighting=min(texture2D(image,uv).rgb,vec3(2.4));
        return lighting*(confidence*gain);
      }
      last=t;
    }
    return vec3(0.);
  }
`

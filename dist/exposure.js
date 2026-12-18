// Adapt to long-term scene luminance on the GPU. Avoid the cost of a full
// mipmap chain or a readback. Sample the world before weapon/HUD composition.
export const meter=`
  uniform sampler2D image;
  uniform sampler2D lastMeter;
  uniform float seconds;
  uniform bool resetMeter;
  void main(){
    float sum=0., weights=0.;
    // A constant angular pattern avoids flicker as render scale changes.
    vec2 d=vec2(1.,0.);
    for(int i=0;i<96;i++){
      float r=(float(i)+.5)/96.;
      vec2 uv=.5+.485*sqrt(r)*d;
      vec3 scene=texture2D(image,uv).rgb;
      float y=clamp(dot(scene,vec3(.2126,.7152,.0722)),.019,1.08);
      float w=1.-.72*r;
      sum+=log2(y)*w;
      weights+=w;
      d=mat2(-.73737,.67549,-.67549,-.73737)*d;
    }
    float ev=clamp((log2(.207)-sum/weights)*.42,-.57,.79);
    float old=texture2D(lastMeter,vec2(.5)).r*2.-1.;
    float k=resetMeter?1.:1.-exp(-seconds*(ev<old?4.4:2.2));
    gl_FragColor=vec4(.5+.5*mix(old,ev,k),0.,0.,1.);
  }`

// Preserve highlight colour by compressing luminance first, then easing
// saturated out-of-gamut channels toward white. Colour grading remains in
// linear space and the display transform is applied just once at the end.
export const film=`
  uniform sampler2D meterResult;
  uniform bool adapt;
  uniform vec3 shadowHue, sunHue;
  vec3 develop(vec3 rgb){
    float ev=adapt?texture2D(meterResult,vec2(.5)).r*2.-1.:0.;
    rgb*=exp2(ev);
    vec3 coeff=vec3(.2126,.7152,.0722);
    float y=dot(rgb,coeff);
    vec3 tint=mix(shadowHue,sunHue,smoothstep(.03,.52,y));
    rgb=mix(vec3(y),rgb,1.036-.19*smoothstep(.62,2.1,y));
    rgb=max(vec3(.0),rgb*tint);
    // Fine-grained toe for shadow detail on dark uniforms.
    rgb=rgb*(1.17-.26*exp(-rgb*11.)) + vec3(.0013,.0019,.0027);
    float peak=max(rgb.r,max(rgb.g,rgb.b));
    float high=max(peak-.52,0.);
    float compressed=min(.52,peak)+.48*high/(high+.48);
    vec3 hue=rgb*(compressed/max(.0001,peak));
    vec3 x=max(rgb-.52,vec3(.0));
    vec3 soft=min(rgb,vec3(.52))+.48*(1.-exp(-x/.48));
    return mix(soft,hue,.34);
  }`

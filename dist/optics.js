import * as T from './lib/three.module.min.js'

// The eyepiece is attached to the optic, so its highlights and the edge of the
// exit pupil respond to the same sway and recoil as the actual tube.
export function optics(parent,own){
  const material=own(new T.ShaderMaterial({
    uniforms:{model:{value:0},power:{value:1},projection:{value:new T.Vector2(1,1)},aligned:{value:0},magnified:{value:0},picture:{value:null},screen:{value:new T.Vector2()},hasSource:{value:false}},
    transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:`
      varying vec2 q;
      varying vec3 eye;
      void main(){
        q=uv*2.-1.;
        vec4 mv=modelViewMatrix*vec4(position,1.);
        eye=normalize(-mv.xyz);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      uniform float model;
      uniform float power;
      uniform vec2 projection;
      uniform float aligned;
      uniform float magnified;
      uniform sampler2D picture;
      uniform vec2 screen;
      uniform bool hasSource;
      varying vec2 q;
      varying vec3 eye;
      float lineAt(float d,float w){
        float aa=max(1.e-6,fwidth(d)*.7);
        return 1.-smoothstep(w-aa,w+aa,abs(d));
      }
      float dust(vec2 xy){
        vec3 p=fract(vec3(xy.xyx)*.1031);
        p+=dot(p,p.yzx+33.33);
        return fract((p.x+p.y)*p.z);
      }
      void main(){
        float r=length(q);
        vec2 shift=eye.xy*.17;
        vec2 offset=vec2(.33,-.18)*(1.-aligned);
        float edge=smoothstep(.71,.99,length(q+offset));
        float glare=pow(max(0.,1.-abs(q.y-.39*q.x-.46+shift.y)*2.1),4.);
        float rim=smoothstep(.92,.97,r);
        // The coated lens reflects a cold sky and warm roof line. The bright
        // streak and its fainter internal reflection move with the eye.
        float horizon=q.y-.29*q.x+shift.y+shift.x;
        vec3 cool=mix(vec3(.009,.013,.016),vec3(.061,.128,.187),smoothstep(-.05,.74,horizon));
        cool+=vec3(.22,.094,.035)*pow(clamp(-q.y+.12*q.x,0.,1.),3.);
        float reflection=1.-smoothstep(.012,.39,abs(horizon-.08));
        cool+=vec3(.27,.174,.075)*reflection*reflection;
        cool*=.91+.09*cos(33.*horizon+4.*q.x);
        cool+=vec3(.24,.292,.35)*pow(max(0.,1.-abs(horizon-.59)*6.),3.);
        cool+=vec3(.078,.132,.096)*pow(max(0.,1.-length(q+shift*2.+vec2(.34,.46))*4.),3.);
        vec3 tint=mix(cool,vec3(.004,.008,.012),edge*.74);
        tint+=.125*step(.997,dust(floor(q*76.)))*(1.-aligned);
        float opacity=mix(.28,.99,magnified)*(1.-aligned)+aligned*.044;
        opacity=mix(opacity,1.,rim*.85);
        opacity+=edge*aligned*.27;
        tint+=glare*vec3(.27,.29,.26)*(1.-aligned);
        // Reticles are collimated. Even as the rifle sways off axis the
        // aiming mark remains on the ray used by the simulation.
        vec2 fromCenter=gl_FragCoord.xy*screen-.5;
        vec2 field=fromCenter*vec2(screen.y/screen.x,1.);
        float fade=smoothstep(.825,.992,aligned)*(1.-rim);
        float px=screen.y;
        float etched=0.,lit=0.;
        vec3 emitter=vec3(2.12,.047,.009);
        float point=length(field);
        if(magnified>.5){
          if(hasSource){
            vec2 uvScene=.5+fromCenter*projection*(1.+.012*r*r);
            vec3 scene=texture2D(picture,uvScene).rgb;
            if(r>.61){
              vec2 fringe=q*screen*smoothstep(.61,1.,r)*1.14;
              scene.r=texture2D(picture,uvScene-fringe).r;
              scene.b=texture2D(picture,uvScene+fringe).b;
            }
            float opened=smoothstep(.62,.979,aligned);
            vec2 pupil=q+vec2(-.47,.32)*(1.-opened)+eye.xy*.044;
            float falloff=smoothstep(.68,1.,length(pupil));
            vec3 glass=scene*vec3(.974,1.023,1.011)*(1.-.84*falloff);
            glass+=.013*cool+.02*glare;
            tint=mix(tint,glass,opened);
            opacity=mix(opacity,1.,opened);
          }
          float x=abs(field.x),y=abs(field.y);
          float weight=max(px*.55,.00074);
          if(model<2.5||model>7.5){
            // First focal plane. Fine graduations stay proportional to
            // the image as the magnification ring is adjusted.
            vec2 mil=field/(.006*power);
            vec2 m=abs(mil);
            vec2 dv=abs(fract(mil+.5)-.5);
            vec2 major=1.-step(.44,abs(mod(m+.5,5.)-.5));
            float tickX=lineAt(dv.x,weight/(.006*power))*step(m.y,.24+.27*major.x)*step(1.,m.x+.125);
            float tickY=lineAt(dv.y,weight/(.006*power))*step(m.x,.24+.27*major.y)*step(1.,m.y+.125);
            etched=max(tickX,tickY);
            etched=max(etched,max(lineAt(x,weight),lineAt(y,weight))*smoothstep(.005,.009,point));
            etched=max(etched,max(lineAt(x,.0035),lineAt(y,.0035))*smoothstep(.175,.189,point));
            if(mil.y< -1.9&&mil.y> -7.1){
              float drops=lineAt(dv.x+dv.y,.077)*step(m.x,-mil.y*.52)*step(.6,m.x);
              etched=max(etched,drops);
            }
            lit=lineAt(point,max(.0014,1.02*px));
            if(model>7.5){
              float post=step(field.y,0.)*step(x,min(.0048,-field.y*.43));
              etched=max(post,max(lineAt(x,weight),lineAt(y,weight))*.86);
              etched=max(etched,step(.053,x)*lineAt(y,.0049));
              lit=0.;
            }
          }else{
            // Fixed prism. The drop bars get narrower below the chevron.
            float arc=lineAt(point-.044,.0018)*smoothstep(-.033,-.024,field.y);
            lit=max(arc,lineAt(field.y+x*.78,.0015)*step(x,.009));
            lit=max(lit,lineAt(point,max(.001,.82*px)));
            float stepY=abs(fract(-field.y/.019+.5)-.5)*.019;
            float bars=lineAt(stepY,weight)*step(x,.026+.105*field.y)*step(field.y,-.029);
            etched=max(bars,lineAt(x,weight)*step(field.y,-.014));
            etched=max(etched,lineAt(y,weight*1.55)*step(.057,x));
            etched=max(etched,lineAt(y,.004)*step(.122,x));
          }
        }else if(model<4.){
          float ring=lineAt(point-.0215,max(.00084,.69*px));
          float x=abs(field.x),y=abs(field.y);
          float post=lineAt(min(x,y),max(.00088,.62*px))*step(.018,point)*step(point,.028);
          lit=max(max(ring,post)*.84,lineAt(point,max(.0014,px)));
          tint+=vec3(.04,.16,.15)*aligned;
          opacity+=.021*aligned;
        }else{
          lit=lineAt(point,max(.00197,1.12*px));
          emitter=vec3(2.8,.071,.008);
        }
        float bloom=exp(-point*280.)*.215;
        float ink=clamp(etched*fade,0.,1.);
        tint=mix(tint,vec3(.0021,.0028,.003),ink);
        float intensity=clamp((lit+bloom)*fade,0.,1.);
        tint=mix(tint,emitter,intensity);
        opacity=max(opacity,max(ink,intensity));
        gl_FragColor=vec4(tint,clamp(opacity,0.,1.));
        #include <colorspace_fragment>
      }`
  }))
  const lens=new T.Mesh(own(new T.CircleGeometry(1,48)),material)
  parent.add(lens)
  parent.userData.lens=material.uniforms
  return (weapon,ads)=>{
    const scope=weapon===2||weapon===3||weapon===8
    lens.visible=scope||weapon===1||weapon===7
    lens.position.set(0,weapon===8?.148:weapon===2?.17:weapon===3?.163:.151,weapon===8?.13:weapon===2?.136:weapon===3?.104:weapon===7?-.087:.016)
    lens.scale.setScalar(weapon===8?.0348:weapon===2?.0454:weapon===3?.036:weapon===7?.028:.0359)
    material.uniforms.model.value=weapon
    material.uniforms.aligned.value=ads
    material.uniforms.magnified.value=+scope
  }
}

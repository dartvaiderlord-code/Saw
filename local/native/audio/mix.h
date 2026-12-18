// A bounded stereo mixer. Sample buffers are owned by the native bank,
// never by V8. The output thread makes no allocations or calls into JS.
#include <math.h>
#include <stdint.h>
#include <string.h>

enum { RATE = 48000, FRAMES = 384, VOICES = 96, CLIPS = 512, STRIDE = 9 };
typedef struct { float *left, *right; unsigned frames; } Sample;
typedef struct {
    float key;
    unsigned sample, delay, loop;
    double position;
    float speed, left, right, filtered[2], dc[2];
} Voice;
typedef struct { Voice voices[VOICES]; } Session;

static int16_t soft_limit(float x){
    float peak=fabsf(x);
    if(peak>.63f){
        float excess=peak-.63f;
        float mag=.63f+.36f*excess/(.36f+excess);
        x=x<0?-mag:mag;
    }
    return (int16_t)(x*32767.f);
}
static float between(float v,float lo,float hi){
    return v>=lo?(v<=hi?v:hi):lo;
}
static float filtered(Voice *v, int ear, float x, float low, float high){
    v->filtered[ear]+=low*(x-v->filtered[ear]);
    v->dc[ear]+=high*(v->filtered[ear]-v->dc[ear]);
    return v->filtered[ear]-v->dc[ear];
}
// Each slot carries a serial to distinguish a fresh sound from a gain /
// pan update. Delay, rate and end time thus do not depend on the render FPS.
static void mix(Session *session,const Sample *samples,const float *control,int16_t *out){
    float result[FRAMES*2]={0};
    for(unsigned j=0;j<VOICES;j++,control+=STRIDE){
        Voice *v=&session->voices[j];
        if(!(control[0]>0)){v->key=0;continue;}
        unsigned sample=(unsigned)between(control[1],0,CLIPS-1);
        const Sample *s=&samples[sample];
        if(s->frames<2)continue;
        float speed=between(control[6],.03f,4.f);
        if(v->key!=control[0]){
            *v=(Voice){.key=control[0],.sample=sample,.speed=speed,.loop=control[3]!=0,
                       .delay=(unsigned)between(control[2],0,10*RATE)};
        }
        if(v->delay>=FRAMES){v->delay-=FRAMES;continue;}
        if(v->position>=s->frames)continue;
        const float left=between(control[4],0,4), right=between(control[5],0,4);
        const float low=between(control[7],.001f,1), high=between(control[8],0,.5f);
        for(int i=(int)v->delay;i<FRAMES;i++){
            unsigned n=(unsigned)v->position;
            unsigned m=n+1;
            if(m>=s->frames)m=v->loop?0:n;
            float t=(float)(v->position-n);
            float a=s->left[n]+t*(s->left[m]-s->left[n]);
            float b=s->right[n]+t*(s->right[m]-s->right[n]);
            v->left+=.012f*(left-v->left);
            v->right+=.012f*(right-v->right);
            v->speed+=.006f*(speed-v->speed);
            result[2*i]+=filtered(v,0,a,low,high)*v->left;
            result[2*i+1]+=filtered(v,1,b,low,high)*v->right;
            v->position+=v->speed;
            if(v->position>=s->frames){
                if(!v->loop)break;
                do { v->position-=s->frames; } while(v->position>=s->frames);
            }
        }
        v->delay=0;
    }
    for(unsigned i=0;i<FRAMES*2;i++)out[i]=soft_limit(result[i]);
}

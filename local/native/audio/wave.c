// Optional backup for a missing Windows Web Audio component. The thread
// owns waveOutWrite, V8 communicates only via one fixed-size control block.
#define WINVER 0x0a00
#define _WIN32_WINNT WINVER
#define WIN32_LEAN_AND_MEAN
#define NAPI_VERSION 8
#include <windows.h>
#include <mmsystem.h>
#include <node_api.h>
#include <stdlib.h>
#include "mix.h"

enum { QUEUE = 4 };
typedef struct {
    HANDLE stop, ready, thread;
    HWAVEOUT wave;
    WAVEHDR headers[QUEUE];
    int16_t pcm[QUEUE][FRAMES*2];
    Sample bank[CLIPS];
    unsigned loaded;
    CRITICAL_SECTION lock;
    float controls[VOICES*STRIDE];
    Session session;
    volatile LONG blocks;
} Audio;

static DWORD WINAPI stream(LPVOID p){
    Audio *a=p;
    HANDLE events[]={a->stop,a->ready};
    float controls[VOICES*STRIDE];
    unsigned i=0;
    for(;;){
        WAVEHDR *w=&a->headers[i];
        if(w->dwFlags&WHDR_INQUEUE){
            if(WaitForMultipleObjects(2,events,FALSE,1000)!=WAIT_OBJECT_0+1)break;
            continue;
        }
        if(WaitForSingleObject(a->stop,0)!=WAIT_TIMEOUT)break;
        EnterCriticalSection(&a->lock);
        memcpy(controls,a->controls,sizeof controls);
        LeaveCriticalSection(&a->lock);
        mix(&a->session,a->bank,controls,a->pcm[i]);
        if(waveOutWrite(a->wave,w,sizeof(*w)))break;
        InterlockedIncrement(&a->blocks);
        i=(i+1)%QUEUE;
    }
    return 0;
}

static void stop(Audio *a){
    if(a->thread){
        SetEvent(a->stop);
        WaitForSingleObject(a->thread,INFINITE);
        CloseHandle(a->thread);
        a->thread=NULL;
    }
    if(a->wave){
        waveOutReset(a->wave);
        for(int i=0;i<QUEUE;i++){
            WAVEHDR *w=&a->headers[i];
            if(w->dwFlags&WHDR_PREPARED)waveOutUnprepareHeader(a->wave,w,sizeof(*w));
        }
        waveOutClose(a->wave);a->wave=NULL;
    }
    if(a->ready){CloseHandle(a->ready);a->ready=NULL;}
    if(a->stop){CloseHandle(a->stop);a->stop=NULL;}
    for(unsigned i=0;i<a->loaded;i++) free(a->bank[i].left);
    a->loaded=0;
    memset(a->bank,0,sizeof a->bank);
    memset(a->headers,0,sizeof a->headers);
    memset(a->controls,0,sizeof a->controls);
    memset(&a->session,0,sizeof a->session);
}
static void cleanup(void *data){
    Audio *a=data;
    stop(a);DeleteCriticalSection(&a->lock);free(a);
}
static napi_value failure(napi_env env,const char *msg){
    napi_throw_error(env,NULL,msg);return NULL;
}
#define REQUEST(n) napi_value args[(n)+1]; size_t argc=(n)+1; void *data; \
    if(napi_get_cb_info(env,info,&argc,args,NULL,&data)!=napi_ok||argc!=(n)) \
        return failure(env,"Wrong audio argument count"); \
    Audio *a=data

static float *floats(napi_env env,napi_value arg,size_t *count){
    napi_typedarray_type type;
    void *ptr;
    if(napi_get_typedarray_info(env,arg,&type,count,&ptr,NULL,NULL)!=napi_ok||type!=napi_float32_array)return NULL;
    return ptr;
}
static napi_value load(napi_env env,napi_callback_info info){
    REQUEST(2);
    size_t l=0,r=0;
    float *left=floats(env,args[0],&l),*right=floats(env,args[1],&r);
    if(a->thread||a->loaded>=CLIPS||!left||!right||l!=r||l<2||l>RATE*240)
        return failure(env,"Invalid PCM sample");
    float *clip=malloc(sizeof(float)*l*(left==right?1:2));
    if(!clip)return failure(env,"Cannot allocate PCM buffer");
    memcpy(clip,left,l*sizeof(float));
    if(left!=right)memcpy(clip+l,right,l*sizeof(float));
    napi_value id;
    napi_create_uint32(env,a->loaded,&id);
    a->bank[a->loaded++]=(Sample){clip,left==right?clip:clip+l,(unsigned)l};
    return id;
}
static napi_value start(napi_env env,napi_callback_info info){
    REQUEST(0);
    if(a->thread)return failure(env,"Audio is already running");
    a->stop=CreateEventW(NULL,TRUE,FALSE,NULL);
    a->ready=CreateEventW(NULL,FALSE,FALSE,NULL);
    if(!a->stop||!a->ready)goto fault;
    WAVEFORMATEX format={WAVE_FORMAT_PCM,2,RATE,RATE*4,4,16,0};
    if(waveOutOpen(&a->wave,WAVE_MAPPER,&format,(DWORD_PTR)a->ready,0,CALLBACK_EVENT)!=MMSYSERR_NOERROR)
        goto fault;
    for(int i=0;i<QUEUE;i++){
        WAVEHDR *w=&a->headers[i];
        w->lpData=(LPSTR)a->pcm[i];
        w->dwBufferLength=sizeof a->pcm[i];
        if(waveOutPrepareHeader(a->wave,w,sizeof(*w)))goto fault;
    }
    a->blocks=0;
    a->thread=CreateThread(NULL,0,stream,a,0,NULL);
    if(!a->thread)goto fault;
    return NULL;
fault:
    stop(a);return failure(env,"Cannot open a WinMM stereo playback device");
}
static napi_value submit(napi_env env,napi_callback_info info){
    REQUEST(1);
    size_t count;
    float *commands=floats(env,args[0],&count);
    if(!commands||count!=VOICES*STRIDE)return failure(env,"Invalid audio controls");
    EnterCriticalSection(&a->lock);
    memcpy(a->controls,commands,sizeof a->controls);
    LeaveCriticalSection(&a->lock);
    napi_value value;
    napi_create_uint32(env,(uint32_t)a->blocks,&value);
    return value;
}
static napi_value release(napi_env env,napi_callback_info info){
    REQUEST(0);
    stop(a);return NULL;
}
NAPI_MODULE_INIT(){
    Audio *a=calloc(1,sizeof(Audio));
    if(!a)return failure(env,"Cannot allocate WinMM device");
    InitializeCriticalSection(&a->lock);
    if(napi_add_env_cleanup_hook(env,cleanup,a)!=napi_ok){
        cleanup(a);return failure(env,"Cannot initialise audio cleanup");
    }
    const char *names[]={"load","start","submit","close"};
    napi_callback functions[]={load,start,submit,release};
    for(unsigned i=0;i<sizeof functions/sizeof functions[0];i++){
        napi_value f;
        if(napi_create_function(env,names[i],NAPI_AUTO_LENGTH,functions[i],a,&f)!=napi_ok||
           napi_set_named_property(env,exports,names[i],f)!=napi_ok)
            return failure(env,"Cannot create audio function");
    }
    return exports;
}

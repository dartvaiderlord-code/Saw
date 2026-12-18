// Single game window. Poll and present on the JavaScript thread. The renderer
// owns the EGL surface, so a close request only sets a flag until win.close().
#define WINVER 0x0a00
#define _WIN32_WINNT WINVER
#define WIN32_LEAN_AND_MEAN
#define NAPI_VERSION 8
#include <windows.h>
#include <windowsx.h>
#include <dwmapi.h>
#include <node_api.h>
#include <stdbool.h>
#include <stdint.h>
#include <string.h>

#define CLASS L"Breakwater.Native.15"
#define ICON_ID 102
#define ARRAYSIZEOF(a) (sizeof(a) / sizeof((a)[0]))
#define EVENT_COUNT 261
#define MOUSE(i) (256 + (i))
#define TRY(expr) do { if ((expr) != napi_ok) { napi_throw_error(env, NULL, #expr); return NULL; } } while (0)

static struct State {
    HWND hwnd;
    HINSTANCE module;
    WINDOWPLACEMENT normal;
    LONG_PTR style, exstyle;
    DPI_AWARENESS_CONTEXT oldDpi;
    DPI_AWARENESS_CONTEXT (WINAPI *setDpi)(DPI_AWARENESS_CONTEXT);
    int width, height, x, y, dx, dy, wheel;
    bool locked, focus, fullscreen, quit, raw, changing;
    bool held[EVENT_COUNT], pressed[EVENT_COUNT], released[EVENT_COUNT];
} s;

static const char *const names[EVENT_COUNT] = {
    [VK_BACK]="Backspace", [VK_TAB]="Tab", [VK_RETURN]="Enter",
    [VK_CAPITAL]="CapsLock", [VK_ESCAPE]="Escape", [VK_SPACE]="Space",
    [VK_PRIOR]="PageUp",[VK_NEXT]="PageDown",[VK_END]="End",[VK_HOME]="Home",
    [VK_LEFT]="ArrowLeft",[VK_UP]="ArrowUp",[VK_RIGHT]="ArrowRight",[VK_DOWN]="ArrowDown",
    [VK_INSERT]="Insert", [VK_DELETE]="Delete", [VK_PAUSE]="Pause",
    ['0']="Digit0","Digit1","Digit2","Digit3","Digit4","Digit5","Digit6","Digit7","Digit8","Digit9",
    ['A']="KeyA","KeyB","KeyC","KeyD","KeyE","KeyF","KeyG","KeyH","KeyI","KeyJ","KeyK","KeyL","KeyM",
          "KeyN","KeyO","KeyP","KeyQ","KeyR","KeyS","KeyT","KeyU","KeyV","KeyW","KeyX","KeyY","KeyZ",
    [VK_NUMPAD0]="Numpad0","Numpad1","Numpad2","Numpad3","Numpad4","Numpad5","Numpad6","Numpad7","Numpad8","Numpad9",
    [VK_MULTIPLY]="NumpadMultiply",[VK_ADD]="NumpadAdd",[VK_SUBTRACT]="NumpadSubtract",
    [VK_DECIMAL]="NumpadDecimal",[VK_DIVIDE]="NumpadDivide",[VK_SEPARATOR]="NumpadEnter",
    [VK_F1]="F1","F2","F3","F4","F5","F6","F7","F8","F9","F10","F11","F12",
    [VK_LSHIFT]="ShiftLeft", [VK_RSHIFT]="ShiftRight", [VK_LCONTROL]="ControlLeft", [VK_RCONTROL]="ControlRight",
    [VK_LMENU]="AltLeft",[VK_RMENU]="AltRight",[VK_LWIN]="MetaLeft",[VK_RWIN]="MetaRight",
    [VK_OEM_1]="Semicolon", [VK_OEM_2]="Slash", [VK_OEM_3]="Backquote", [VK_OEM_4]="BracketLeft",
    [VK_OEM_5]="Backslash", [VK_OEM_6]="BracketRight", [VK_OEM_7]="Quote",
    [VK_OEM_PLUS]="Equal",[VK_OEM_MINUS]="Minus",[VK_OEM_COMMA]="Comma",[VK_OEM_PERIOD]="Period",
    [MOUSE(0)]="Mouse0","Mouse1","Mouse2","Mouse3","Mouse4"
};

// Use physical scan codes for letter keys, including on non-Latin layouts.
static unsigned keycode(WPARAM vk, LPARAM flags) {
    const UINT scan = (flags >> 16) & 255;
    bool extended = (flags & (1L<<24)) != 0;
    if (vk == VK_SHIFT) return scan == 0x36 ? VK_RSHIFT : VK_LSHIFT;
    if (vk == VK_CONTROL) return extended ? VK_RCONTROL : VK_LCONTROL;
    if (vk == VK_MENU) return extended ? VK_RMENU : VK_LMENU;
    if (vk == VK_RETURN && extended) return VK_SEPARATOR;
    if (!extended) {
        if (scan >= 0x10 && scan <= 0x19) return "QWERTYUIOP"[scan - 0x10];
        if (scan >= 0x1E && scan <= 0x26) return "ASDFGHJKL"[scan - 0x1E];
        if (scan >= 0x2C && scan <= 0x32) return "ZXCVBNM"[scan - 0x2C];
        if (scan >= 0x02 && scan <= 0x0B) return "1234567890"[scan - 2];
        if (scan >= 0x47 && scan <= 0x53) {
            const UINT pad[] = {VK_NUMPAD7,VK_NUMPAD8,VK_NUMPAD9,VK_SUBTRACT,VK_NUMPAD4,VK_NUMPAD5,VK_NUMPAD6,VK_ADD,
                                VK_NUMPAD1,VK_NUMPAD2,VK_NUMPAD3,VK_NUMPAD0,VK_DECIMAL};
            return pad[scan - 0x47];
        }
    }
    return (unsigned)vk;
}
static void transition(unsigned key, bool down) {
    if (key >= EVENT_COUNT || !names[key] || s.held[key] == down) return;
    s.held[key] = down;
    if (down) s.pressed[key] = true;
    else s.released[key] = true;
}
static void confine(void) {
    if (!s.locked || !s.hwnd || !s.focus || IsIconic(s.hwnd)) return;
    RECT rc;
    if (!GetClientRect(s.hwnd,&rc) || rc.right<=0 || rc.bottom<=0) return;
    MapWindowPoints(s.hwnd, NULL, (POINT*)&rc, 2);
    ClipCursor(&rc);
    SetCursor(NULL);
    if (!s.raw) SetCursorPos(rc.left+s.width/2,rc.top+s.height/2);
}
static void lock_mouse(bool lock) {
    lock = lock && s.focus && !s.quit;
    if (lock == s.locked) return;
    s.locked=lock;
    s.dx=s.dy=0;
    if (lock) {
        RAWINPUTDEVICE device={1,2,0,s.hwnd};
        s.raw=RegisterRawInputDevices(&device,1,sizeof(device))!=0;
        confine();
    } else {
        if (s.raw) {
            RAWINPUTDEVICE device={1,2,RIDEV_REMOVE,NULL};
            RegisterRawInputDevices(&device,1,sizeof(device));
            s.raw=false;
        }
        ClipCursor(NULL);
        SetCursor(LoadCursorW(NULL,IDC_ARROW));
        POINT pos;
        if (s.focus && GetCursorPos(&pos) && ScreenToClient(s.hwnd,&pos)) {s.x=pos.x;s.y=pos.y;}
    }
}
static void release_input(void) {
    s.focus=false;
    lock_mouse(false);
    for (unsigned i=0;i<EVENT_COUNT;i++) transition(i,false);
    memset(s.pressed,0,sizeof(s.pressed));
    s.dx=s.dy=s.wheel=0;
}
static void resize(HWND hwnd) {
    RECT r;
    if (GetClientRect(hwnd,&r) && r.right>0 && r.bottom>0) {
        s.width=r.right;
        s.height=r.bottom;
    }
    confine();
}
static void fit_monitor(HWND hwnd) {
    MONITORINFO info={.cbSize=sizeof(info)};
    if (!GetMonitorInfoW(MonitorFromWindow(hwnd,MONITOR_DEFAULTTONEAREST),&info)) return;
    const RECT r=info.rcMonitor; // Includes the taskbar region, in physical pixels.
    SetWindowPos(hwnd,HWND_TOP,r.left,r.top,r.right-r.left,r.bottom-r.top,
                 SWP_NOOWNERZORDER|SWP_FRAMECHANGED|SWP_SHOWWINDOW);
}
static void toggle(void) {
    HWND hwnd=s.hwnd;
    if (!hwnd || s.changing || s.quit) return;
    s.changing=true;
    if (!s.fullscreen) {
        s.normal.length=sizeof(s.normal);
        if (!GetWindowPlacement(hwnd,&s.normal)) {s.changing=false;return;}
        s.style=GetWindowLongPtrW(hwnd,GWL_STYLE);
        s.exstyle=GetWindowLongPtrW(hwnd,GWL_EXSTYLE);
        if (IsZoomed(hwnd)) ShowWindow(hwnd,SW_RESTORE);
        s.fullscreen=true;
        SetWindowLongPtrW(hwnd,GWL_STYLE,WS_POPUP|WS_VISIBLE|WS_CLIPCHILDREN|WS_CLIPSIBLINGS);
        SetWindowLongPtrW(hwnd,GWL_EXSTYLE,WS_EX_APPWINDOW);
        fit_monitor(hwnd);
    } else {
        s.fullscreen=false;
        SetWindowLongPtrW(hwnd,GWL_STYLE,s.style);
        SetWindowLongPtrW(hwnd,GWL_EXSTYLE,s.exstyle);
        SetWindowPlacement(hwnd,&s.normal);
        SetWindowPos(hwnd,NULL,0,0,0,0,SWP_NOZORDER|SWP_NOOWNERZORDER|SWP_NOSIZE|SWP_NOMOVE|SWP_FRAMECHANGED);
    }
    s.changing=false;
    resize(hwnd);
}
static LRESULT CALLBACK proc(HWND hwnd, UINT message, WPARAM w, LPARAM l) {
    switch (message) {
    case WM_ERASEBKGND: return 1;
    case WM_PAINT: {PAINTSTRUCT paint; BeginPaint(hwnd,&paint); EndPaint(hwnd,&paint);return 0;}
    case WM_GETMINMAXINFO: ((MINMAXINFO*)l)->ptMinTrackSize=(POINT){640,420};return 0;
    case WM_SETFOCUS: s.focus=true;return 0;
    case WM_KILLFOCUS: release_input();return 0;
    case WM_ACTIVATEAPP: if (!w) release_input();break;
    case WM_MOVE: confine();break;
    case WM_SIZE:
        if (w==SIZE_MINIMIZED) release_input();
        else resize(hwnd);
        return 0;
    case WM_DISPLAYCHANGE: if (s.fullscreen && !s.changing) fit_monitor(hwnd);return 0;
    case WM_DPICHANGED:
        if (!s.changing) {
            if (s.fullscreen) fit_monitor(hwnd);
            else {
                const RECT r=*(RECT*)l;
                SetWindowPos(hwnd,NULL,r.left,r.top,r.right-r.left,r.bottom-r.top,SWP_NOZORDER|SWP_NOACTIVATE);
            }
        }
        return 0;
    case WM_SETCURSOR:
        if (s.locked && LOWORD(l)==HTCLIENT) {SetCursor(NULL);return TRUE;}
        break;
    case WM_INPUT:
        if (s.locked && s.raw && GET_RAWINPUT_CODE_WPARAM(w)==RIM_INPUT) {
            RAWINPUT raw;
            UINT bytes=sizeof(raw);
            if (GetRawInputData((HRAWINPUT)l,RID_INPUT,&raw,&bytes,sizeof(RAWINPUTHEADER))==sizeof(raw)
                && raw.header.dwType==RIM_TYPEMOUSE) {
                if (!(raw.data.mouse.usFlags&MOUSE_MOVE_ABSOLUTE)) {
                    s.dx+=raw.data.mouse.lLastX;
                    s.dy+=raw.data.mouse.lLastY;
                }
            }
        }
        break;  // Foreground WM_INPUT requires DefWindowProc for cleanup.
    case WM_MOUSEMOVE:
        if (s.locked && !s.raw) {
            int dx=GET_X_LPARAM(l)-s.width/2,dy=GET_Y_LPARAM(l)-s.height/2;
            if (dx || dy) {s.dx+=dx;s.dy+=dy;confine();}
        } else if (!s.locked) {s.x=GET_X_LPARAM(l);s.y=GET_Y_LPARAM(l);}
        return 0;
    case WM_LBUTTONDOWN: case WM_LBUTTONUP:
    case WM_MBUTTONDOWN: case WM_MBUTTONUP:
    case WM_RBUTTONDOWN: case WM_RBUTTONUP:
    case WM_XBUTTONDOWN: case WM_XBUTTONUP: {
        bool down=message==WM_LBUTTONDOWN || message==WM_RBUTTONDOWN || message==WM_MBUTTONDOWN || message==WM_XBUTTONDOWN;
        bool extra=message==WM_XBUTTONDOWN || message==WM_XBUTTONUP;
        int btn=extra ? (GET_XBUTTON_WPARAM(w)==XBUTTON1?3:4)
            : message==WM_LBUTTONDOWN||message==WM_LBUTTONUP ? 0
            : message==WM_MBUTTONDOWN||message==WM_MBUTTONUP ? 1:2;
        if (!s.locked) {s.x=GET_X_LPARAM(l);s.y=GET_Y_LPARAM(l);}
        if (down) SetFocus(hwnd);
        transition(MOUSE(btn),down);
        return extra ? TRUE:0;
    }
    case WM_MOUSEWHEEL: s.wheel-=GET_WHEEL_DELTA_WPARAM(w);return 0;
    case WM_SYSKEYDOWN: case WM_KEYDOWN:
    case WM_SYSKEYUP: case WM_KEYUP: {
        bool down=message==WM_SYSKEYDOWN||message==WM_KEYDOWN;
        bool alt=(l&(1L<<29))!=0;
        if (w==VK_F11 || (alt&&w==VK_RETURN)) {
            if (down && !(l&(1L<<30))) toggle();
            return 0;
        }
        if (w==VK_F4 && alt) break;
        transition(keycode(w,l),down);
        if (message==WM_SYSKEYDOWN||message==WM_SYSKEYUP) break;
        return 0;
    }
    case WM_SYSCOMMAND: if ((w&0xfff0)==SC_KEYMENU) return 0; break;
    case WM_CLOSE: release_input();s.quit=true;return 0;
    case WM_DESTROY: release_input();s.quit=true;s.hwnd=NULL;return 0;
    }
    return DefWindowProcW(hwnd,message,w,l);
}

static void cleanup(void *unused) {
    (void)unused;
    release_input();
    if (s.hwnd) DestroyWindow(s.hwnd);
    if (s.module) UnregisterClassW(CLASS,s.module);
    if (s.oldDpi && s.setDpi) s.setDpi(s.oldDpi);
    s.oldDpi=NULL;
    s.module=NULL;
    s.quit=true;
}

static napi_value open_game(napi_env env,napi_callback_info info) {
    if (s.hwnd) {napi_throw_error(env,NULL,"Game already open");return NULL;}
    size_t count=3;
    napi_value argv[3],result;
    TRY(napi_get_cb_info(env,info,&count,argv,NULL,NULL));
    wchar_t title[192]=L"BREAKWATER";
    int32_t width=1280,height=720;
    if (count>=1) TRY(napi_get_value_string_utf16(env,argv[0],(char16_t*)title,ARRAYSIZEOF(title),NULL));
    if (count>=2) TRY(napi_get_value_int32(env,argv[1],&width));
    if (count>=3) TRY(napi_get_value_int32(env,argv[2],&height));
    cleanup(NULL);
    memset(&s,0,sizeof(s));
    if (!GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS|GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
                           (LPCWSTR)&s,&s.module)) goto failure;
    union {FARPROC proc; DPI_AWARENESS_CONTEXT (WINAPI *dpi)(DPI_AWARENESS_CONTEXT);} api;
    api.proc=GetProcAddress(GetModuleHandleW(L"user32.dll"),"SetThreadDpiAwarenessContext");
    s.setDpi=api.dpi;
    if (s.setDpi) {
        s.oldDpi=s.setDpi(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        if (!s.oldDpi) s.oldDpi=s.setDpi(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE);
    } else SetProcessDPIAware();

    WNDCLASSEXW wc={.cbSize=sizeof(wc),.lpfnWndProc=proc,.hInstance=s.module,.lpszClassName=CLASS,
        .style=CS_OWNDC,.hCursor=LoadCursorW(NULL,IDC_ARROW),
        .hIcon=LoadIconW(s.module,MAKEINTRESOURCEW(ICON_ID)),
        .hIconSm=(HICON)LoadImageW(s.module,MAKEINTRESOURCEW(ICON_ID),IMAGE_ICON,GetSystemMetrics(SM_CXSMICON),GetSystemMetrics(SM_CYSMICON),LR_SHARED)};
    if (!RegisterClassExW(&wc)) goto failure;
    RECT work;
    if (!SystemParametersInfoW(SPI_GETWORKAREA,0,&work,0)) goto failure;
    DWORD style=WS_OVERLAPPEDWINDOW|WS_CLIPSIBLINGS|WS_CLIPCHILDREN,ex=WS_EX_APPWINDOW;
    RECT r={0,0,max(640,min(width,16384)),max(380,min(height,16384))};
    if (!AdjustWindowRectEx(&r,style,FALSE,ex)) goto failure;
    width=min(work.right-work.left,r.right-r.left);
    height=min(work.bottom-work.top,r.bottom-r.top);
    s.hwnd=CreateWindowExW(ex,CLASS,title,style,(work.left+work.right-width)/2,(work.top+work.bottom-height)/2,
                          width,height,NULL,NULL,s.module,NULL);
    if (!s.hwnd) goto failure;
    BOOL dark=TRUE;
    DwmSetWindowAttribute(s.hwnd,20,&dark,sizeof(dark));
    ShowWindow(s.hwnd,SW_SHOW);
    SetForegroundWindow(s.hwnd);
    SetFocus(s.hwnd);
    UpdateWindow(s.hwnd);
    resize(s.hwnd);
    s.focus=GetFocus()==s.hwnd;
    TRY(napi_create_double(env,(double)(uintptr_t)s.hwnd,&result));
    return result;
failure: {
        const DWORD err=GetLastError();
        char msg[96];
        wsprintfA(msg,"Win32 window creation failed (%lu)",err);
        cleanup(NULL);
        napi_throw_error(env,NULL,msg);
        return NULL;
    }
}

static napi_value read_input(napi_env env,napi_callback_info info) {
    (void)info;
    MSG msg;
    // Do not consume messages for other windows belonging to the runtime.
    while (s.hwnd && PeekMessageW(&msg,s.hwnd,0,0,PM_REMOVE)) {
        if (msg.message==WM_QUIT) {s.quit=true;break;}
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    napi_value result,val;
    TRY(napi_create_object(env,&result));
#define NUMBER(key) do {TRY(napi_create_int32(env,s.key,&val)); TRY(napi_set_named_property(env,result,#key,val));} while (0)
#define FLAG(key) do {TRY(napi_get_boolean(env,s.key,&val)); TRY(napi_set_named_property(env,result,#key,val));} while (0)
    NUMBER(width);NUMBER(height);NUMBER(x);NUMBER(y);NUMBER(dx);NUMBER(dy);
    FLAG(focus);FLAG(locked);FLAG(fullscreen);FLAG(quit);
    TRY(napi_create_int32(env,s.wheel/WHEEL_DELTA,&val));
    TRY(napi_set_named_property(env,result,"wheel",val));
    s.wheel%=WHEEL_DELTA;
    s.dx=s.dy=0;
    napi_value arrays[3];
    const char *const labels[]={"keys","pressed","released"};
    const bool *states[]={s.held,s.pressed,s.released};
    uint32_t sizes[3]={0};
    for (int i=0;i<3;i++) {
        TRY(napi_create_array(env,&arrays[i]));
        TRY(napi_set_named_property(env,result,labels[i],arrays[i]));
    }
    for (unsigned k=0;k<EVENT_COUNT;k++) {
        if (!s.held[k] && !s.pressed[k] && !s.released[k]) continue;
        TRY(napi_create_string_latin1(env,names[k],NAPI_AUTO_LENGTH,&val));
        for (int i=0;i<3;i++) if (states[i][k]) TRY(napi_set_element(env,arrays[i],sizes[i]++,val));
    }
    memset(s.pressed,0,sizeof(s.pressed));
    memset(s.released,0,sizeof(s.released));
    return result;
}
static napi_value lock(napi_env env,napi_callback_info info) {
    bool value=false;
    size_t count=1;
    napi_value arg,result;
    TRY(napi_get_cb_info(env,info,&count,&arg,NULL,NULL));
    if (count) TRY(napi_get_value_bool(env,arg,&value));
    lock_mouse(value);
    TRY(napi_get_boolean(env,s.locked,&result));
    return result;
}
static napi_value switch_mode(napi_env env,napi_callback_info info) {
    (void)info;
    toggle();
    napi_value result;
    TRY(napi_get_boolean(env,s.fullscreen,&result));
    return result;
}
static napi_value close_game(napi_env env,napi_callback_info info) {
    (void)info;
    cleanup(NULL);
    napi_value result;
    TRY(napi_get_undefined(env,&result));
    return result;
}
NAPI_MODULE_INIT() {
    const napi_property_descriptor properties[]={
        {.utf8name="open",.method=open_game}, {.utf8name="poll",.method=read_input},
        {.utf8name="lock",.method=lock}, {.utf8name="fullscreen",.method=switch_mode},
        {.utf8name="close",.method=close_game}
    };
    TRY(napi_define_properties(env,exports,ARRAYSIZEOF(properties),properties));
    TRY(napi_add_env_cleanup_hook(env,cleanup,NULL));
    return exports;
}

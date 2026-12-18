// Breakwater desktop player, Windows 10/11 x64.
// A single Win32 window owns an apartment-threaded WebView2 instance.
// The HTML is read from RCDATA without extraction or a local HTTP server.
#define WINVER 0x0a00
#define _WIN32_WINNT WINVER
#define COBJMACROS
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shlwapi.h>
#include <shlobj.h>
#include <strsafe.h>
#include <dwmapi.h>
#include <WebView2.h>

#define TITLE L"BREAKWATER"
#define ORIGIN L"https://breakwater.invalid/"
#define FAILURE (WM_APP+1)
#define TOGGLE (WM_APP+2)
#define GAME_HTML 101
#define APP_ICON 102
#define PATH_CAP 32768
#define CHECK(call) do { HRESULT code_ = (call); if (FAILED(code_)) return code_; } while (0)

static HWND window;
static HMODULE loader;
static ICoreWebView2Environment *env;
static ICoreWebView2Controller *controller;
static ICoreWebView2 *web;
static WINDOWPLACEMENT placement;
static BOOL fullscreen;
static BOOL hasError;
static const WCHAR runtimeError[] =
    L"Не удалось открыть Microsoft Edge WebView2.\n\n"
    L"Для запуска нужен WebView2 Runtime x64. Убедитесь, что папка распакована "
    L"целиком и рядом с Breakwater.exe есть WebView2Loader.dll.\n\n"
    L"Для игры без WebView2 откройте Breakwater.html из этой же папки в Chrome или Edge.";

// Never start a nested message loop while WebView2 is inside a callback.
static HRESULT report(HRESULT hr, LPCWSTR message) {
    if (window && !hasError) {
        hasError = TRUE;
        PostMessageW(window, FAILURE, (WPARAM)hr, (LPARAM)message);
    }
    return S_OK;
}

static void fit(void) {
    RECT r;
    if (!controller || !window) return;
    BOOL show = !IsIconic(window);
    if (show && GetClientRect(window, &r))
        ICoreWebView2Controller_put_Bounds(controller, r);
    ICoreWebView2Controller_put_IsVisible(controller, show);
}

static void set_full(BOOL value) {
    if (value == fullscreen || !window) return;
    if (value) {
        MONITORINFO info = { .cbSize = sizeof(info) };
        placement.length = sizeof(placement);
        if (!GetWindowPlacement(window, &placement) ||
            !GetMonitorInfoW(MonitorFromWindow(window, MONITOR_DEFAULTTONEAREST), &info)) return;
        RECT r = info.rcMonitor;
        fullscreen = TRUE;
        SetWindowLongPtrW(window, GWL_STYLE, WS_POPUP | WS_VISIBLE | WS_CLIPCHILDREN);
        SetWindowPos(window, HWND_TOP, r.left, r.top, r.right-r.left, r.bottom-r.top,
                     SWP_FRAMECHANGED | SWP_NOOWNERZORDER);
    } else {
        fullscreen = FALSE;
        SetWindowLongPtrW(window, GWL_STYLE, WS_OVERLAPPEDWINDOW | WS_VISIBLE | WS_CLIPCHILDREN);
        SetWindowPlacement(window, &placement);
        SetWindowPos(window, NULL, 0, 0, 0, 0, SWP_FRAMECHANGED | SWP_NOZORDER |
                     SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    }
    fit();
}

// These typed, one-interface sinks are static for the lifetime of the process.
// Each handler accepts only IUnknown and its own SDK-defined IID.
#define SINK(name, type, senderType, argType)                                 \
    static HRESULT STDMETHODCALLTYPE name##_invoke(type *self, senderType sender, argType arg); \
    static ULONG STDMETHODCALLTYPE name##_add(type *self) { (void)self; return 2; } \
    static ULONG STDMETHODCALLTYPE name##_release(type *self) { (void)self; return 1; } \
    static HRESULT STDMETHODCALLTYPE name##_query(type *self, REFIID iid, void **out) { \
        if (!out) return E_POINTER;                                            \
        *out = NULL;                                                           \
        if (!IsEqualIID(iid,&IID_IUnknown) && !IsEqualIID(iid,&IID_##type)) return E_NOINTERFACE; \
        *out = self; name##_add(self); return S_OK;                            \
    }                                                                          \
    static type##Vtbl name##_methods = { name##_query, name##_add, name##_release, name##_invoke }; \
    static type name = { &name##_methods };                                    \
    static HRESULT STDMETHODCALLTYPE name##_invoke(type *self, senderType sender, argType arg)

SINK(keys, ICoreWebView2AcceleratorKeyPressedEventHandler, ICoreWebView2Controller *,
     ICoreWebView2AcceleratorKeyPressedEventArgs *) {
    (void)self; (void)sender;
    UINT key = 0;
    COREWEBVIEW2_PHYSICAL_KEY_STATUS status = {0};
    COREWEBVIEW2_KEY_EVENT_KIND kind;
    CHECK(ICoreWebView2AcceleratorKeyPressedEventArgs_get_VirtualKey(arg, &key));
    CHECK(ICoreWebView2AcceleratorKeyPressedEventArgs_get_KeyEventKind(arg, &kind));
    CHECK(ICoreWebView2AcceleratorKeyPressedEventArgs_get_PhysicalKeyStatus(arg, &status));
    BOOL toggle = key == VK_F11 || (key == VK_RETURN && status.IsMenuKeyDown);
    BOOL close = key == VK_F4 && status.IsMenuKeyDown;
    if (toggle || close || key == VK_F5 || key == VK_F12 ||
        (key == 'R' && (GetKeyState(VK_CONTROL) & 0x8000))) {
        ICoreWebView2AcceleratorKeyPressedEventArgs_put_Handled(arg, TRUE);
        if (!status.WasKeyDown && (kind == COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN ||
                                   kind == COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN)) {
            if (toggle || close) PostMessageW(window, close ? WM_CLOSE : TOGGLE, 0, 0);
        }
    }
    return S_OK;
}

SINK(screen, ICoreWebView2ContainsFullScreenElementChangedEventHandler, ICoreWebView2 *, IUnknown *) {
    (void)self; (void)arg;
    BOOL value = FALSE;
    CHECK(ICoreWebView2_get_ContainsFullScreenElement(sender, &value));
    set_full(value);
    return S_OK;
}

SINK(navigate, ICoreWebView2NavigationStartingEventHandler, ICoreWebView2 *,
     ICoreWebView2NavigationStartingEventArgs *) {
    (void)self; (void)sender;
    LPWSTR url = NULL;
    BOOL allow = SUCCEEDED(ICoreWebView2NavigationStartingEventArgs_get_Uri(arg, &url)) &&
                 url && wcscmp(url, ORIGIN) == 0;
    CoTaskMemFree(url);
    return ICoreWebView2NavigationStartingEventArgs_put_Cancel(arg, !allow);
}

SINK(noPopup, ICoreWebView2NewWindowRequestedEventHandler, ICoreWebView2 *,
     ICoreWebView2NewWindowRequestedEventArgs *) {
    (void)self; (void)sender;
    return ICoreWebView2NewWindowRequestedEventArgs_put_Handled(arg, TRUE);
}

static HRESULT respond(ICoreWebView2WebResourceRequestedEventArgs *arg) {
    ICoreWebView2WebResourceRequest *request = NULL;
    CHECK(ICoreWebView2WebResourceRequestedEventArgs_get_Request(arg, &request));
    LPWSTR url = NULL;
    BOOL home = SUCCEEDED(ICoreWebView2WebResourceRequest_get_Uri(request, &url)) &&
                url && wcscmp(url, ORIGIN) == 0;
    CoTaskMemFree(url);
    ICoreWebView2WebResourceRequest_Release(request);

    // The request filters below intercept only HTTP(S), leaving the game's
    // in-memory blob workers, audio and textures to the browser runtime.
    IStream *stream = NULL;
    if (home) {
        HRSRC info = FindResourceW(NULL, MAKEINTRESOURCEW(GAME_HTML), RT_RCDATA);
        DWORD size = info ? SizeofResource(NULL, info) : 0;
        HGLOBAL handle = size ? LoadResource(NULL, info) : NULL;
        const BYTE *bytes = handle ? LockResource(handle) : NULL;
        if (!bytes) return HRESULT_FROM_WIN32(ERROR_RESOURCE_DATA_NOT_FOUND);
        stream = SHCreateMemStream(bytes, size);
        if (!stream) return E_OUTOFMEMORY;
    }
    ICoreWebView2WebResourceResponse *response = NULL;
    HRESULT hr = ICoreWebView2Environment_CreateWebResourceResponse(env, stream, home ? 200 : 404,
        home ? L"OK" : L"Not Found",
        L"Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\n"
        L"X-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer", &response);
    if (stream) IStream_Release(stream);
    if (FAILED(hr)) return hr;
    hr = ICoreWebView2WebResourceRequestedEventArgs_put_Response(arg, response);
    ICoreWebView2WebResourceResponse_Release(response);
    return hr;
}

SINK(serve, ICoreWebView2WebResourceRequestedEventHandler, ICoreWebView2 *,
     ICoreWebView2WebResourceRequestedEventArgs *) {
    (void)self; (void)sender;
    HRESULT hr = respond(arg);
    return FAILED(hr) ? report(hr, L"Не удалось прочитать игру из приложения.") : S_OK;
}

SINK(loaded, ICoreWebView2NavigationCompletedEventHandler, ICoreWebView2 *,
     ICoreWebView2NavigationCompletedEventArgs *) {
    (void)self; (void)sender;
    BOOL ok = FALSE;
    CHECK(ICoreWebView2NavigationCompletedEventArgs_get_IsSuccess(arg, &ok));
    if (!ok) {
        COREWEBVIEW2_WEB_ERROR_STATUS error = COREWEBVIEW2_WEB_ERROR_STATUS_UNKNOWN;
        ICoreWebView2NavigationCompletedEventArgs_get_WebErrorStatus(arg, &error);
        if (error != COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED)
            report(E_FAIL, L"Не удалось загрузить встроенную страницу игры.");
    } else if (window && GetForegroundWindow() == window) {
        ICoreWebView2Controller_MoveFocus(controller, COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
    }
    return S_OK;
}

SINK(failed, ICoreWebView2ProcessFailedEventHandler, ICoreWebView2 *,
     ICoreWebView2ProcessFailedEventArgs *) {
    (void)self; (void)sender;
    COREWEBVIEW2_PROCESS_FAILED_KIND kind;
    CHECK(ICoreWebView2ProcessFailedEventArgs_get_ProcessFailedKind(arg, &kind));
    if (kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED ||
        kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED)
        report(E_FAIL, L"WebView2 завершил работу. Запустите игру заново.");
    return S_OK;
}

static HRESULT configure(void) {
    ICoreWebView2Settings *settings = NULL;
    CHECK(ICoreWebView2Controller_get_CoreWebView2(controller, &web));
    CHECK(ICoreWebView2_get_Settings(web, &settings));
    ICoreWebView2Settings_put_AreHostObjectsAllowed(settings, FALSE);
    ICoreWebView2Settings_put_IsWebMessageEnabled(settings, FALSE);
    ICoreWebView2Settings_put_IsStatusBarEnabled(settings, FALSE);
    ICoreWebView2Settings_put_AreDefaultContextMenusEnabled(settings, FALSE);
    ICoreWebView2Settings_put_IsZoomControlEnabled(settings, FALSE);
    ICoreWebView2Settings_Release(settings);

    // One window. All registrations expire together on Controller::Close.
    EventRegistrationToken token;
    CHECK(ICoreWebView2Controller_add_AcceleratorKeyPressed(controller, &keys, &token));
    CHECK(ICoreWebView2_add_ContainsFullScreenElementChanged(web, &screen, &token));
    CHECK(ICoreWebView2_add_NavigationStarting(web, &navigate, &token));
    CHECK(ICoreWebView2_add_NavigationCompleted(web, &loaded, &token));
    CHECK(ICoreWebView2_add_NewWindowRequested(web, &noPopup, &token));
    CHECK(ICoreWebView2_add_ProcessFailed(web, &failed, &token));
    CHECK(ICoreWebView2_add_WebResourceRequested(web, &serve, &token));
    CHECK(ICoreWebView2_AddWebResourceRequestedFilter(web, L"https://*", COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL));
    CHECK(ICoreWebView2_AddWebResourceRequestedFilter(web, L"http://*", COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL));
    fit();
    return ICoreWebView2_Navigate(web, ORIGIN);
}

SINK(controlReady, ICoreWebView2CreateCoreWebView2ControllerCompletedHandler, HRESULT,
     ICoreWebView2Controller *) {
    (void)self;
    if (!window) return S_OK;
    if (FAILED(sender) || !arg) return report(sender, runtimeError);
    controller = arg;
    ICoreWebView2Controller_AddRef(controller);
    HRESULT hr = configure();
    return FAILED(hr) ? report(hr, L"Не удалось подготовить окно игры.") : S_OK;
}

SINK(environmentReady, ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler, HRESULT,
     ICoreWebView2Environment *) {
    (void)self;
    if (!window) return S_OK;
    if (FAILED(sender) || !arg) return report(sender, runtimeError);
    env = arg;
    ICoreWebView2Environment_AddRef(env);
    HRESULT hr = ICoreWebView2Environment_CreateCoreWebView2Controller(env, window, &controlReady);
    return FAILED(hr) ? report(hr, runtimeError) : S_OK;
}

typedef HRESULT (WINAPI *CreateFn)(PCWSTR, PCWSTR, ICoreWebView2EnvironmentOptions *,
               ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler *);
static HRESULT load_runtime(CreateFn *create) {
    static WCHAR dir[PATH_CAP];
    DWORD n = GetModuleFileNameW(NULL, dir, PATH_CAP);
    if (!n || n >= PATH_CAP) return HRESULT_FROM_WIN32(ERROR_BAD_PATHNAME);
    WCHAR *slash = wcsrchr(dir, L'\\');
    if (!slash) return E_FAIL;
    *++slash = 0;
    CHECK(StringCchCatW(dir, PATH_CAP, L"WebView2Loader.dll"));
    loader = LoadLibraryExW(dir, NULL, LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32);
    if (!loader) return HRESULT_FROM_WIN32(GetLastError());
    union { FARPROC fn; CreateFn create; } api;
    api.fn = GetProcAddress(loader, "CreateCoreWebView2EnvironmentWithOptions");
    if (!api.fn) return HRESULT_FROM_WIN32(ERROR_PROC_NOT_FOUND);
    *create = api.create;
    return S_OK;
}

static HRESULT start(void) {
    static WCHAR profile[PATH_CAP];
    CreateFn create;
    CHECK(load_runtime(&create));

    PWSTR local = NULL;
    CHECK(SHGetKnownFolderPath(&FOLDERID_LocalAppData, 0, NULL, &local));
    HRESULT hr = StringCchPrintfW(profile, PATH_CAP, L"%ls\\Breakwater\\WebView2", local);
    CoTaskMemFree(local);
    CHECK(hr);
    int result = SHCreateDirectoryExW(NULL, profile, NULL);
    if (result != ERROR_SUCCESS && result != ERROR_ALREADY_EXISTS) return HRESULT_FROM_WIN32(result);
    return create(NULL, profile, NULL, &environmentReady);
}

static LRESULT CALLBACK messages(HWND hwnd, UINT msg, WPARAM w, LPARAM l) {
    switch (msg) {
    case WM_PAINT: {
        PAINTSTRUCT paint;
        HDC dc = BeginPaint(hwnd, &paint);
        RECT rect;
        GetClientRect(hwnd, &rect);
        SetBkMode(dc, TRANSPARENT);
        SetTextColor(dc, RGB(235, 242, 246));
        SelectObject(dc, GetStockObject(DEFAULT_GUI_FONT));
        DrawTextW(dc, L"BREAKWATER     /     Загрузка игры…", -1, &rect,
                  DT_SINGLELINE | DT_CENTER | DT_VCENTER);
        EndPaint(hwnd, &paint);
        return 0;
    }
    case WM_SIZE: fit(); return 0;
    case WM_MOVE:
        if (controller) ICoreWebView2Controller_NotifyParentWindowPositionChanged(controller);
        return 0;
    case WM_SETFOCUS:
        if (controller && !IsIconic(hwnd))
            ICoreWebView2Controller_MoveFocus(controller, COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
        return 0;
    case WM_DPICHANGED: {
        const RECT *r = (const RECT *)l;
        SetWindowPos(hwnd, NULL, r->left, r->top, r->right-r->left, r->bottom-r->top,
                     SWP_NOZORDER | SWP_NOACTIVATE);
        fit();
        return 0;
    }
    case WM_GETMINMAXINFO:
        ((MINMAXINFO *)l)->ptMinTrackSize = (POINT){ 800, 500 };
        return 0;
    case WM_SYSKEYDOWN:
    case WM_KEYDOWN:
        if (w == VK_F11 || (w == VK_RETURN && (l & (1L<<29)))) {
            if (!(l & (1L<<30))) PostMessageW(hwnd, TOGGLE, 0, 0);
            return 0;
        }
        break;
    case TOGGLE: {
        BOOL contentFull = FALSE;
        if (web) ICoreWebView2_get_ContainsFullScreenElement(web, &contentFull);
        if (contentFull) ICoreWebView2_ExecuteScript(web, L"document.exitFullscreen()", NULL);
        else set_full(!fullscreen);
        return 0;
    }
    case FAILURE: {
        WCHAR text[700];
        StringCchPrintfW(text, 700, L"%ls\n\nКод 0x%08lX", (LPCWSTR)l, (DWORD)w);
        MessageBoxW(hwnd, text, TITLE, MB_OK | MB_ICONWARNING);
        DestroyWindow(hwnd);
        return 0;
    }
    case WM_DESTROY:
        window = NULL;
        if (controller) {
            ICoreWebView2Controller_Close(controller);
            ICoreWebView2Controller_Release(controller);
            controller = NULL;
        }
        if (web) { ICoreWebView2_Release(web); web = NULL; }
        if (env) { ICoreWebView2Environment_Release(env); env = NULL; }
        PostQuitMessage(hasError ? 1 : 0);
        return 0;
    }
    return DefWindowProcW(hwnd, msg, w, l);
}

int WINAPI wWinMain(HINSTANCE app, HINSTANCE previous, PWSTR cmd, int show) {
    (void)previous;
    // Run the actual shipped PE through the loader without requiring a
    // desktop, WebView2 Runtime, a network connection or a writable profile.
    if (cmd && wcscmp(cmd, L"--self-test") == 0) {
        HRSRC info = FindResourceW(NULL, MAKEINTRESOURCEW(GAME_HTML), RT_RCDATA);
        if (!info || !SizeofResource(NULL, info) || !LoadResource(NULL, info)) return 2;
        CreateFn create;
        HRESULT result = load_runtime(&create);
        if (loader) FreeLibrary(loader);
        return FAILED(result) ? 3 : 0;
    }
    HRESULT hr = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);
    if (FAILED(hr)) return 1;
    HBRUSH background = CreateSolidBrush(RGB(4,21,29));
    WNDCLASSEXW wc = {
        .cbSize = sizeof(wc), .lpfnWndProc = messages, .hInstance = app,
        .hCursor = LoadCursorW(NULL, IDC_ARROW), .hbrBackground = background,
        .lpszClassName = L"Breakwater.Desktop",
        .hIcon = LoadIconW(app, MAKEINTRESOURCEW(APP_ICON)),
        .hIconSm = (HICON)LoadImageW(app, MAKEINTRESOURCEW(APP_ICON), IMAGE_ICON,
                                    GetSystemMetrics(SM_CXSMICON), GetSystemMetrics(SM_CYSMICON), LR_SHARED)
    };
    RECT area;
    if (!RegisterClassExW(&wc) || !SystemParametersInfoW(SPI_GETWORKAREA, 0, &area, 0)) {
        CoUninitialize();
        return 1;
    }
    int width = (area.right - area.left) * 9 / 10, height = (area.bottom - area.top) * 9 / 10;
    window = CreateWindowExW(0, wc.lpszClassName, TITLE L"   /   Белый перевал",
              WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN, (area.right + area.left - width)/2,
              (area.top + area.bottom - height)/2, width, height, NULL, NULL, app, NULL);
    if (!window) { CoUninitialize(); return 1; }
    BOOL dark = TRUE;
    DwmSetWindowAttribute(window, 20, &dark, sizeof(dark)); // Ignored on older Windows.
    ShowWindow(window, show);
    UpdateWindow(window);
    hr = start();
    if (FAILED(hr)) report(hr, runtimeError);
    MSG msg;
    int status;
    while ((status = GetMessageW(&msg, NULL, 0, 0)) > 0) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    UnregisterClassW(wc.lpszClassName, app);
    CoUninitialize();
    if (loader) FreeLibrary(loader);
    return status < 0 ? 1 : (int)msg.wParam;
}

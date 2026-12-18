// Portable Win32 entry point. Only our sibling runtime and game are selected.
// The game process owns both the HWND and the GL context.
#define WINVER 0x0a00
#define _WIN32_WINNT WINVER
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shlobj.h>
#include <strsafe.h>
#include <stdint.h>

#define CAP 32768
#define TITLE L"BREAKWATER"
static WCHAR runtime[CAP],exe[CAP],script[CAP],line[CAP],logfile[CAP];
static HANDLE loghandle=INVALID_HANDLE_VALUE;

static HANDLE open_log(SECURITY_ATTRIBUTES *attrs) {
    WCHAR appdata[MAX_PATH];
    if (SUCCEEDED(SHGetFolderPathW(NULL,CSIDL_LOCAL_APPDATA|CSIDL_FLAG_CREATE,NULL,0,appdata)) &&
        SUCCEEDED(StringCchPrintfW(logfile,CAP,L"%ls\\Breakwater\\Native",appdata))) {
        SHCreateDirectoryExW(NULL,logfile,NULL);
        if (SUCCEEDED(StringCchCatW(logfile,CAP,L"\\last.log"))) {
            HANDLE out=CreateFileW(logfile,GENERIC_WRITE,FILE_SHARE_READ,attrs,CREATE_ALWAYS,FILE_ATTRIBUTE_NORMAL,NULL);
            if (out!=INVALID_HANDLE_VALUE) return out;
        }
    }
    logfile[0]=0;
    return CreateFileW(L"NUL",GENERIC_WRITE,FILE_SHARE_READ|FILE_SHARE_WRITE,attrs,OPEN_EXISTING,0,NULL);
}

static void log_status(const char *label,DWORD value) {
    char text[160];
    if (loghandle!=INVALID_HANDLE_VALUE &&
        SUCCEEDED(StringCchPrintfA(text,ARRAYSIZE(text),"%s 0x%08lX\r\n",label,value))) {
        DWORD written;
        WriteFile(loghandle,text,(DWORD)lstrlenA(text),&written,NULL);
    }
}

static int failed(DWORD err,LPCWSTR reason) {
    static WCHAR text[CAP+512];
    log_status("Launch failed",err);
    if (loghandle!=INVALID_HANDLE_VALUE) CloseHandle(loghandle);
    StringCchPrintfW(text,ARRAYSIZE(text),L"%ls\n\nКод 0x%08lX\n%ls%ls",
                    reason,err,*logfile?L"Журнал игры\n":L"",logfile);
    MessageBoxW(NULL,text,TITLE,MB_ICONERROR|MB_OK|MB_SETFOREGROUND);
    return 1;
}
static DWORD present(LPCWSTR path) {
    DWORD a=GetFileAttributesW(path);
    if (a==INVALID_FILE_ATTRIBUTES) return GetLastError();
    return (a&FILE_ATTRIBUTE_DIRECTORY)?ERROR_BAD_PATHNAME:ERROR_SUCCESS;
}

int WINAPI wWinMain(HINSTANCE app,HINSTANCE previous,PWSTR args,int show) {
    (void)app;(void)previous;(void)args;(void)show;
    SECURITY_ATTRIBUTES attrs={sizeof(attrs),NULL,TRUE};
    loghandle=open_log(&attrs);
    log_status("Breakwater Win32 14.0.0 x64",0);
    DWORD n=GetModuleFileNameW(NULL,runtime,CAP);
    WCHAR *sep=n && n<CAP?wcsrchr(runtime,L'\\'):NULL;
    if (!sep) return failed(ERROR_BAD_PATHNAME,L"Не удалось определить папку игры.");
    *sep=0;
    if (FAILED(StringCchCatW(runtime,CAP,L"\\runtime")) ||
        FAILED(StringCchPrintfW(exe,CAP,L"%ls\\node.exe",runtime)) ||
        FAILED(StringCchPrintfW(script,CAP,L"%ls\\game.cjs",runtime)) ||
        FAILED(StringCchPrintfW(line,CAP,L"\"%ls\" \"%ls\"",exe,script)))
        return failed(ERROR_FILENAME_EXCED_RANGE,L"Скопируйте игру в папку с более коротким именем.");
    DWORD error=present(exe);
    if (!error) error=present(script);
    if (error) return failed(error,L"В папке runtime отсутствует node.exe или game.cjs. Распакуйте архив полностью в новую папку.");

    // Do not inherit development preload modules or shell configuration.
    SetEnvironmentVariableW(L"NODE_OPTIONS",NULL);
    SetEnvironmentVariableW(L"NODE_PATH",NULL);
    SetEnvironmentVariableW(L"NODE_REPL_EXTERNAL_MODULE",NULL);
    HANDLE input=CreateFileW(L"NUL",GENERIC_READ,FILE_SHARE_READ|FILE_SHARE_WRITE,&attrs,OPEN_EXISTING,0,NULL);
    STARTUPINFOW startup={.cb=sizeof(startup)};
    BOOL inherit=(input!=INVALID_HANDLE_VALUE && loghandle!=INVALID_HANDLE_VALUE);
    if (inherit) {
        startup.dwFlags=STARTF_USESTDHANDLES;
        startup.hStdInput=input;
        startup.hStdOutput=loghandle;
        startup.hStdError=loghandle;
    }
    PROCESS_INFORMATION process={0};
    BOOL created=CreateProcessW(exe,line,NULL,NULL,inherit,CREATE_NO_WINDOW|CREATE_UNICODE_ENVIRONMENT,
                                NULL,runtime,&startup,&process);
    error=created?ERROR_SUCCESS:GetLastError();
    if (input!=INVALID_HANDLE_VALUE) CloseHandle(input);
    if (!created) return failed(error,L"Не удалось запустить игру. Нужна Windows 10 или 11 x64. Проверьте доступ к файлам игры.");
    CloseHandle(process.hThread);
    DWORD code=1;
    if (WaitForSingleObject(process.hProcess,INFINITE)!=WAIT_OBJECT_0 ||
        !GetExitCodeProcess(process.hProcess,&code)) {
        error=GetLastError();
        CloseHandle(process.hProcess);
        return failed(error,L"Не удалось получить результат работы игры.");
    }
    CloseHandle(process.hProcess);
    if (code) return failed(code,L"Игра завершилась с ошибкой. Проверьте, что архив распакован целиком и установлен драйвер видеокарты.");
    log_status("Exit",code);
    if (loghandle!=INVALID_HANDLE_VALUE) CloseHandle(loghandle);
    return 0;
}

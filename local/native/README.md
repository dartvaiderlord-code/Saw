# BREAKWATER 14 для Windows x64

Клиент использует Win32, Raw Input, GL ES 3.0 через ANGLE D3D11 и отдельную поверхность Skia для меню и HUD. Общее игровое ядро исполняется в комплектной среде Node.js 22. Браузерного процесса, локального HTTP-сервера, Electron или WebView2 в этой поставке нет. Для звука доступны Web Audio на Rust и резервный микшер WinMM. Локальная сеть соединяет ведущего и гостей по TCP. Эта сборка не подключается к комнатам WebRTC.

## Сборка

Проверено на Linux x86-64. Нужны Node.js 22.22 или новее, npm, Python 3.12, curl, patch, dpkg-deb, tar и системные библиотеки для MinGW. Подготовьте каталог сборки вне репозитория. Подробности о графическом модуле и лицензиях в [gles/README.md](gles/README.md). Пути в примере указаны от корня проекта.

```sh
set -eu
npm ci --prefix local
out=$(mktemp -d)
n="$out/node"
app="$out/Breakwater"
mkdir -p "$n/packages"
base=https://nodejs.org/dist/v22.22.0
for f in node.exe node.lib; do curl -fsSL "$base/win-x64/$f" -o "$n/$f"; done
for f in SHASUMS256.txt node-v22.22.0-headers.tar.gz; do curl -fsSL "$base/$f" -o "$n/$f"; done
(cd "$n" && sed -nE 's!^(.*  )win-x64/(node\.(exe|lib))$!\1\2!p; /  node-v22.22.0-headers.tar.gz$/p' SHASUMS256.txt | sha256sum -c -)
tar -xzf "$n/node-v22.22.0-headers.tar.gz" -C "$n" --strip-components=1
curl -fsSL https://raw.githubusercontent.com/nodejs/node/v22.22.0/LICENSE -o "$n/LICENSE"
npm install --prefix "$n/packages" --os=win32 --cpu=x64 --force --ignore-scripts --no-fund --no-audit @napi-rs/canvas@0.1.100 @napi-rs/canvas-win32-x64-msvc@0.1.100 node-web-audio-api@2.3.0
python3 local/native/gles/build.py "$app/runtime" --cache "$out/tools"
tc="$out/tools/toolchain"
for f in "$out/tools"/*.deb; do dpkg-deb -x "$f" "$tc"; done
python3 local/native/window/build.py "$app" --node "$n" --toolchain "$tc"
python3 local/native/audio/build.py "$app/runtime" --node "$n" --toolchain "$tc"
python3 local/native/deps.py "$app/runtime" "$n/packages"
node local/native/build.mjs "$app/runtime"
cp local/native/START_HERE.txt "$app"
(cd "$out" && python3 -m zipfile -c Breakwater-14-Win32-x64.zip Breakwater)
```

Сценарий deps.py собирает только модули для x64 Windows. Чтобы приложить Visual C++ Runtime, потребуется собственное право на распространение DLL, см. параметр --licensed-vc-redist. В обычной сборке используется установленная в системе библиотека либо WinMM. Приложение создаёт журнал и настройки в локальном профиле пользователя. Проверки загрузки карт вынесены в smoke.js. В рабочую поставку этот модуль не включается.

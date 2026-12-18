#!/usr/bin/env bash
# Build outside the checkout. The native smoke entry is never packed into the game.
set -euo pipefail
cd "$(dirname "$0")/.."
mode=${1:?Expected browser, webview or native}
output=$(realpath -m "${2:?Expected output directory}")
mkdir -p "$output"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
tools="${BW_CACHE:-$HOME/.cache/breakwater-15}"
mkdir -p "$tools"
tools=$(realpath "$tools")
app="$work/Breakwater"

archive() {
  local file="Breakwater-15-$1.zip"
  (cd "$work" && zip -Xqr "$file" Breakwater && unzip -tq "$file")
  mv "$work/$file" "$output/$file"
}

case "$mode" in
  browser)
    mkdir "$app"
    node local/build.mjs dist "$app/Breakwater.html"
    node local/integrity.mjs dist "$app/Breakwater.html"
    cp local/{lan.py,LAN.sh,LAN.cmd,START_HERE.txt} "$app/"
    chmod +x "$app/LAN.sh"
    python3 "$app/lan.py" --help
    archive Browser-LAN
    ;;
  webview)
    # This package must contain the same HTML as the browser archive.
    unzip -p "$output/Breakwater-15-Browser-LAN.zip" Breakwater/Breakwater.html > "$work/Breakwater.html"
    node local/integrity.mjs dist "$work/Breakwater.html"
    python3 local/windows/build.py "$app" --cache "$tools" --html "$work/Breakwater.html"
    python3 local/windows/verify.py "$app" "$work/Breakwater.html"
    archive WebView2-x64
    ;;
  native)
    n="$work/node"
    tc="$work/toolchain"
    mkdir -p "$n/packages"
    base=https://nodejs.org/dist/v22.22.0
    curl -fsSL --retry 3 "$base/SHASUMS256.txt" -o "$n/SHASUMS256.txt"
    curl -fsSL --retry 3 "$base/win-x64/node.exe" -o "$n/node.exe"
    curl -fsSL --retry 3 https://raw.githubusercontent.com/nodejs/node/v22.22.0/LICENSE -o "$n/LICENSE"
    (cd "$n" && sha256sum --check <<'HASHES'
bae898add4643fcf890a83ad8ae56e20dce7e781cab161a53991ceba70c99ffb  node.exe
e991d81497a85bb24fc6bffae0a3637a6accd6c6bc5ce1f2c5698bd555cf9d49  LICENSE
HASHES
    )
    cp local/native/packages/package*.json "$n/packages"
    npm ci --prefix "$n/packages" --os=win32 --cpu=x64 --force --ignore-scripts --no-fund --no-audit
    python3 local/native/gles/build.py "$app/runtime" --cache "$tools"
    cp "$tools/node.lib" "$n"
    tar -xzf "$tools/node-v22.22.0-headers.tar.gz" -C "$n" --strip-components=1
    while read -r hash url; do
      if [[ "$url" == *.deb ]]; then
        pkg="$tools/${url##*/}"
        echo "$hash  $pkg" | sha256sum -c -
        dpkg-deb -x "$pkg" "$tc"
      fi
    done < local/native/gles/dependencies.txt
    python3 local/native/window/build.py "$app" --node "$n" --toolchain "$tc"
    python3 local/native/audio/build.py "$app/runtime" --node "$n" --toolchain "$tc"
    python3 local/native/deps.py "$app/runtime" "$n/packages"
    node local/native/build.mjs "$app/runtime"
    node --check "$app/runtime/game.cjs"
    cp local/native/START_HERE.txt "$app"
    node local/native/build.mjs "$work/test" smoke.js
    cp "$work/test/game.cjs" "$output/smoke.cjs"
    archive Win32-x64
    ;;
  *) echo "Unsupported package $mode" >&2; exit 2 ;;
esac

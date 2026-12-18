"""Cross-build an unpack-and-play Windows bundle from a verified offline page."""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile

HERE = Path(__file__).resolve().parent
TRIPLET = "x86_64-w64-mingw32"
CC = TRIPLET + "-gcc-win32"


def tools(cache, temp):
    cache.mkdir(parents=True, exist_ok=True)
    for line in (HERE / "dependencies.txt").read_text().splitlines():
        digest, url = line.split()
        package = cache / url.rsplit("/", 1)[1]
        if not package.exists():
            subprocess.run(["curl", "--proto", "=https", "--proto-redir", "=https", "--retry", "3",
                            "--fail", "--show-error", "--silent", "--location",
                            "--output", str(temp / "download"), url], check=True)
            shutil.move(temp / "download", package)
        if hashlib.sha256(package.read_bytes()).hexdigest() != digest:
            raise ValueError(f"SHA-256 mismatch in {package}")
        if package.suffix == ".deb":
            subprocess.run(["dpkg-deb", "-x", package, temp], check=True)
        else:
            with zipfile.ZipFile(package) as sdk:
                (temp / "WebView2.h").write_bytes(sdk.read("build/native/include/WebView2.h"))
                (temp / "WebView2Loader.dll").write_bytes(sdk.read("build/native/x64/WebView2Loader.dll"))
                (temp / "WebView2-LICENSE.txt").write_bytes(sdk.read("LICENSE.txt"))
    # The NuGet header spells this MinGW header with a capital E and T.
    (temp / "EventToken.h").write_text("#include <eventtoken.h>\n")
    shutil.copyfile(temp / "usr/share/doc/mingw-w64-common/copyright", temp / "MinGW-LICENSE.txt")


def build(cache, html, out):
    if b"breakwater.invalid" not in html.read_bytes():
        raise ValueError("Rebuild the offline HTML with native lobby support first.")
    with tempfile.TemporaryDirectory(prefix="bw-win-") as d:
        temp = Path(d)
        tools(cache, temp)
        for name in ["shell.c", "app.manifest", "app.rc", "Breakwater.ico"]:
            shutil.copyfile(HERE / name, temp / name)
        shutil.copyfile(html, temp / "Breakwater.html")
        env = dict(os.environ, PATH=str(temp / "usr/bin") + os.pathsep + os.environ["PATH"],
                   SOURCE_DATE_EPOCH="0", TMPDIR=d, LC_ALL="C")

        def run(*cmd):
            subprocess.run(cmd, cwd=temp, env=env, check=True)

        run(TRIPLET + "-windres", "--preprocessor=" + CC, "--preprocessor-arg=-E",
            "--preprocessor-arg=-xc", "--preprocessor-arg=-DRC_INVOKED",
            "--input", "app.rc", "--output-format", "coff", "--output", "app.o")
        # Binutils 2.44 cannot populate the Windows 10 load configuration
        # directory. Declaring subsystem 10 without it can cause 0xc000007b
        # before wWinMain. Keep the target APIs and the manifest on Win10.
        run(CC, "-std=c11", "-Os", "-Wall", "-Wextra", "-Werror", "-municode", "-mwindows",
            "-static", "-s", "-isystem", ".", "-Wl,--no-insert-timestamp,--dynamicbase,--nxcompat,"
            "--high-entropy-va,--major-os-version,6,--minor-os-version,1,"
            "--major-subsystem-version,6,--minor-subsystem-version,1",
            "-o", "Breakwater.exe", "shell.c", "app.o", "-ldwmapi", "-lshlwapi", "-lole32", "-luuid")
        run(sys.executable, HERE / "verify.py", temp, html)
        out.mkdir(parents=True, exist_ok=True)
        for name in ["Breakwater.exe", "Breakwater.html", "WebView2Loader.dll", "WebView2-LICENSE.txt", "MinGW-LICENSE.txt"]:
            shutil.copyfile(temp / name, out / name)
        start = (HERE / "START_HERE.txt").read_text(encoding="utf-8")
        (out / "START_HERE.txt").write_bytes(start.replace("\n", "\r\n").encode("utf-8-sig"))
    print("Windows package", out)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("--html", type=Path, default=HERE.parent / "Breakwater.html")
    parser.add_argument("--cache", type=Path, default=Path.home() / ".cache" / "breakwater-win")
    args = parser.parse_args()
    build(args.cache.resolve(), args.html.resolve(), args.output.resolve())

"""Win32 native launcher and HWND bridge for Node.js x64, cross built with MinGW."""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
TRIPLET = "x86_64-w64-mingw32"
CC = TRIPLET + "-gcc-win32"
# Keep the PE subsystem at 6.1 for GNU ld 2.44, which cannot emit a Win10
# load configuration directory. Windows 10/11 are the supported targets.
COMMON = [
    "-std=c11", "-Os", "-Wall", "-Wextra", "-Werror", "-municode", "-static", "-s",
    "-Wl,--no-insert-timestamp,--dynamicbase,--nxcompat,--high-entropy-va,"
    "--major-os-version,6,--minor-os-version,1,--major-subsystem-version,6,--minor-subsystem-version,1",
]


def build(output, node, toolchain):
    with tempfile.TemporaryDirectory(prefix="bw-window-") as d:
        temp = Path(d)
        env = dict(os.environ, PATH=str(toolchain / "usr/bin") + os.pathsep + os.environ["PATH"],
                   SOURCE_DATE_EPOCH="0", TMPDIR=d, LC_ALL="C")
        include = node / "include"
        if (include / "node").is_dir():
            include /= "node"
        for name in ["launcher.c", "window.c", "app.rc", "app.manifest"]:
            shutil.copyfile(HERE / name, temp / name)
        shutil.copyfile(HERE.parents[1] / "windows/Breakwater.ico", temp / "Breakwater.ico")

        def run(*cmd):
            subprocess.run(cmd, cwd=temp, env=env, check=True)

        for name, kind in [("launcher.o", "-DLAUNCHER"), ("window.o", "-DWINDOW_DLL")]:
            run(TRIPLET + "-windres", "--preprocessor=" + CC, "--preprocessor-arg=-E",
                "--preprocessor-arg=-xc", "--preprocessor-arg=-DRC_INVOKED", "--preprocessor-arg=" + kind,
                "--input", "app.rc", "--output-format", "coff", "--output", name)
        run(CC, *COMMON, "-mwindows", "-o", "Breakwater.exe", "launcher.c", "launcher.o", "-lshell32")
        run(CC, *COMMON, "-shared", "-isystem", include, "-o", "window.node", "window.c", "window.o",
            node / "node.lib", "-ldwmapi")

        (output / "runtime").mkdir(parents=True, exist_ok=True)
        for name, target in [("Breakwater.exe", "Breakwater.exe"), ("window.node", "runtime/window.node")]:
            path = temp / name
            detail = subprocess.check_output([TRIPLET + "-objdump", "-p", path], env=env, text=True)
            imports = {l.split(":")[-1].strip().lower() for l in detail.splitlines() if "DLL Name:" in l}
            allowed = {"msvcrt.dll", "kernel32.dll", "user32.dll", "shell32.dll", "dwmapi.dll", "node.exe"}
            if imports - allowed or ("node.exe" in imports) != (name == "window.node"):
                raise RuntimeError(f"Unexpected imports in {name}: {imports}")
            shutil.copyfile(path, output / target)
            print(name, hashlib.sha256(path.read_bytes()).hexdigest())
        shutil.copyfile(toolchain / "usr/share/doc/mingw-w64-common/copyright", output / "MinGW-LICENSE.txt")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("output", type=Path)
    p.add_argument("--node", type=Path, required=True, help="Directory with node.lib and include/node_api.h")
    p.add_argument("--toolchain", type=Path, required=True, help="MinGW sysroot containing usr/bin")
    args = p.parse_args()
    build(args.output.resolve(), args.node.resolve(), args.toolchain.resolve())

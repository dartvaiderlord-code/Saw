"""Build the WinMM stereo mixer against stock Node.js x64."""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

def build(output, node, toolchain):
    with tempfile.TemporaryDirectory(prefix="bw-audio-") as tmp:
        path = Path(tmp) / "wave.node"
        env = dict(os.environ, PATH=str(toolchain / "usr/bin")+os.pathsep+os.environ["PATH"],
                   SOURCE_DATE_EPOCH="0", TMPDIR=tmp, LC_ALL="C")
        include = node / "include"
        if (include / "node").is_dir():
            include /= "node"
        subprocess.run([
            "x86_64-w64-mingw32-gcc-win32", "-std=c11", "-O2", "-Wall", "-Wextra", "-Werror",
            "-static", "-shared", "-s", "-Wl,--no-insert-timestamp,--dynamicbase,--nxcompat,--high-entropy-va",
            "-isystem", include, "-o", path, Path(__file__).resolve().with_name("wave.c"), node / "node.lib",
            "-lwinmm",
        ], env=env, check=True)
        info = subprocess.check_output(["x86_64-w64-mingw32-objdump", "-p", path], env=env, text=True)
        dlls = {line.split(":")[-1].strip().lower() for line in info.splitlines() if "DLL Name:" in line}
        if dlls != {"msvcrt.dll", "winmm.dll", "kernel32.dll", "node.exe"}:
            raise RuntimeError(f"Unexpected DLL imports {dlls}")
        output.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, output / "wave.node")
        print("wave.node", hashlib.sha256(path.read_bytes()).hexdigest(), sorted(dlls))

if __name__=="__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("runtime", type=Path)
    p.add_argument("--node", type=Path, required=True)
    p.add_argument("--toolchain", type=Path, required=True)
    args = p.parse_args()
    build(args.runtime.resolve(), args.node.resolve(), args.toolchain.resolve())

#!/usr/bin/env python3
"""Cross-build BREAKWATER's Node-API EGL module for x64 Windows 10/11."""
from argparse import ArgumentParser
from concurrent.futures import ThreadPoolExecutor
from hashlib import file_digest
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
from tempfile import TemporaryDirectory
import zipfile

HERE = Path(__file__).resolve().parent
TARGET = 'x86_64-w64-mingw32-'
CXX = TARGET + 'g++-win32'


def sha256(path):
    with path.open('rb') as stream:
        return file_digest(stream, 'sha256').hexdigest()


def fetch(cache, line):
    digest, url = line.split()
    path = cache / url.rsplit('/', 1)[1]
    if path.exists() and sha256(path) == digest:
        return path
    with TemporaryDirectory(dir=cache) as tmp:
        download = Path(tmp) / path.name
        subprocess.run(['curl', '-fsSL', '--retry', '3', '--proto', '=https',
                        '-o', download, url], check=True)
        if sha256(download) != digest:
            raise ValueError(f'SHA256 mismatch for {url}')
        download.replace(path)
    return path


def build(work, output, cache, jobs):
    cache.mkdir(parents=True, exist_ok=True)
    output.mkdir(parents=True, exist_ok=True)
    inputs = (HERE / 'dependencies.txt').read_text().splitlines()
    # The Electron distribution provides only ANGLE and its notices here.
    # Electron itself, Chromium and WebView2 are not linked or executed.
    names = {'libEGL.dll': 'libEGL.dll', 'libGLESv2.dll': 'libGLESv2.dll',
             'LICENSE': 'Electron-LICENSE.txt', 'LICENSES.chromium.html': 'LICENSES.chromium.html'}
    for line in inputs:
        path = fetch(cache, line)
        if path.suffix == '.deb':
            subprocess.run(['dpkg-deb', '-x', path, work / 'tools'], check=True)
        elif path.suffix == '.zip':
            with zipfile.ZipFile(path) as z:
                for member, name in names.items():
                    (work / name).write_bytes(z.read(member))
        elif path.name == 'node.lib':
            shutil.copyfile(path, work / path.name)
        else:
            with tarfile.open(path) as source:
                source.extractall(work, filter='data')

    package = work / 'package'
    subprocess.run(['patch', '--batch', '--fuzz=0', '-p1', '-i', HERE / 'window.patch'],
                   cwd=package, check=True)
    env = dict(os.environ, SOURCE_DATE_EPOCH='0', LC_ALL='C',
               PATH=str(work / 'tools/usr/bin') + os.pathsep + os.environ['PATH'])
    flags = ['-std=c++17', '-O2', '-DNOMINMAX', '-DWIN32_LEAN_AND_MEAN',
             '-D_WIN32_WINNT=0x0a00', '-Inode-v22.22.0/include/node',
             '-Ipackage/deps', '-Ipackage/deps/angle/include',
             f'-ffile-prefix-map={work}=.']

    def compile_one(source):
        obj = source.name + '.o'
        subprocess.run([CXX, *flags, '-c', source.relative_to(work), '-o', obj],
                       cwd=work, env=env, check=True)
        return obj

    with ThreadPoolExecutor(max_workers=jobs) as pool:
        objects = list(pool.map(compile_one, sorted((package / 'binding').glob('*.cc'))))
    linker = ('-Wl,--no-insert-timestamp,--dynamicbase,--nxcompat,--high-entropy-va,'
              '--major-os-version,6,--minor-os-version,1,'
              '--major-subsystem-version,6,--minor-subsystem-version,1')
    subprocess.run([CXX, '-shared', '-s', '-static', linker, '-o', 'gles.node',
                    *objects, 'node.lib', 'libEGL.dll', 'libGLESv2.dll', '-luser32'],
                   cwd=work, env=env, check=True)
    pe = subprocess.check_output([TARGET + 'objdump', '-p', 'gles.node'],
                                 cwd=work, env=env, text=True)
    for symbol in ('napi_register_module_v1', 'eglCreateWindowSurface', 'eglSwapBuffers'):
        if symbol not in pe:
            raise RuntimeError(f'Missing PE symbol {symbol}')
    for line in pe.splitlines():
        if 'DLL Name:' in line:
            print(line.strip())
    for item in ['gles.node', *names.values()]:
        shutil.copyfile(work / item, output / item)
    shutil.copyfile(package / 'LICENSE', output / 'node-gles-webgl2-LICENSE.txt')
    shutil.copyfile(package / 'deps/angle/LICENSE', output / 'ANGLE-LICENSE.txt')
    shutil.copyfile(HERE / 'GLES-NOTICE.txt', output / 'GLES-NOTICE.txt')
    print('gles.node', sha256(output / 'gles.node'))


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--cache', type=Path,
                        default=Path.home() / '.cache/breakwater-gles')
    parser.add_argument('-j', '--jobs', type=int, default=3)
    args = parser.parse_args()
    with TemporaryDirectory(prefix='breakwater-gles-') as folder:
        build(Path(folder), args.output.resolve(), args.cache.resolve(), args.jobs)

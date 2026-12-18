#!/usr/bin/env python3
"""Stage the native runtime from nodejs.org + npm's Windows x64 modules."""
import argparse
import hashlib
import json
import shutil
import struct
from pathlib import Path


def install(target, packages, redist=None):
    node = packages.parent
    binary = node / 'node.exe'
    manifest = (node / 'SHASUMS256.txt').read_text()
    checksum = hashlib.sha256(binary.read_bytes()).hexdigest()
    if not any(line.split() == [checksum, 'win-x64/node.exe'] for line in manifest.splitlines()):
        raise ValueError('node.exe is missing from this Node.js x64 release manifest')
    target.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(binary, target / 'node.exe')
    shutil.copyfile(node / 'LICENSE', target / 'Node-LICENSE.txt')
    native = {
        '@napi-rs/canvas': [],
        '@napi-rs/canvas-win32-x64-msvc': ['icudtl.dat', 'skia.win32-x64-msvc.node'],
        'node-web-audio-api': ['node-web-audio-api.win32-x64-msvc.node'],
        'caller': [],
        'webidl-conversions': [],
    }
    modules = packages / 'node_modules'
    output = target / 'node_modules'
    if output.exists():
        raise ValueError('Use a clean staging folder without node_modules')
    for name, files in native.items():
        source = modules / name
        pkg = json.loads((source / 'package.json').read_text())
        if pkg['name'] != name or not set(pkg.get('dependencies', {})).issubset(native):
            raise ValueError(f'Review dependencies of {name} before staging')
        print(name, pkg['version'])
        assets = [source / fn for fn in files + ['package.json']]
        assets += list(source.glob('LICENSE*')) + list(source.rglob('*.js'))
        for f in assets:
            dest = output / f.relative_to(modules)
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(f, dest)

    # Supply only the unmodified x64 redistributable from a licensed VS build.
    # Without that right, use the player's installed redistributable. Never
    # extract system DLLs, installer payloads or binaries from unrelated apps.
    if redist:
        dll = redist / 'vcruntime140.dll'
        pe = dll.read_bytes()
        off = struct.unpack_from('<I', pe, 60)[0]
        if pe[:2] != b'MZ' or pe[off:off+6] != b'PE\0\0\x64\x86':
            raise ValueError('Expected a Visual C++ x64 redistributable')
        shutil.copyfile(dll, target / 'VCRUNTIME140.dll')
    else:
        print('Audio uses the system Microsoft Visual C++ x64 Redistributable')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('runtime', type=Path)
    parser.add_argument('packages', type=Path)
    parser.add_argument('--licensed-vc-redist', type=Path, help='Licensed x64 Microsoft.VC14x.CRT folder')
    args = parser.parse_args()
    install(args.runtime.resolve(), args.packages.resolve(), args.licensed_vc_redist)

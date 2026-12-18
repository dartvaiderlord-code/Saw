"""Assemble a portable x64 desktop edition from the current static game."""
from pathlib import Path
import argparse
import hashlib
import shutil
import struct
import subprocess
import tempfile
import zipfile

HERE = Path(__file__).resolve().parent
ENGINE = '45.8.1'
FILE = f'electron-v{ENGINE}-win32-x64.zip'
URL = f'https://github.com/electron/electron/releases/download/v{ENGINE}/{FILE}'
# Official electron npm package, checksums.json, entry for Windows x64.
DIGEST = '79952d052efe63056a11e868b1261585222a2bad42591d92ee90e7c0e10d1178'
NAME = 'Breakwater-14-Windows-Portable'


def sha(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for data in iter(lambda: stream.read(2**20), b''):
            digest.update(data)
    return digest.hexdigest()


def engine(cache):
    cache.mkdir(parents=True, exist_ok=True)
    src = cache / FILE
    if not src.exists():
        with tempfile.TemporaryDirectory(dir=cache) as tmp:
            partial = Path(tmp) / FILE
            subprocess.run(['curl', '--fail', '--location', '--proto', '=https', '--proto-redir', '=https',
                            '--retry', '3', '--output', str(partial), URL], check=True)
            if sha(partial) != DIGEST:
                raise ValueError('Bad Electron archive checksum')
            partial.rename(src)
    if sha(src) != DIGEST:
        raise ValueError(f'Bad checksum of {src}')
    return src


def check_pe(file):
    with file.open('rb') as stream:
        header = stream.read(4096)
    pe = struct.unpack_from('<I', header, 60)[0]
    if header[:2] != b'MZ' or header[pe:pe+6] != b'PE\0\0\x64\x86':
        raise ValueError(f'Not an AMD64 Windows image: {file}')
    if file.suffix == '.exe':
        optional = pe + 24
        config, size = struct.unpack_from('<II', header, optional+112+10*8)
        if not config or size < 148 or struct.unpack_from('<H', header, optional+68)[0] != 2:
            raise ValueError('Missing Win32 GUI or Windows load configuration')


def make(destination, cache):
    runtime = engine(cache)
    destination.mkdir(parents=True, exist_ok=True)
    player = destination / NAME
    archive = destination / (NAME+'.zip')
    if player.exists() or archive.exists():
        raise FileExistsError('Choose a new empty build directory')
    with tempfile.TemporaryDirectory(dir=destination) as tmp:
        stage = Path(tmp)
        folder = stage / NAME
        folder.mkdir()
        with zipfile.ZipFile(runtime) as package:
            for name in package.namelist():
                if name == 'resources/default_app.asar':
                    continue
                if name.startswith('locales/') and name not in ('locales/ru.pak', 'locales/en-US.pak'):
                    continue
                package.extract(name, folder)
        (folder/'electron.exe').rename(folder/'Breakwater.exe')
        (folder/'resources').mkdir(exist_ok=True)
        (folder/'START_HERE.txt').write_bytes((HERE/'START_HERE.txt').read_text(
            encoding='utf-8').replace('\n','\r\n').encode('utf-8-sig'))
        subprocess.run(['node','--expose-gc',HERE/'prepare.mjs',folder,stage/'app'],check=True,cwd=HERE)
        if (folder/'version').read_text().strip() != ENGINE:
            raise ValueError('Wrong Electron version')
        for filename in ['LICENSE','LICENSES.chromium.html','locales/en-US.pak','locales/ru.pak',
                         'resources/app.asar','Breakwater.exe','d3dcompiler_47.dll','icudtl.dat']:
            if not (folder/filename).is_file():
                raise FileNotFoundError(filename)
        with zipfile.ZipFile(stage/archive.name, 'w') as out:
            for file in sorted(folder.rglob('*')):
                if not file.is_file():
                    continue
                if file.suffix.lower() in {'.exe','.dll'}:
                    check_pe(file)
                member = zipfile.ZipInfo(file.relative_to(stage).as_posix())
                member.create_system = 0
                member.external_attr = 0x20
                member.compress_type = zipfile.ZIP_DEFLATED
                with file.open('rb') as source, out.open(member,'w') as target:
                    shutil.copyfileobj(source,target,2**20)
        with zipfile.ZipFile(stage/archive.name) as packed:
            bad = packed.testzip()
            if bad:
                raise ValueError(f'ZIP member failed CRC: {bad}')
        folder.rename(player)
        (stage/archive.name).rename(archive)
    print(archive, archive.stat().st_size, sha(archive))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('out',type=Path)
    parser.add_argument('--cache',type=Path,default=Path.home()/'.cache'/'breakwater-portable')
    args = parser.parse_args()
    make(args.out.resolve(),args.cache.resolve())

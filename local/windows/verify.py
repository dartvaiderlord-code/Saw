"""Check the finished package without running the game's JavaScript or Windows."""
import hashlib
from pathlib import Path
import struct
import sys


def check(ok, why):
    if not ok:
        raise ValueError(why)


def verify(directory, page):
    exe = (directory / "Breakwater.exe").read_bytes()
    dll = (directory / "WebView2Loader.dll").read_bytes()
    sha = lambda data: hashlib.sha256(data).hexdigest()
    check(sha(dll) == "2f965e10aed3b356a408978a0e6d74eb86e3e722dd008fa9ad39f68884479e85",
          "incorrect WebView2 loader")
    check(b"CreateCoreWebView2EnvironmentWithOptions\0" in dll, "missing loader export")
    check((directory / "WebView2-LICENSE.txt").stat().st_size > 1000 and
          (directory / "MinGW-LICENSE.txt").stat().st_size > 1000, "missing licenses")
    word = lambda i: struct.unpack_from("<H", exe, i)[0]
    dword = lambda i: struct.unpack_from("<I", exe, i)[0]
    pe = dword(60)
    check(exe[:2] == b"MZ" and exe[pe:pe+4] == b"PE\0\0" and word(pe+4) == 0x8664, "not an x64 PE")
    hdr = pe+24
    check(word(hdr) == 0x20b and word(hdr+68) == 2 and dword(hdr+16), "not a PE32+ GUI executable")
    subsystem = word(hdr+48), word(hdr+50)
    check(subsystem == (6, 1), f"unsafe subsystem {subsystem} for MinGW ld 2.44 without LoadConfig")
    check((word(hdr+40), word(hdr+42)) == subsystem, "OS/subsystem target mismatch")
    check(word(hdr+70) & 0x160 == 0x160, "missing high entropy ASLR or DEP")
    check(dword(pe+8) == 0, "timestamp would break reproducibility")
    sections = [hdr+word(pe+20)+i*40 for i in range(word(pe+6))]
    check(all(dword(s+36) & 0xa0000000 != 0xa0000000 for s in sections), "writable executable section")

    def offset(rva):
        for sec in sections:
            delta = rva - dword(sec+12)
            if 0 <= delta < dword(sec+16):
                return dword(sec+20) + delta
        raise ValueError("invalid relative virtual address")

    imports = set()
    entry = offset(dword(hdr+120))
    while dword(entry+12):
        p = offset(dword(entry+12))
        imports.add(exe[p:exe.index(b"\0", p)].decode("ascii").lower())
        entry += 20
    allowed = {"dwmapi.dll", "gdi32.dll", "kernel32.dll", "msvcrt.dll", "ole32.dll",
               "shell32.dll", "shlwapi.dll", "user32.dll"}
    check(imports == allowed, f"unexpected runtime imports {imports ^ allowed}")
    resources = offset(dword(hdr+128))

    def visit(base, ids):
        for i in range(word(base+12)+word(base+14)):
            item = base+16+i*8
            key = ids + (dword(item),)
            ptr = dword(item+4)
            target = resources+(ptr & 0x7fffffff)
            if ptr & 0x80000000:
                yield from visit(target, key)
            else:
                start = offset(dword(target))
                yield key, exe[start:start+dword(target+4)]

    blobs = dict(visit(resources, ()))
    check(sum(i[0] == 3 for i in blobs) == 7, "missing icon resolutions")
    check({3, 10, 14, 16, 24} <= {i[0] for i in blobs}, "missing icon, HTML, version or manifest")
    manifest = blobs[24, 1, 0]
    check(b'asInvoker' in manifest and b'PerMonitorV2' in manifest, "privilege or DPI mismatch")
    game = blobs[10, 101, 0]
    check(game == page.read_bytes(), "embedded HTML differs from the reference build")
    check((directory / "Breakwater.html").read_bytes() == game, "offline fallback differs from embedded game")
    check(all(key in game for key in (b"bw-main", b"bw-audio", b"bw-licenses", b"breakwater.invalid")),
          "incomplete offline game")
    print("Windows x64 GUI, ASLR, DEP, 7 icons, manifest, loader, license and payload OK")
    print("HTML", len(game), sha(game))
    print("EXE ", len(exe), sha(exe))


if __name__ == "__main__":
    verify(Path(sys.argv[1]), Path(sys.argv[2]))

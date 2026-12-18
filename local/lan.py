#!/usr/bin/env python3
"""Breakwater private LAN host. Python 3.9+ with the standard library only."""
import argparse
import asyncio
import base64
import hashlib
import ipaddress
from pathlib import Path
import re
import secrets
import socket
import struct
import webbrowser

ROOMS = {}
MAX = 65000
GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
PAGE = None


def private(ip):
    return any(ipaddress.ip_address(ip) in n for n in NETWORKS)


NETWORKS = tuple(map(ipaddress.ip_network, (
    '127.0.0.0/8', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '169.254.0.0/16'
)))


def send(w, payload, op=1):
    if w.is_closing():
        return
    if w.transport.get_write_buffer_size() > 1024 * 1024:
        w.close()
        return
    n = len(payload)
    w.write(bytes((128 | op, n)) + payload if n < 126 else
            struct.pack('!BBH', 128 | op, 126, n) + payload)


async def packet(r, w):
    # RFC 6455. Browsers can fragment a text message, including between
    # frames of a snapshot. Control frames may interleave those fragments.
    buf = None
    while True:
        flags, head = await r.readexactly(2)
        op, n = flags & 15, head & 127
        if flags & 112 or not head & 128 or n == 127:
            raise ValueError()
        if op >= 8 and (n > 125 or not flags & 128):
            raise ValueError()
        if n == 126:
            n, = struct.unpack('!H', await r.readexactly(2))
        if n + len(buf or b'') > MAX:
            raise ValueError()
        key = await r.readexactly(4)
        data = await r.readexactly(n)
        # Unmask four strided byte strings in C, avoiding Python per-byte work.
        unmasked = bytearray(n)
        for i, k in enumerate(key):
            unmasked[i::4] = data[i::4].translate(MASK[k])
        if op == 8:
            send(w, unmasked, 8)
            raise EOFError()
        if op == 9:
            send(w, unmasked, 10)
            continue
        if op == 10:
            continue
        if op == 1 and buf is None:
            buf = unmasked
        elif op == 0 and buf is not None:
            buf.extend(unmasked)
        else:
            raise ValueError()
        if flags & 128:
            buf.decode('utf8')
            return bytes(buf)


MASK = [bytes(i ^ k for i in range(256)) for k in range(256)]


async def session(r, w, code):
    # Each guest has an immutable channel ID. Only the room owner can
    # address multiple channels or lock entry on match start.
    owner = code == 'create'
    if owner:
        if len(ROOMS) >= 32:
            return
        while True:
            code = str(100000 + secrets.randbelow(900000))
            if code not in ROOMS:
                break
        room = ROOMS[code] = dict(host=w, guests={}, serial=0, locked=False)
        send(w, b'=' + code.encode())
    else:
        room = ROOMS.get(code)
        if not room or room['locked'] or len(room['guests']) >= 9:
            return
        room['serial'] += 1
        slot = str(room['serial']).encode()
        room['guests'][slot] = w
        send(w, b'+' + slot)
        send(room['host'], b'+' + slot)
    guests = room['guests']
    host = room['host']
    try:
        while True:
            msg = await asyncio.wait_for(packet(r, w), 180)
            if msg == b'.':
                continue
            if owner and msg == b'!':
                room['locked'] = True
                continue
            if msg.startswith(b'-'):
                if owner:
                    target = guests.get(msg[1:])
                    if target:
                        target.close()
                    continue
                break
            whom, sep, body = msg.partition(b'|')
            if not sep or not body.startswith(b'{') or not body.endswith(b'}'):
                break
            if owner:
                target = guests.get(whom)
                if target:
                    send(target, msg)
            elif whom == slot and len(body) < 4096:
                send(host, msg)
            else:
                break
    finally:
        if owner:
            ROOMS.pop(code, None)
            for peer in guests.values():
                peer.close()
        else:
            guests.pop(slot, None)
            send(host, b'-' + slot)


async def handle(reader, writer):
    try:
        if not private(writer.get_extra_info('peername')[0]):
            return
        raw = await asyncio.wait_for(reader.readuntil(b'\r\n\r\n'), 8)
        lines = raw.decode('ascii').split('\r\n')
        method, path, version = lines[0].split(' ')
        headers = {k.strip().lower(): v.strip() for k, v in
                   (h.split(':', 1) for h in lines[1:] if ':' in h)}
        addr = writer.get_extra_info('sockname')
        host = headers.get('host', '')
        allowed = {addr[0], 'localhost'} if addr[0].startswith('127.') else {addr[0]}
        if method not in ('GET', 'HEAD') or host not in {
                h + (':' + str(addr[1]) if addr[1] != 80 else '') for h in allowed}:
            return
        if path in ('/', '/index.html'):
            writer.write(('HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\n'
                          'Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n'
                          'X-Frame-Options: DENY\r\nConnection: close\r\n'
                          f'Content-Length: {len(PAGE)}\r\n\r\n').encode())
            if method == 'GET':
                for i in range(0, len(PAGE), 131072):
                    writer.write(PAGE[i:i+131072])
                    await asyncio.wait_for(writer.drain(), 30)
            return
        match = re.fullmatch(r'/bw14/(create|[0-9]{6})', path)
        if not (match and method == 'GET' and headers.get('origin') == 'http://' + host
                and headers.get('upgrade', '').lower() == 'websocket'
                and 'upgrade' in headers.get('connection', '').lower()
                and headers.get('sec-websocket-version') == '13'):
            writer.write(b'HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n')
            return
        key = headers['sec-websocket-key']
        if len(base64.b64decode(key, validate=True)) != 16:
            return
        accept = base64.b64encode(hashlib.sha1((key + GUID).encode()).digest())
        writer.write(b'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n'
                     b'Connection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + b'\r\n\r\n')
        await session(reader, writer, match[1])
    except (ValueError, OSError, KeyError, EOFError, asyncio.TimeoutError, asyncio.LimitOverrunError):
        pass
    finally:
        writer.close()


def addresses():
    result = set()
    try:
        result.update(row[4][0] for row in socket.getaddrinfo(socket.gethostname(), 0, socket.AF_INET))
    except OSError:
        pass
    # Ask the OS which address it uses for outbound traffic. No data is sent.
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.connect(('192.0.2.1', 9))
            result.add(sock.getsockname()[0])
    except OSError:
        pass
    return sorted(ip for ip in result if private(ip) and not ip.startswith('127.'))


async def serve(port, auto):
    global PAGE
    raw = Path(__file__).with_name('Breakwater.html').read_bytes()
    PAGE = raw.replace(b'<head>', b'<head><meta name="breakwater-lan" content="14">', 1)
    server = await asyncio.start_server(handle, '0.0.0.0', port, limit=16384)
    addr = f'http://127.0.0.1:{port}/'
    print('BREAKWATER 14  /  LAN\nHost:', addr)
    for ip in addresses():
        print('Friends: http://%s:%d/' % (ip, port))
    print('Keep this window open. Press Ctrl+C to stop.', flush=True)
    if auto:
        webbrowser.open(addr)
    async with server:
        await server.serve_forever()


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('--port', type=int, default=8765)
    cli.add_argument('--no-browser', action='store_true')
    opts = cli.parse_args()
    try:
        asyncio.run(serve(opts.port, not opts.no_browser))
    except KeyboardInterrupt:
        pass
    except OSError as err:
        raise SystemExit('Cannot start LAN. Extract the entire archive, check the port. ' + str(err))

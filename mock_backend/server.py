"""Loopback-only VdjGameBridge monitor. Python 3.9+, standard library only."""
import argparse
import configparser
import json
import math
from pathlib import Path
import socket
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = "127.0.0.1"
TEST_COMMAND = b'{"cmd":"sampler_play 1"}'

PAGE = """<!doctype html>
<html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>VdjGameBridge · 实时监视</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#10141a;color:#f2f5fa;font:16px/1.5 system-ui,"Microsoft YaHei",sans-serif}
main{max-width:810px;margin:9vh auto;padding:0 24px}
header,.row,footer{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap}
header{font-weight:650;letter-spacing:.03em}
small,#artist,#path,footer{color:#aab6c6}
#status{font-size:14px;color:#ffc065}
#status[data-live=yes],b{color:#68e3c0}
section{padding:32px;margin:22px 0;border:1px solid #303c4a;border-radius:18px;background:#192029}
h1{font-size:clamp(26px,5vw,44px);line-height:1.2;margin:30px 0 7px;overflow-wrap:anywhere}
#artist{font-size:20px;overflow-wrap:anywhere}
#path{font:13px/1.5 Consolas,monospace;overflow-wrap:anywhere;margin-top:24px}
progress{display:block;width:100%;height:9px;margin:36px 0 10px;border:0;border-radius:6px;overflow:hidden;accent-color:#68e3c0}
progress::-webkit-progress-bar{background:#354353}
progress::-webkit-progress-value{background:#68e3c0}
.row{font:16px/1.5 Consolas,monospace}
button{border:1px solid #4a615f;color:#95f9db;background:#172925;font:inherit;border-radius:8px;padding:10px 16px;cursor:pointer}
button:hover{background:#284940}
button:disabled{opacity:.5;cursor:default}
footer{font-size:14px}
</style>
<main>
<header><span>VdjGameBridge</span><span id="status" role="status">等待 VirtualDJ 推送</span></header>
<section>
<div class="row"><span id="deck">DECK —</span><b id="bpm">— BPM</b></div>
<h1 id="title">等待曲目信息</h1><div id="artist">—</div>
<progress id="position" value="0" max="1" aria-label="播放进度"></progress>
<div class="row"><span id="elapsed">--:--</span><span id="play">—</span><span id="remain">--:--</span></div>
<div id="path">—</div>
</section>
<footer><button id="test">测试反向控制 · 播放采样 1</button><span id="result" role="status">可能出声，请在演出前测试</span></footer>
</main>
<script>
const el = id => document.getElementById(id);
const show = (id, text) => { el(id).textContent = text || '—' };
function statusText(text, live) {
  show('status', text);
  el('status').dataset.live = live ? 'yes' : 'no';
}
async function poll() {
  try {
    const r = await fetch('/state', {cache:'no-store'});
    if (!r.ok) throw Error();
    const s = await r.json();
    if (!s.ts_ms) {statusText('等待 VirtualDJ 推送', false); return}
    const live = Date.now() - s.ts_ms < 3500;
    statusText(live ? '已连接 · ' + new Date(s.ts_ms).toLocaleTimeString() : '推送已中断', live);
    show('title', s.title || '未载入曲目');
    show('artist', s.artist);
    show('bpm', (s.bpm || '—') + ' BPM');
    show('deck', 'DECK ' + s.deck.toUpperCase());
    show('path', s.filepath);
    show('play', s.playing ? '播放中' : '已暂停');
    show('elapsed', s.elapsed);
    show('remain', s.remain);
    el('position').value = s.position;
  } catch {statusText('无法连接本地后端', false)}
  finally {setTimeout(poll, 300)}
}
el('test').onclick = async () => {
  el('test').disabled = true;
  try {
    const r = await fetch('/test', {method:'POST',headers:{'X-VDJ-Test':'1'}});
    show('result', r.ok ? '已发送 sampler_play 1，未确认执行' : '发送失败');
  } catch {show('result','无法连接本地后端')}
  finally {setTimeout(() => el('test').disabled = false, 1000)}
};
poll();
</script></html>""".encode("utf-8")


def valid_state(obj):
    return (
        obj.get("type") == "track_state"
        and type(obj.get("ts_ms")) is int
        and type(obj.get("playing")) is bool
        and type(obj.get("position")) in (int, float)
        and 0 <= obj["position"] <= 1
        and math.isfinite(obj["position"])
        and all(isinstance(obj.get(k), str) for k in
                ("deck", "title", "artist", "bpm", "elapsed", "remain", "filepath"))
    )


class LocalServer(ThreadingHTTPServer):
    allow_reuse_address = False
    state = b"{}"

    def server_bind(self):
        exclusive(self.socket)
        super().server_bind()


class Monitor(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # No per-poll disk logging.

    def local(self):
        return self.headers.get("Host") == f"{HOST}:{self.server.server_port}"

    def reply(self, code, body=b"", content_type="text/plain"):
        self.send_response(code)
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Type", content_type + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if not self.local():
            self.reply(403)
        elif self.path == "/":
            self.reply(200, PAGE, "text/html")
        elif self.path == "/state":
            self.reply(200, self.server.state, "application/json")
        else:
            self.reply(404)

    def do_POST(self):
        if self.path != "/test":
            return self.reply(404)
        origin = self.headers.get("Origin")
        if (not self.local() or self.headers.get("X-VDJ-Test") != "1"
                or origin not in (None, f"http://{HOST}:{self.server.server_port}")):
            return self.reply(403)
        self.server.udp.sendto(TEST_COMMAND, (HOST, self.server.cmd_port))
        self.reply(204)


def exclusive(sock):
    if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)


def serve(push_port, cmd_port, http_port):
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as udp:
        exclusive(udp)
        udp.bind((HOST, push_port))
        with LocalServer((HOST, http_port), Monitor) as server:
            server.udp = udp
            server.cmd_port = cmd_port
            thread = threading.Thread(target=server.serve_forever, args=(0.05,))
            thread.start()
            print(f"VdjGameBridge ready http://{HOST}:{server.server_port}/ "
                  f"udp={udp.getsockname()[1]}", flush=True)
            try:
                while True:
                    try:
                        data, peer = udp.recvfrom(65535)
                    except ConnectionResetError:
                        continue
                    if peer[0] != HOST:
                        continue
                    try:
                        packet = json.loads(data.decode("utf-8"))
                        if not isinstance(packet, dict):
                            continue
                        if packet == {"type": "vdj_shutdown"}:
                            print("vdj_shutdown received", flush=True)
                            break
                        if valid_state(packet):
                            server.state = json.dumps(packet, ensure_ascii=False,
                                                      allow_nan=False).encode("utf-8")
                    except (ValueError, RecursionError, OverflowError):
                        continue
            finally:
                server.shutdown()
                thread.join()


def bridge_ports():
    base = Path(sys.executable if getattr(sys, "frozen", False) else __file__).resolve()
    parser = configparser.ConfigParser(interpolation=None, strict=False)
    try:
        parser.read(base.parent.parent / "VdjGameBridge.ini", encoding="utf-8-sig")
        section = next((s for s in parser.sections() if s.strip().lower() == "bridge"), "bridge")
    except (configparser.Error, UnicodeError):
        return 19527, 19528

    def port(name, fallback):
        value = parser.get(section, name, fallback="")
        if value.isascii() and value.isdigit() and len(value) <= 5 and 0 < int(value) <= 65535:
            return int(value)
        return fallback
    return port("udp_push_port", 19527), port("udp_cmd_port", 19528)


if __name__ == "__main__":
    push, cmd = bridge_ports()
    parser = argparse.ArgumentParser()
    parser.add_argument("--push-port", type=int, default=push)
    parser.add_argument("--cmd-port", type=int, default=cmd)
    parser.add_argument("--http-port", type=int, default=19529)
    options = parser.parse_args()
    serve(options.push_port, options.cmd_port, options.http_port)

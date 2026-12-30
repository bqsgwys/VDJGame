"""Exercise the same loopback protocol against Python or the frozen backend."""
import http.client
import json
from pathlib import Path
import socket
import subprocess
import sys
import time

HOST = "127.0.0.1"


def run(command):
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as commands:
        commands.bind((HOST, 0))
        commands.settimeout(2)
        with socket.socket() as probe:
            probe.bind((HOST, 0))
            web_port = probe.getsockname()[1]
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            probe.bind((HOST, 0))
            port = probe.getsockname()[1]

        def request(method, route, headers=None):
            connection = http.client.HTTPConnection(HOST, web_port, timeout=1)
            try:
                connection.request(method, route, headers=headers or {})
                response = connection.getresponse()
                return response.status, response.read()
            finally:
                connection.close()

        process = subprocess.Popen(command + ["--push-port", str(port), "--cmd-port",
                                   str(commands.getsockname()[1]), "--http-port", str(web_port)])
        try:
            deadline = time.monotonic() + 15
            while True:
                try:
                    status, page = request("GET", "/")
                    assert status == 200 and "播放采样".encode() in page
                    break
                except OSError:
                    if time.monotonic() >= deadline or process.poll() is not None:
                        raise
                    time.sleep(0.05)
            assert request("GET", "/state", {"Host": "untrusted.example"})[0] == 403
            assert request("POST", "/test")[0] == 403
            assert request("POST", "/test", {"Origin": "https://example.org", "X-VDJ-Test": "1"})[0] == 403
            for malformed in [b"\xff", b"[]", b"{", b'{"type":"track_state"}']:
                commands.sendto(malformed, (HOST, port))
            assert request("GET", "/state") == (200, b"{}")
            state = dict(type="track_state", deck="master", ts_ms=1735531200000, playing=True,
                         position=0.342, title='歌名 🎧 "test"', artist="日本語", bpm="165.00",
                         elapsed="01:02", remain="01:58", filepath=r"D:\音乐\曲.mp3")
            commands.sendto(json.dumps(state, ensure_ascii=False).encode(), (HOST, port))
            for _ in range(50):
                status, data = request("GET", "/state")
                if status == 200 and json.loads(data) == state:
                    break
                time.sleep(0.02)
            else:
                raise AssertionError("state did not update")
            assert request("POST", "/test", {"X-VDJ-Test": "1"})[0] == 204
            data, peer = commands.recvfrom(512)
            assert peer == (HOST, port) and json.loads(data) == {"cmd": "sampler_play 1"}
            commands.sendto(b'{"type":"vdj_shutdown"}', (HOST, port))
            assert process.wait(timeout=5) == 0
        finally:
            if process.poll() is None:
                process.kill()
                process.wait()


if __name__ == "__main__":
    server = Path(__file__).resolve().parent.parent / "mock_backend" / "server.py"
    run(sys.argv[1:] or [sys.executable, str(server)])

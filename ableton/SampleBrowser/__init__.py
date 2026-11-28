# Sample Browser bridge for Ableton Live 12 (MIDI Remote Script).
#
# Select "SampleBrowser" once under Preferences > Link, Tempo & MIDI > Control Surface.
# The app talks to it over UDP on 127.0.0.1:9005 (JSON, one message per datagram).
# All features live in logic.py, which the app can reload without restarting Live.
import importlib
import json
import socket
import traceback

from _Framework.ControlSurface import ControlSurface

from . import logic

PORT = 9005
MAX_PER_TICK = 50


class SampleBrowserBridge(ControlSurface):
    def __init__(self, c_instance):
        ControlSurface.__init__(self, c_instance)
        self._sock = None
        with self.component_guard():
            self._open_socket()
            self.log_message("SampleBrowser: bridge loaded, listening on 127.0.0.1:%d" % PORT)
            try:
                self.log_message("SampleBrowser: capabilities " + json.dumps(logic.probe(self)))
            except Exception:
                self.log_message("SampleBrowser: probe failed " + traceback.format_exc())

    # ---------- networking (runs on Live's main thread via update_display) ----------

    def _open_socket(self):
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            if hasattr(socket, "SIO_UDP_CONNRESET"):
                # Windows: don't fail the next recv after replying to a closed client port
                s.ioctl(socket.SIO_UDP_CONNRESET, False)
            s.bind(("127.0.0.1", PORT))
            s.setblocking(False)
            self._sock = s
        except OSError as e:
            self.log_message("SampleBrowser: cannot listen on port %d: %s" % (PORT, e))

    def update_display(self):
        ControlSurface.update_display(self)
        self._poll()

    def _poll(self):
        if not self._sock:
            return
        for _ in range(MAX_PER_TICK):
            try:
                data, addr = self._sock.recvfrom(65536)
            except (BlockingIOError, InterruptedError):
                return
            except OSError:
                continue
            self._handle(data, addr)

    def _handle(self, data, addr):
        msg_id = None
        try:
            msg = json.loads(data.decode("utf-8"))
            msg_id = msg.get("id")
            if msg.get("op") == "reload":
                importlib.reload(logic)
                result = {"reloaded": True, "version": getattr(logic, "VERSION", "?")}
            else:
                result = logic.handle(self, msg)
            reply = {"id": msg_id, "ok": True, "result": result}
        except Exception as e:
            reply = {"id": msg_id, "ok": False, "error": "%s: %s" % (type(e).__name__, e)}
            self.log_message("SampleBrowser: error " + traceback.format_exc())
        try:
            self._sock.sendto(json.dumps(reply).encode("utf-8"), addr)
        except OSError:
            pass

    def disconnect(self):
        if self._sock:
            try:
                self._sock.close()
            except OSError:
                pass
            self._sock = None
        ControlSurface.disconnect(self)


def create_instance(c_instance):
    return SampleBrowserBridge(c_instance)

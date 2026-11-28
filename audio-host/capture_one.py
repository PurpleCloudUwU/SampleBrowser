"""
Opens ONE plug-in's editor window, waits until it has drawn, captures the window's content and
closes it again. Run by capture_plugin_shots.py in its own process, so a crashing plug-in can't
take the rest down.

    python -I capture_one.py <plugin.vst3> <plug-in name> <out.png>
Exit code 0 = screenshot written.
"""
import ctypes
import os
import sys
import threading
import time
from ctypes import wintypes

from PIL import Image, ImageGrab
from pedalboard import load_plugin

user32 = ctypes.windll.user32
gdi32 = ctypes.windll.gdi32
try:
    user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))  # per-monitor v2: real pixels
except Exception:
    pass

SETTLE_SECONDS = 2.5
WINDOW_TIMEOUT = 40  # some plug-ins (Native Instruments) take a while to open their editor


class BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [
        ("biSize", wintypes.DWORD), ("biWidth", wintypes.LONG), ("biHeight", wintypes.LONG),
        ("biPlanes", wintypes.WORD), ("biBitCount", wintypes.WORD), ("biCompression", wintypes.DWORD),
        ("biSizeImage", wintypes.DWORD), ("biXPelsPerMeter", wintypes.LONG), ("biYPelsPerMeter", wintypes.LONG),
        ("biClrUsed", wintypes.DWORD), ("biClrImportant", wintypes.DWORD),
    ]


def own_windows():
    """Visible top-level windows of this process, largest first."""
    pid = os.getpid()
    found = []

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def cb(hwnd, _):
        if user32.IsWindowVisible(hwnd):
            owner = wintypes.DWORD()
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(owner))
            if owner.value == pid:
                r = wintypes.RECT()
                user32.GetWindowRect(hwnd, ctypes.byref(r))
                w, h = r.right - r.left, r.bottom - r.top
                if w > 120 and h > 80:
                    found.append((w * h, hwnd))
        return True

    user32.EnumWindows(cb, 0)
    return [h for _, h in sorted(found, reverse=True)]


def client_box(hwnd):
    rc = wintypes.RECT()
    user32.GetClientRect(hwnd, ctypes.byref(rc))
    pt = wintypes.POINT(0, 0)
    user32.ClientToScreen(hwnd, ctypes.byref(pt))
    return pt.x, pt.y, pt.x + rc.right, pt.y + rc.bottom


def print_window(hwnd):
    """Window content via PrintWindow(PW_RENDERFULLCONTENT): works even if something covers it."""
    wr = wintypes.RECT()
    user32.GetWindowRect(hwnd, ctypes.byref(wr))
    w, h = wr.right - wr.left, wr.bottom - wr.top
    hdc = user32.GetWindowDC(hwnd)
    mdc = gdi32.CreateCompatibleDC(hdc)
    bmp = gdi32.CreateCompatibleBitmap(hdc, w, h)
    gdi32.SelectObject(mdc, bmp)
    try:
        if not user32.PrintWindow(hwnd, mdc, 2):
            return None
        bmi = BITMAPINFOHEADER(ctypes.sizeof(BITMAPINFOHEADER), w, -h, 1, 32, 0, 0, 0, 0, 0, 0)
        buf = ctypes.create_string_buffer(w * h * 4)
        gdi32.GetDIBits(mdc, bmp, 0, h, buf, ctypes.byref(bmi), 0)
        img = Image.frombuffer("RGBA", (w, h), buf, "raw", "BGRA", 0, 1).convert("RGB")
    finally:
        gdi32.DeleteObject(bmp)
        gdi32.DeleteDC(mdc)
        user32.ReleaseDC(hwnd, hdc)
    l, t, r, b = client_box(hwnd)
    return img.crop((l - wr.left, t - wr.top, r - wr.left, b - wr.top))


def blank(img):
    if img is None or img.width < 50 or img.height < 50:
        return True
    lo, hi = img.convert("L").getextrema()
    return hi - lo < 12


def capture(close_event, out, result):
    try:
        deadline = time.time() + WINDOW_TIMEOUT
        wins = []
        while time.time() < deadline and not wins:
            time.sleep(0.25)
            wins = own_windows()
        if not wins:
            result["error"] = "no editor window appeared"
            return
        hwnd = wins[0]
        # Bring it up on the right side of the main screen, above other windows.
        wr = wintypes.RECT()
        user32.GetWindowRect(hwnd, ctypes.byref(wr))
        w = wr.right - wr.left
        screen_w = user32.GetSystemMetrics(0)
        x = max(0, min(560, screen_w - w))
        user32.SetWindowPos(hwnd, -1, x, 30, 0, 0, 0x0001 | 0x0040)  # HWND_TOPMOST, SWP_NOSIZE | SWP_SHOWWINDOW
        time.sleep(SETTLE_SECONDS)
        img = print_window(hwnd)
        if blank(img):
            time.sleep(1.5)
            img = print_window(hwnd)
        if blank(img):
            img = ImageGrab.grab(bbox=client_box(hwnd), all_screens=True)
        if blank(img):
            result["error"] = "window stayed empty"
            return
        img.save(out)
        result["ok"] = True
        result["size"] = img.size
    except Exception as e:  # noqa: BLE001
        result["error"] = f"{type(e).__name__}: {e}"
    finally:
        close_event.set()


def main():
    path, name, out = sys.argv[1], sys.argv[2], sys.argv[3]
    try:
        plugin = load_plugin(path)
    except Exception:
        plugin = load_plugin(path, plugin_name=name)  # files with several plug-ins inside
    close_event = threading.Event()
    result = {}
    worker = threading.Thread(target=capture, args=(close_event, out, result), daemon=True)
    worker.start()
    plugin.show_editor(close_event)  # runs the GUI until the capture thread is done
    worker.join(5)
    if result.get("ok"):
        print(f"OK {result['size'][0]}x{result['size'][1]}")
        return 0
    print(f"FAIL {result.get('error', 'unknown')}")
    return 1


if __name__ == "__main__":
    sys.exit(main())

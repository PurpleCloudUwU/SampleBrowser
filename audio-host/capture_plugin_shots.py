"""
Takes a screenshot of every VST3 plug-in's window and attaches it in the Sample Browser.

    .venv\\Scripts\\python.exe -I audio-host\\capture_plugin_shots.py            # plug-ins without a screenshot
    .venv\\Scripts\\python.exe -I audio-host\\capture_plugin_shots.py --force    # all of them again
    .venv\\Scripts\\python.exe -I audio-host\\capture_plugin_shots.py --only "Pro-Q 3"

Each plug-in opens in its own process (capture_one.py); a crash or hang only skips that one.
Progress goes to data/cache/shots/progress.json.
"""
import io
import json
import os
import subprocess
import sys
import time
import urllib.request
from urllib.parse import quote

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
IMAGES = os.path.join(ROOT, "data", "images")
WORK = os.path.join(ROOT, "data", "cache", "shots")
TIMEOUT = 45


def plugins_from_live_db():
    """Same list the app shows, read from a copy of Live's plug-in database (app not needed)."""
    import glob
    import shutil
    import sqlite3

    src = os.path.join(os.environ["LOCALAPPDATA"], "Ableton", "Live Database")
    dbs = sorted(glob.glob(os.path.join(src, "Live-plugins-*.db")), key=os.path.getmtime, reverse=True)
    if not dbs:
        sys.exit("Ableton's plug-in database was not found.")
    copy = os.path.join(WORK, "live-plugins.db")
    shutil.copy2(dbs[0], copy)
    if os.path.exists(dbs[0] + "-wal"):
        shutil.copy2(dbs[0] + "-wal", copy + "-wal")
    con = sqlite3.connect(copy)
    rows = con.execute(
        "select p.dev_identifier, p.name, m.path from plugins p join plugin_modules m on m.module_id = p.module_id where p.enabled = 1"
    ).fetchall()
    con.close()
    out, seen = [], set()
    for dev_id, name, path in rows:
        if not dev_id or dev_id in seen:
            continue
        seen.add(dev_id)
        fmt = {"vst3": "VST3", "vst": "VST2"}.get(dev_id.split(":")[1], "?")
        out.append({"id": dev_id, "name": name, "path": path, "format": fmt})
    return sorted(out, key=lambda p: p["name"].lower())


def plugins():
    for port in (5174, 5173):
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/plugins", timeout=10) as r:
                return json.load(r)["plugins"]
        except OSError:
            continue
    return plugins_from_live_db()


def image_path(key):
    return os.path.join(IMAGES, quote(key, safe="-_.!~*'()"))  # same as encodeURIComponent in the app


def attach(png, plugin_id):
    img = Image.open(png).convert("RGB")
    for key, side in ((f"plugin-shot:{plugin_id}", 1600), (f"plugin:{plugin_id}", 160)):
        im = img.copy()
        im.thumbnail((side, side), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=88)
        with open(image_path(key), "wb") as f:
            f.write(buf.getvalue())


def main():
    global TIMEOUT
    force = "--force" in sys.argv
    # --only "Name" or several: --only "Kontakt 7|Kontakt 8"
    only = {n.strip().lower() for n in sys.argv[sys.argv.index("--only") + 1].split("|")} if "--only" in sys.argv else None
    if "--timeout" in sys.argv:
        TIMEOUT = int(sys.argv[sys.argv.index("--timeout") + 1])  # slow plug-ins (e.g. Native Instruments)
    os.makedirs(WORK, exist_ok=True)
    todo = [p for p in plugins() if p["format"] == "VST3" and p["path"]]
    if only:
        todo = [p for p in todo if p["name"].lower() in only]
    elif not force:
        todo = [p for p in todo if not os.path.exists(image_path(f"plugin-shot:{p['id']}"))]
    os.makedirs(WORK, exist_ok=True)
    os.makedirs(IMAGES, exist_ok=True)
    progress = {"total": len(todo), "done": 0, "ok": [], "failed": [], "current": None, "finished": False}

    def save_progress():
        with open(os.path.join(WORK, "progress.json"), "w", encoding="utf-8") as f:
            json.dump(progress, f, indent=1)

    print(f"{len(todo)} plug-ins to capture. Please don't click into the windows that pop up.")
    for i, p in enumerate(todo, 1):
        progress["current"] = p["name"]
        save_progress()
        out = os.path.join(WORK, f"{i:03d}.png")
        if os.path.exists(out):
            os.remove(out)
        started = time.time()
        try:
            r = subprocess.run(
                [sys.executable, "-I", os.path.join(HERE, "capture_one.py"), p["path"], p["name"], out],
                capture_output=True, text=True, timeout=TIMEOUT,
            )
            last = (r.stdout.strip().splitlines() or [""])[-1]
            if not last:  # died with a Python error: keep its last line
                err = [l.strip() for l in r.stderr.strip().splitlines() if l.strip()]
                last = next((l for l in reversed(err) if "Unable to scan" in l), err[-1] if err else "(no output)")
            ok = r.returncode == 0 and os.path.exists(out)
            reason = last if not ok else ""
            if not ok and r.returncode not in (0, 1):
                reason = f"crashed (exit {r.returncode})"
        except subprocess.TimeoutExpired:
            ok, reason = False, f"no response after {TIMEOUT}s"
        if ok:
            attach(out, p["id"])
            progress["ok"].append(p["name"])
            print(f"[{i}/{len(todo)}] OK   {p['name']}  ({time.time() - started:.0f}s)")
        else:
            progress["failed"].append({"name": p["name"], "reason": reason})
            print(f"[{i}/{len(todo)}] FAIL {p['name']}: {reason}")
        progress["done"] = i
        save_progress()

    progress["current"] = None
    progress["finished"] = True
    save_progress()
    print(f"\nDone: {len(progress['ok'])} screenshots, {len(progress['failed'])} failed.")
    for f in progress["failed"]:
        print(f"  - {f['name']}: {f['reason']}")


if __name__ == "__main__":
    main()

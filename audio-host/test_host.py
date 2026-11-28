"""Sends 3 s of a 440 Hz test tone through host.py in real time, exactly like the app does.

    .venv\\Scripts\\python.exe -I audio-host\\test_host.py [plugin.vst3]
"""
import os
import subprocess
import sys
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
PLUGIN = sys.argv[1] if len(sys.argv) > 1 else r"C:\Program Files\Common Files\VST3\MiniMeters\MiniMeters - Audio-Server.vst3"
SR = 48000
FRAMES = 1024

proc = subprocess.Popen([sys.executable, "-I", os.path.join(HERE, "host.py"), PLUGIN, str(SR)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=False)
ready = proc.stdout.readline().decode(errors="replace").strip()
while ready and not ready.startswith("READY"):
    ready = proc.stdout.readline().decode(errors="replace").strip()
print("host says:", ready or "(nothing)")

start = time.perf_counter()
n = 0
for i in range(int(3 * SR / FRAMES)):
    t = (np.arange(FRAMES) + n) / SR
    n += FRAMES
    mono = (0.25 * np.sin(2 * np.pi * 440 * t)).astype(np.float32)
    proc.stdin.write(np.stack([mono, mono], axis=1).tobytes())  # interleaved L R
    proc.stdin.flush()
    delay = start + (i + 1) * FRAMES / SR - time.perf_counter()
    if delay > 0:
        time.sleep(delay)

proc.stdin.close()
print("host exit code:", proc.wait(timeout=5))

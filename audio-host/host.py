"""
Plugin helper for the desktop app: loads one VST3 effect (e.g. the MiniMeters Audio-Server)
and feeds it the app's preview audio.

    python -I host.py <plugin.vst3> <sample rate>

stdin:  raw float32 stereo, interleaved, in chunks of FRAMES frames (L R L R ...).
stdout: "READY <plugin name>" once loaded. The plugin's output is not used.
Exits when stdin closes.
"""
import os
import sys

import numpy as np
from pedalboard import load_plugin

FRAMES = 1024
CHANNELS = 2
CHUNK_BYTES = FRAMES * CHANNELS * 4
BLOCK = 512


def main() -> int:
    if len(sys.argv) < 3:
        print("usage: host.py <plugin.vst3> <sample rate>", file=sys.stderr)
        return 64
    path, sample_rate = sys.argv[1], float(sys.argv[2])
    try:
        plugin = load_plugin(path)
    except Exception as e:  # noqa: BLE001 - report any load failure to the app
        print(f"could not load plugin: {e}", file=sys.stderr, flush=True)
        return 2

    name = getattr(plugin, "name", None) or os.path.splitext(os.path.basename(path))[0]
    print(f"READY {name}", flush=True)

    stdin = sys.stdin.buffer
    while True:
        data = stdin.read(CHUNK_BYTES)
        if len(data) < CHUNK_BYTES:  # app closed the pipe
            return 0
        block = np.frombuffer(data, dtype=np.float32).reshape(FRAMES, CHANNELS).T
        plugin.process(np.ascontiguousarray(block), sample_rate, buffer_size=BLOCK, reset=False)


if __name__ == "__main__":
    sys.exit(main())

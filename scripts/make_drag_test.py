"""Builds four test presets to find out which kind of .adv Live accepts when dropped from outside.

    1 - real Ableton preset (Compressor from the Core Library)  -> does dropping .adv work at all?
    2 - Persistent Q, minimal file (what the app generated so far)
    3 - Persistent Q, full device copied from a real OTT device in the user's set, identity swapped
    4 - Compressor, minimal file

    py -I scripts\\make_drag_test.py "<a Live set (.als) that contains an OTT device>"
"""
import glob
import gzip
import os
import re
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "cache", "adv-test")
CORE = r"C:\ProgramData\Ableton\Live 12 Suite\Resources\Core Library\Devices\Audio Effects\Compressor"
if len(sys.argv) < 2:
    sys.exit('usage: py -I scripts\\make_drag_test.py "<a Live set (.als) that contains an OTT device>"')
SET = sys.argv[1]

PQ_NAME = "Persistent Q"
PQ_ID = "device:vst3:audiofx:abcdef01-9182-faeb-4b61-706550713031"


def fields(dev_id):
    h = dev_id.split(":")[-1].replace("-", "")
    out = []
    for i in range(0, 32, 8):
        v = int(h[i:i + 8], 16)
        out.append(v - 2**32 if v > 0x7FFFFFFF else v)
    return out


def write(name, xml):
    with open(os.path.join(OUT, name), "wb") as f:
        f.write(gzip.compress(xml.encode("utf-8")))


shutil.rmtree(OUT, ignore_errors=True)
os.makedirs(OUT)

# 1: a genuine Live preset
real = sorted(glob.glob(os.path.join(CORE, "*.adv")))[0]
shutil.copy(real, os.path.join(OUT, "1 - Ableton original Compressor.adv"))

# 2 + 4: the minimal files the app makes today
for src, name in ((r"vst3-abcdef01-9182\Persistent Q.adv", "2 - Persistent Q minimal.adv"), (r"live-effect\Compressor.adv", "4 - Compressor minimal.adv")):
    p = os.path.join(ROOT, "data", "cache", "adv", src)
    if os.path.exists(p):
        shutil.copy(p, os.path.join(OUT, name))

# 3: the full OTT device from the user's set, with Persistent Q's identity and no OTT state
als = gzip.open(SET).read().decode("utf-8")
header = re.match(r'(<\?xml[^>]*>\s*<Ableton[^>]*>)', als).group(1)
block = re.search(r"<PluginDevice Id=\"\d+\">.*?</PluginDevice>", als, re.S).group(0)
assert '<Name Value="OTT"' in block
block = re.sub(r"^<PluginDevice Id=\"\d+\">", "<PluginDevice>", block)
block = re.sub(r"<ProcessorState>.*?</ProcessorState>", "<ProcessorState />", block, flags=re.S)
block = re.sub(r"<ControllerState>.*?</ControllerState>", "<ControllerState />", block, flags=re.S)
block = re.sub(r"<ParameterList>.*?</ParameterList>", "<ParameterList />", block, flags=re.S)
block = block.replace('<Name Value="OTT" />', f'<Name Value="{PQ_NAME}" />')
block = re.sub(r'<BranchDeviceId Value="[^"]*" />', f'<BranchDeviceId Value="{PQ_ID}" />', block)
block = re.sub(r'<BrowserContentPath Value="[^"]*" />', f'<BrowserContentPath Value="query:Everything#{PQ_NAME}" />', block)
f = fields(PQ_ID)
block = re.sub(
    r"<Uid>\s*<Fields\.0 Value=\"-?\d+\" />\s*<Fields\.1 Value=\"-?\d+\" />\s*<Fields\.2 Value=\"-?\d+\" />\s*<Fields\.3 Value=\"-?\d+\" />\s*</Uid>",
    "<Uid><Fields.0 Value=\"%d\" /><Fields.1 Value=\"%d\" /><Fields.2 Value=\"%d\" /><Fields.3 Value=\"%d\" /></Uid>" % tuple(f),
    block,
)
write("3 - Persistent Q full.adv", f"{header}\n\t{block}\n</Ableton>\n")

print("set header:", header.splitlines()[-1][:120])
for n in sorted(os.listdir(OUT)):
    print(f"  {n}  ({os.path.getsize(os.path.join(OUT, n))} bytes)")
print(OUT)

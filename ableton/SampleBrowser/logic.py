# What the Sample Browser can ask Live to do. Reloadable from the app (op "reload").
import os

import Live

VERSION = 4


def _app():
    return Live.Application.get_application()


def _live_version():
    a = _app()
    return "%d.%d.%d" % (a.get_major_version(), a.get_minor_version(), a.get_bugfix_version())


def handle(bridge, msg):
    op = msg.get("op")
    song = bridge.song()
    if op == "hello":
        return {"live": _live_version(), "logic": VERSION}
    if op == "state":
        return state(song)
    if op == "probe":
        return probe(bridge)
    if op == "load_sample":
        return load_sample(bridge, msg["path"])
    if op == "load_plugin":
        return load_plugin(bridge, msg["name"], msg.get("vendor", ""), msg.get("format", ""), msg.get("kind", "effect"))
    if op == "list_devices":
        return list_devices()
    if op == "replace_placeholder":
        return replace_placeholder(bridge, msg["placeholder"], msg["name"], msg.get("vendor", ""), msg.get("format", ""), msg.get("kind", "effect"))
    raise ValueError("unknown op %r" % (op,))


def state(song):
    d = {"tempo": song.tempo, "playing": song.is_playing}
    for key in ("root_note", "scale_name", "scale_mode"):
        if hasattr(song, key):
            d[key] = getattr(song, key)
    return d


def _has(cls_path, names):
    cls = Live
    for part in cls_path.split("."):
        cls = getattr(cls, part, None)
        if cls is None:
            return {n: False for n in names}
    return {n: hasattr(cls, n) for n in names}


def probe(bridge):
    song = bridge.song()
    app = _app()
    public = lambda o: sorted(n for n in dir(o) if not n.startswith("_"))
    return {
        "live": _live_version(),
        "song_create": [n for n in public(song) if n.startswith(("create", "insert", "duplicate"))],
        "song_keys": {k: hasattr(song, k) for k in ("root_note", "scale_name", "scale_mode", "scale_intervals")},
        "track": _has("Track.Track", ["create_audio_clip", "insert_device", "create_midi_clip"]),
        "clip_slot": _has("ClipSlot.ClipSlot", ["create_audio_clip", "create_clip"]),
        "simpler": _has("SimplerDevice.SimplerDevice", ["replace_sample", "sample"]),
        "browser": public(app.browser),
        "places": [f.name for f in app.browser.user_folders],
    }


def _walk(item, depth=0):
    yield item
    if depth < 5 and item.is_folder:
        for child in item.children:
            yield from _walk(child, depth + 1)


_FORMAT_FOLDERS = {"VST3": ("vst3",), "VST2": ("vst", "vst2"), "AU": ("audio units", "au")}


def _find_plugin(name, vendor, fmt):
    """The plug-in's item in Live's browser (Plug-Ins > VST3 > Vendor > Name), best match first."""
    want = name.strip().lower()
    folders = _FORMAT_FOLDERS.get(fmt, ())
    best = None
    for top in _app().browser.plugins.children:
        top_name = top.name.strip().lower()
        for item in _walk(top):
            if not item.is_loadable or item.name.strip().lower() != want:
                continue
            score = (2 if top_name in folders else 0) + (1 if item.name == name else 0)
            if best is None or score > best[0]:
                best = (score, item)
    return best[1] if best else None


def _device_roots(kind):
    b = _app().browser
    return {"instrument": [b.instruments], "midi": [b.midi_effects]}.get(kind, [b.audio_effects])


def _norm(s):
    return "".join(ch for ch in s.lower() if ch.isalnum())


def _find_live_device(name, kind):
    """A built-in device in Live's browser. Exact name first, then a loose match (e.g. "Auto Pan" ↔ "Auto Pan-Tremolo")."""
    want = _norm(name)
    loose = None
    for root in _device_roots(kind):
        for item in _walk(root):
            if not item.is_loadable:
                continue
            got = _norm(item.name)
            if got == want:
                return item
            if loose is None and (got.startswith(want) or want.startswith(got)) and min(len(got), len(want)) >= 4:
                loose = item
    return loose


def list_devices():
    """Devices Live's browser offers (top level of each category, plus one folder deep, e.g. Max for Live)."""
    out = []
    for kind in ("instrument", "effect", "midi"):
        for root in _device_roots(kind):
            for item in root.children:
                if item.is_loadable:
                    out.append({"name": item.name, "kind": kind})
                elif item.is_folder:
                    out.extend({"name": c.name, "kind": kind} for c in item.children if c.is_loadable and c.is_device)
    return out


def load_plugin(bridge, name, vendor, fmt, kind):
    """Instruments on a new MIDI track; audio and MIDI effects on the selected track."""
    song = bridge.song()
    item = _find_live_device(name, kind) if fmt == "Live" else _find_plugin(name, vendor, fmt)
    if item is None:
        if fmt == "Live":
            raise ValueError("Live's browser has no device called %r" % name)
        raise ValueError("Live's browser has no plug-in called %r (is the %s folder enabled in Live?)" % (name, fmt or "plug-in"))
    if kind == "instrument":
        index = len(song.tracks)
        song.create_midi_track(index)
        track = song.tracks[index]
        track.name = name
        song.view.selected_track = track
    else:
        track = song.view.selected_track
    _app().browser.load_item(item)
    return {"track": track.name, "new_track": kind == "instrument"}


def _device_lists(song):
    """(owner, devices) for every device chain: tracks, returns, master, and chains inside racks."""
    out = []

    def add(owner, devices):
        out.append((owner, devices))
        for d in devices:
            if getattr(d, "can_have_chains", False):
                for chain in d.chains:
                    add(chain, chain.devices)

    for t in list(song.tracks) + list(song.return_tracks) + [song.master_track]:
        add(t, t.devices)
    return out


def _find_named_device(song, name):
    for owner, devices in _device_lists(song):
        for i, d in enumerate(devices):
            if d.name == name:
                return owner, i, d
    return None


def _track_of(obj):
    while obj is not None and not isinstance(obj, Live.Track.Track):
        obj = getattr(obj, "canonical_parent", None)
    return obj


def replace_placeholder(bridge, placeholder, name, vendor, fmt, kind):
    """
    A plug-in was dragged in as a built-in stand-in device called `placeholder` (Live won't take
    plug-in presets from outside). Put the real plug-in right after it, then remove the stand-in.
    """
    song = bridge.song()
    hit = _find_named_device(song, placeholder)
    if hit is None:
        return {"found": False}
    owner, index, device = hit
    item = _find_plugin(name, vendor, fmt)
    if item is None:
        owner.delete_device(index)
        raise ValueError("Live's browser has no plug-in called %r" % name)
    track = _track_of(owner)
    if track is not None:
        song.view.selected_track = track
    song.view.select_device(device)
    _app().browser.load_item(item)  # goes right after the selected device (instruments replace it)
    again = _find_named_device(song, placeholder)
    if again is not None:
        again[0].delete_device(again[1])
    return {"found": True, "track": track.name if track is not None else ""}


def load_sample(bridge, path):
    """New MIDI track with a Simpler playing `path`, named after the file."""
    if not os.path.isfile(path):
        raise ValueError("file not found: %s" % path)
    song = bridge.song()
    track_cls = Live.Track.Track
    simpler_cls = getattr(Live, "SimplerDevice", None)
    if not (hasattr(track_cls, "insert_device") and simpler_cls and hasattr(simpler_cls.SimplerDevice, "replace_sample")):
        raise RuntimeError("this Live version cannot load a sample into a new Simpler from a script yet")

    index = len(song.tracks)
    song.create_midi_track(index)
    track = song.tracks[index]
    track.name = os.path.splitext(os.path.basename(path))[0]
    track.insert_device("Simpler")
    simpler = next(d for d in track.devices if d.class_name == "OriginalSimpler")
    simpler.replace_sample(path)
    song.view.selected_track = track
    return {"track": track.name, "index": index}

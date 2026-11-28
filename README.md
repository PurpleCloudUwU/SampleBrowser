# Sample Browser

A narrow sample, preset and plug-in browser for Windows that sits next to Ableton Live 12: waveforms in the list, tags, crates, BPM/key filters, drag and drop into Live and a bridge to Live (Remote Script) for tempo, key and "load into Ableton".

Built with Electron, React and TypeScript. Plans and decisions are in [SPEC.md](SPEC.md) (German).

## Download

Get `SampleBrowser-<version>-win-x64.zip` from [Releases](../../releases), unzip it anywhere and start `Sample Browser.exe`.

- Library folders: `%APPDATA%\sample-browser\library.config.json` (created at the first start). Crates, tags and settings live in `%APPDATA%\sample-browser\data`.
- The exe is not code-signed, so Windows SmartScreen may warn the first time ("More info" → "Run anyway").
- The VST3 feed (`audio-host`, needs Python) and the Live Remote Script (`ableton/`) come with the source code, see below.

## From source

```powershell
npm install
npm run app          # development mode with live reload
npm run build:app    # builds release\Sample Browser\Sample Browser.exe
npm run shortcut     # Desktop and Start-menu shortcuts
```

- Library folders: `library.config.json`. Data is kept in `data\` inside the project folder.
- VST3 feed (e.g. MiniMeters Audio-Server): `npm run setup:vst`
- Ableton bridge: `npm run install:live`, restart Live, then choose the `SampleBrowser` control surface under Preferences → Link, Tempo & MIDI.

# Sample Browser – Spezifikation

Stand: 28.11.2026 · Version 0.1

## Ziel

Alle Samples, Presets und Racks an einem Ort, schmal neben Ableton, mit sofort sichtbarer Waveform und frei einstellbarem Look.

## Rahmen

| Thema | Entscheidung |
|---|---|
| System | Windows 11, Ableton Live 12.4 Suite (Max for Live vorhanden) |
| Audio | MME/DirectX → die App spielt selbst ab, kein Treiber-Konflikt mit Ableton |
| Dateien | bleiben, wo sie sind, die App legt nur einen Index an |
| Oberfläche | Englisch, dunkel, Akzentfarbe + Hintergrundbild frei wählbar |
| Fenster | schmal hochkant neben Ableton |
| Technik | Electron + React + TypeScript, SQLite-Index, Ableton-Brücke als Max-for-Live-Device |

### Bibliothek (gescannt am 28.11.2026)

| Ordner | Inhalt |
|---|---|
| `~/Samples` | ~16.400 WAV, 146 MP3, 135 .adg, 115 .alc, 9 MIDI, 35 Serum-Presets |
| `~/Documents/Ableton/User Library/Samples/Splice` | 132 WAV |
| `~/Documents/Xfer/Serum 2 Presets/Presets` | 628 Serum-2-Presets |
| `~/Documents/Vital` | 103 Vital-Presets |
| `~/Documents/Ableton/User Library/Presets` | (leer, wird mit überwacht) |

Ordner lassen sich in `library.config.json` ändern.

## Phasen

### Phase 1 – Prototyp im Browser (jetzt)
Ziel: Design festlegen, mit deinen echten Dateien.
- Seitenleiste: Library, Favoriten, Zuletzt benutzt, Ordner, Kategorie-Kacheln (eigenes Bild möglich), Crates mit Farbe, gespeicherte Suchen
- Liste: Mini-Waveform pro Zeile, Name, Typ, Tags, BPM, Key, Länge, Favoriten-Stern
- Detail unten: große Waveform (Klick = springen), Loop, Transponieren, Lautstärke angleichen, Tempo-Sync, Tags, Crates
- Filter: BPM, Key (inkl. „passt zur Projekt-Tonart“ per Camelot), One-Shot/Loop, Dateityp, Tags
- Auto-Sort: Kategorie, Tags, BPM und Key aus Datei- und Ordnernamen; Duplikate (gleicher Name und Größe)
- Fußzeile: Live-Status, Projekt-BPM, Projekt-Tonart, Ordner-Tags des aktuellen Ordners
- Einstellungen: Akzentfarbe, Hintergrundbild, Transparenz, Unschärfe, Zeilendichte, Spalten

**v0.2 (Feedback-Runde 1, 28.11.2026)**
- Themes: 5 fertige Farb-Themes, eigene Themes speichern (inkl. Bild), Farben aus dem Bild übernehmen
- Bild-Regler: Stärke, Unschärfe, Helligkeit, Sättigung, Zoom, Position; Panel-Tönung, Glas-Unschärfe, eigene Waveform-Farbe
- Seitenleiste: Abschnitte einklappbar, Abschnitte und Kacheln per Drag verschiebbar, Ordner anheften, Kacheln ausblenden
- Rechtsklick-Menü mit Untermenüs für Samples, Ordner, Crates, Kategorien; ganze Ordner in Crates legen (Menü oder Drag)
- Ordner-Tags: gelten für alle Dateien im Ordner und in Unterordnern, filter- und durchsuchbar

### Phase 2 – Desktop-App
- ✅ Electron-Fenster, schmal am rechten Bildschirmrand, merkt sich Position, optional immer im Vordergrund (`npm run app`)
- ✅ Drag & Drop direkt in Ableton (echter Datei-Drag, auch mehrere Dateien und Presets)
- ✅ Crates/Tags/Favoriten/Themes/Bilder als Dateien in `data\` (Browser-Tab und App teilen sie)
- ✅ Vorschau-Audio an ein VST3-Plugin senden (MiniMeters Audio-Server): Abgriff nach dem Lautstärke-Fader per AudioWorklet → Electron → Python-Helfer `audio-host/host.py` (pedalboard) · Einrichtung: `npm run setup:vst`
- offen: Index in SQLite statt bei jedem Start neu scannen
- ✅ Ordner werden überwacht: neue oder gelöschte Dateien erscheinen ohne Rescan (z. B. Splice-Downloads), mit Hinweis „N new in …“
- ✅ Splice: beide Download-Ordner in der Bibliothek (Live-Integration `User Library\Samples\Splice`, Splice-App `Dokumente\Splice`), Knopf „open Splice“.
- ✅ Splice-Panel (Seitenleiste „splice → browse“): offizielle splice.com/sounds-Seite eingebettet (eigener, dauerhafter Login, nur splice.com erlaubt). Downloads landen in `Dokumente\Splice\Web Downloads` → sofort in der Bibliothek; darunter die letzten Splice-Downloads zum Ziehen nach Live. Abletons eigenes Splice-Panel ist eine exklusive Partner-Integration und lässt sich nicht nachbauen; Splices MCP-Server hat keine Filter und keine Vorschau.
- ✅ Splice im normalen Browser (Knopf „in browser“, falls die Bot-Prüfung im Panel klemmt): Audio- und MIDI-Dateien, die Windows als Download von splice.com markiert (Zone.Identifier), werden aus `Downloads` nach `Dokumente\Splice\Web Downloads` verschoben und sofort indiziert.
- offen: als installierbare .exe verpacken

### Phase 3 – Ableton-Brücke (Remote Script statt Max-for-Live-Device)
Entscheidung 28.11.2026: Remote Script „SampleBrowser“ (einmal als Control Surface in Live wählen, gilt dann für jedes Set). Code in `ableton/SampleBrowser`, per Junction in der User Library (`npm run install:live`), App ↔ Live über UDP 127.0.0.1:9005. Die Logik (`logic.py`) lädt die App neu, ohne dass Live neu starten muss.
- „Load into Ableton“ (Knopf, Enter, Doppelklick): jedes Sample auf eine **neue MIDI-Spur mit Simpler**, Spur nach der Datei benannt
- Projekt-Tempo und Projekt-Tonart live aus dem Set in der Fußzeile, Tempo-Sync und „fits project key“ automatisch
- Vorhören bleibt in der App (Entscheidung 28.11.2026)
- **Plugin-Browser** (28.11.2026): Plugins aus Lives eigener Datenbank (`Live-plugins-*.db`, gelesen als Kopie) plus 66 eingebaute Live-12-Geräte. Laden per Brücke (Instrument → neue MIDI-Spur, Effekt → ausgewählte Spur) oder per Drag: die App erzeugt dafür eine kleine `.adv` mit nur dem Gerät (VST3: Uid aus der Kennung, DeviceType 1/2) in `data/cache/adv`. Screenshots per Strg+V, Drag oder Datei.

### Phase 4 – Analyse & KI
- echte BPM- und Key-Erkennung, wo der Dateiname nichts hergibt
- One-Shot/Loop per Audio-Analyse
- Duplikate per Audio-Fingerabdruck
- Klang-KI: „ähnliche Sounds finden“ (läuft lokal)

### Phase 5 – Serum-Klangvorschau
- gerenderte Vorschau für Serum-2-Presets (technisch erst zu testen)

## Offene Punkte
- Bewertungen: vorerst nur Favoriten-Stern, keine 1–5 Sterne
- REX-Dateien (.rx2) werden vorerst nicht angezeigt
- Name der App

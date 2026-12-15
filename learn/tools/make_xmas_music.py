"""Make the Christmas hunt's music without any paid service: our own arrangements of public-domain carols, synthesised here.

  python3 learn/tools/make_xmas_music.py        → learn/assets/xmas/music/{play,hurry,podium}.mp3, then the manifest

- play:   a cosy loop (~100 s): Jingle Bells (Pierpont, 1857), Deck the Halls (Welsh, 1700s), Jingle Bells again on the
          glockenspiel; music box, sleigh bells, pizzicato bass and soft strings, 116 BPM.
- hurry:  a fast loop for the last two minutes: Jingle Bells at 168 BPM with a driving bass and snare.
- podium: a fanfare: drum roll, then the end of We Wish You a Merry Christmas (English, 1500s) on brass and bells.
The tunes are public domain and the recordings are made here, so there is nothing to license. Needs numpy and ffmpeg.
"""
import os, subprocess, tempfile, wave
import numpy as np

SR = 44100
LEARN = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(LEARN, "assets", "xmas", "music")
NOTE = {"C": 0, "C#": 1, "D": 2, "D#": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "A": 9, "A#": 10, "B": 11}
def hz(n):
    name, octave = n[:-1], int(n[-1]); return 440.0 * 2 ** ((NOTE[name] + 12 * (octave + 1) - 69) / 12)
rng = np.random.default_rng(7)

# ---------- instruments: each returns a mono signal for one note ----------
def env(n, a=0.005, d=0.3, s=0.0, r=0.05):
    t = np.arange(n) / SR; e = np.minimum(1, t / a) * (s + (1 - s) * np.exp(-t / d)); rl = int(r * SR)
    if rl and n > rl: e[-rl:] *= np.linspace(1, 0, rl)
    return e
def musicbox(f, dur):
    n = int(dur * SR) + int(1.2 * SR); t = np.arange(n) / SR
    return (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / 0.25) + 0.15 * np.sin(2 * np.pi * 4.01 * f * t) * np.exp(-t / 0.1)) * env(n, 0.002, 0.55)
def glock(f, dur):
    n = int(dur * SR) + int(1.5 * SR); t = np.arange(n) / SR
    return (np.sin(2 * np.pi * 2 * f * t) + 0.5 * np.sin(2 * np.pi * 5.4 * f * t) * np.exp(-t / 0.08)) * env(n, 0.001, 0.7)
def pluck(f, dur):
    n = int(dur * SR) + int(0.4 * SR); t = np.arange(n) / SR
    return (np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * 2 * f * t) + 0.25 * np.sin(2 * np.pi * 3 * f * t)) * env(n, 0.003, 0.22)
def strings(f, dur):
    n = int(dur * SR); t = np.arange(n) / SR; sig = np.zeros(n)
    for k in range(1, 7): sig += np.sin(2 * np.pi * f * k * t * (1 + 0.002 * np.sin(2 * np.pi * 5 * t))) / k * (0.8 ** k)
    return sig * env(n, 0.25, 9, 0.85, 0.3)
def brass(f, dur):
    n = int(dur * SR) + int(0.1 * SR); t = np.arange(n) / SR; sig = np.zeros(n)
    bright = np.minimum(1, t / 0.08)
    for k in range(1, 10): sig += np.sin(2 * np.pi * f * k * t) / k * (bright if k > 2 else 1)
    return sig * env(n, 0.04, 6, 0.8, 0.12)
def bells(dur):   # sleigh bells: a jingle of tiny noisy metal hits
    n = int(dur * SR); out = np.zeros(n)
    for _ in range(6):
        o = int(rng.uniform(0, 0.03) * SR); m = min(n - o, int(0.12 * SR))
        if m <= 0: continue
        t = np.arange(m) / SR; f = rng.uniform(5000, 8000)
        out[o:o + m] += np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) * np.exp(-t / 0.03) * rng.uniform(.4, 1)
    return out
def kick(dur):
    n = int(0.25 * SR); t = np.arange(n) / SR; return np.sin(2 * np.pi * (55 + 90 * np.exp(-t / 0.03)) * t) * np.exp(-t / 0.09)
def snare(dur, soft=1.0):
    n = int(0.18 * SR); t = np.arange(n) / SR; return (rng.standard_normal(n) * 0.6 + np.sin(2 * np.pi * 190 * t)) * np.exp(-t / 0.05) * soft

# ---------- tunes: (note, beats) ----------
JB = [("B4", 1), ("B4", 1), ("B4", 2), ("B4", 1), ("B4", 1), ("B4", 2), ("B4", 1), ("D5", 1), ("G4", 1.5), ("A4", .5), ("B4", 4),
      ("C5", 1), ("C5", 1), ("C5", 1.5), ("C5", .5), ("C5", 1), ("B4", 1), ("B4", 1), ("B4", .5), ("B4", .5), ("B4", 1), ("A4", 1), ("A4", 1), ("B4", 1), ("A4", 2), ("D5", 2),
      ("B4", 1), ("B4", 1), ("B4", 2), ("B4", 1), ("B4", 1), ("B4", 2), ("B4", 1), ("D5", 1), ("G4", 1.5), ("A4", .5), ("B4", 4),
      ("C5", 1), ("C5", 1), ("C5", 1.5), ("C5", .5), ("C5", 1), ("B4", 1), ("B4", 1), ("B4", .5), ("B4", .5), ("D5", 1), ("D5", 1), ("C5", 1), ("A4", 1), ("G4", 4)]
JB_CH = ["G", "G", "G", "G", "C", "G", "A7", "D7", "G", "G", "G", "G", "C", "G", "D7", "G"]
DECK = [("D5", 1.5), ("C5", .5), ("B4", 1), ("A4", 1), ("G4", 1), ("A4", 1), ("B4", 1), ("G4", 1), ("A4", .5), ("B4", .5), ("C5", .5), ("A4", .5), ("B4", 1.5), ("A4", .5), ("G4", 1), ("F#4", 1), ("G4", 2)] * 2 + \
       [("A4", 1.5), ("B4", .5), ("C5", 1), ("A4", 1), ("B4", 1.5), ("C5", .5), ("D5", 1), ("A4", 1), ("B4", .5), ("C#5", .5), ("D5", 1), ("E5", .5), ("F#5", .5), ("G5", 1), ("F#5", 1), ("E5", 1), ("D5", 2)] + \
       [("D5", 1.5), ("C5", .5), ("B4", 1), ("A4", 1), ("G4", 1), ("A4", 1), ("B4", 1), ("G4", 1), ("E5", .5), ("E5", .5), ("E5", .5), ("E5", .5), ("D5", 1.5), ("C5", .5), ("B4", 1), ("A4", 1), ("G4", 2)]
DECK_CH = ["G", "D7", "G", "G", "G", "D7", "G", "G", "D", "D", "D", "D", "G", "G", "C", "G"]
WISH_END = [("D4", 1), ("G4", 1), ("G4", 1), ("A4", 1), ("F#4", 1), ("G4", 3)]
CHORD = {"G": ["G3", "B3", "D4"], "C": ["C4", "E4", "G4"], "D": ["D3", "F#3", "A3"], "D7": ["D3", "F#3", "C4"], "A7": ["A3", "C#4", "G4"]}
ROOT = {"G": "G2", "C": "C3", "D": "D3", "D7": "D3", "A7": "A2"}

class Mix:
    def __init__(self, sec): self.b = np.zeros((int(sec * SR) + 3 * SR, 2))
    def add(self, sig, t, gain=1.0, pan=0.0):
        i = int(t * SR); j = min(len(self.b), i + len(sig)); s = sig[: j - i] * gain
        self.b[i:j, 0] += s * (1 - pan) / 2 * 2 ** .5; self.b[i:j, 1] += s * (1 + pan) / 2 * 2 ** .5
def tune(m, notes, t0, spb, inst, gain, pan=0.0, octave=0):
    t = t0
    for n, beats in notes:
        f = hz(n) * 2 ** octave; m.add(inst(f, beats * spb), t, gain, pan); t += beats * spb
    return t
def backing(m, chords, t0, spb, bars, beat_bells=True, drums=False, bass_gain=0.28, pad_gain=0.05, drive=False):
    for b in range(bars):
        c = chords[b % len(chords)]; tb = t0 + b * 4 * spb
        for k in range(4):
            root = ROOT[c] if k % 2 == 0 else CHORD[c][2].replace("4", "3")
            if drive or k % 2 == 0: m.add(pluck(hz(root), spb), tb + k * spb, bass_gain, -0.2)
            if beat_bells: m.add(bells(0.15), tb + k * spb + (spb / 2 if k % 2 else 0), 0.16, 0.5)
            if drums:
                if k in (0, 2): m.add(kick(0), tb + k * spb, 0.55)
                if k in (1, 3): m.add(snare(0, 0.7), tb + k * spb, 0.22, 0.1)
        for n in CHORD[c]: m.add(strings(hz(n), 4 * spb), tb, pad_gain, rng.uniform(-.4, .4))
def render(m, name, loop_sec=None):
    a = m.b
    if loop_sec:   # fold the tail past the loop point back onto the start, so the loop is seamless
        L = int(loop_sec * SR); tail = a[L:]; a = a[:L].copy(); a[: len(tail)] += tail[: L]
    a = a / (np.max(np.abs(a)) + 1e-9) * 0.8
    os.makedirs(OUT, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f: src = f.name
    with wave.open(src, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((a * 32767).astype("<i2").tobytes())
    out = os.path.join(OUT, f"{name}.mp3")
    rev = "aecho=0.8:0.6:60|130:0.25|0.15" if name != "hurry" else "aecho=0.8:0.5:50:0.15"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, "-af", f"{rev},loudnorm=I=-18:TP=-2", "-b:a", "112k", out], check=True)
    os.unlink(src); print(f"music {name}: {os.path.getsize(out) // 1024} KB, {len(a) / SR:.0f} s")

def play():
    bpm = 116; spb = 60 / bpm; sec = 48 * 4 * spb; m = Mix(sec)
    t = 0.0
    backing(m, JB_CH, t, spb, 16); tune(m, JB, t, spb, musicbox, 0.32, 0.15)
    t += 16 * 4 * spb
    backing(m, DECK_CH, t, spb, 16, beat_bells=False); tune(m, DECK, t, spb, musicbox, 0.30, -0.1); tune(m, DECK, t, spb, strings, 0.05, 0.3, -1)
    t += 16 * 4 * spb
    backing(m, JB_CH, t, spb, 16); tune(m, JB, t, spb, glock, 0.22, 0.2); tune(m, JB, t, spb, musicbox, 0.12, -0.2, -1)
    render(m, "play", loop_sec=sec)
def hurry():
    bpm = 168; spb = 60 / bpm; sec = 32 * 4 * spb; m = Mix(sec)
    for r in range(2):
        t = r * 16 * 4 * spb
        backing(m, JB_CH, t, spb, 16, drums=True, bass_gain=0.36, pad_gain=0.04, drive=True)
        tune(m, JB, t, spb, glock if r else musicbox, 0.28, 0.1); tune(m, JB, t, spb, brass, 0.05, -0.2, -1)
    render(m, "hurry", loop_sec=sec)
def podium():
    spb = 60 / 100; m = Mix(9)
    for k in range(int(1.8 / 0.05)): m.add(snare(0, 0.3 + k / 40), k * 0.05, 0.25)          # drum roll
    m.add(kick(0), 1.8, 0.9); m.add(bells(0.3), 1.8, 0.4)
    tune(m, WISH_END, 1.8, spb, brass, 0.12); tune(m, WISH_END, 1.8, spb, glock, 0.2)
    end = 1.8 + 8 * spb
    for n in ["G2", "G3", "B3", "D4", "G4"]: m.add(brass(hz(n), 2.2), end - 3 * spb, 0.07)
    for k in range(5): m.add(bells(0.3), end - 3 * spb + k * 0.18, 0.3, (-1) ** k * .5)
    m.add(kick(0), end - 3 * spb, 0.9)
    render(m, "podium")

if __name__ == "__main__":
    play(); hurry(); podium()
    subprocess.run(["python3", os.path.join(LEARN, "tools", "make_xmas_media.py"), "--manifest-only"], check=False)
